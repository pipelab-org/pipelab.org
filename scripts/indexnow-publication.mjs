// Compare two clean Hugo builds, then check the public URLs without following
// redirects. The Worker deployment is independent of this Actions workflow.
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { parse, serializeOuter } from "parse5";
import { auditRobotsText, sitemapEntries } from "./crawl-surface-audit.mjs";
import { readRobotsPolicy } from "./html-robots.mjs";

const host = "https://pipelab.org";
const repo = "pipelab-org/pipelab.org";
const read = file => readFileSync(file, "utf8");
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const noIndex = html => {
  const directives = readRobotsPolicy(html).directives;
  return directives.has("noindex") || directives.has("none");
};
const noIndexHeader = robots =>
  (Array.isArray(robots) ? robots : [robots ?? ""]).some(value => /\b(?:noindex|none)\b/i.test(String(value)));
const submitScript = fileURLToPath(new URL("./indexnow-submit.mjs", import.meta.url));

async function get(url, headers = []) {
  const args = [
    "-q", "--silent", "--show-error", "--max-time", "15", "--max-filesize", "8388608",
    "--proto", "=https", "--no-location",
    ...headers.flatMap(header => ["-H", header]),
    "--write-out", "%{stderr}%{http_code} %{redirect_url}\n%{header_json}", url,
  ];
  const { stdout, stderr } = await promisify(execFile)("curl", args, { maxBuffer: 9 * 1024 * 1024 });
  const split = stderr.indexOf("\n");
  const statusLine = split < 0 ? stderr : stderr.slice(0, split);
  const space = statusLine.indexOf(" ");
  const status = Number(space < 0 ? statusLine : statusLine.slice(0, space));
  const location = space < 0 ? "" : statusLine.slice(space + 1);
  const parsedHeaders = split < 0 ? {} : JSON.parse(stderr.slice(split + 1));
  return { status, location, robots: parsedHeaders["x-robots-tag"] ?? [], body: stdout };
}

async function actions(path) {
  const result = await get("https://api.github.com/repos/" + repo + "/actions/" + path, [
    "Accept: application/vnd.github+json",
    "X-GitHub-Api-Version: 2022-11-28",
  ]);
  if (result.status !== 200) throw new Error("Cannot read workflow history: " + result.status);
  return JSON.parse(result.body);
}

// A failed deploy or coalesced push must not discard earlier unsent changes.
// Inspect the actual step, including prior attempts of a re-run. A skipped
// job, a superseded commit or a green unrelated job is not a checkpoint.
export async function baseline(api = actions) {
  const { workflow_runs: runs } = await api("workflows/indexnow.yml/runs?branch=main&per_page=100");
  if (!Array.isArray(runs)) throw new Error("Invalid workflow history");
  const eligible = runs.filter(run =>
    run?.head_branch === "main" && run.head_repository?.full_name === repo &&
    ["push", "workflow_dispatch"].includes(run.event));
  for (const run of eligible) {
    if (!Number.isSafeInteger(run.id) || !Number.isSafeInteger(run.run_number) ||
        !Number.isSafeInteger(run.run_attempt) || run.run_attempt < 1 ||
        !/^[a-f0-9]{40}$/.test(run.head_sha)) {
      throw new Error("Invalid run");
    }
  }
  for (const run of eligible.sort((a, b) => b.run_number - a.run_number)) {
    // Last confirmed production build and full-site submission before cutover.
    if (run.id === 52181382528 && run.head_sha === "6de9968792f62ba041d627634e515dc9fe417352") return run.head_sha;
    if (run.run_attempt === 1 && run.conclusion === "skipped") continue;
    for (let attempt = run.run_attempt; attempt > 0; attempt--) {
      if (attempt === run.run_attempt && run.status !== "completed") continue;
      const { jobs } = await api("runs/" + run.id + "/attempts/" + attempt + "/jobs");
      if (!Array.isArray(jobs)) throw new Error("Invalid run jobs");
      if (jobs.some(job => job.steps?.some(step =>
        step.name === "Verify production and notify IndexNow" && step.conclusion === "success"))) {
        return run.head_sha;
      }
    }
  }
  throw new Error("No verified IndexNow baseline in recent main runs");
}

function currentHead() {
  const sha = process.env.GITHUB_SHA;
  if (process.env.GITHUB_REPOSITORY !== repo || process.env.GITHUB_REF !== "refs/heads/main" ||
      git("rev-parse", "HEAD") !== sha ||
      git("ls-remote", "--exit-code", "origin", "refs/heads/main").split(/\s/)[0] !== sha) {
    throw new Error("Expected current production main. A newer run must pick up outstanding changes.");
  }
  return sha;
}

function fingerprint(html, url) {
  const tree = parse(html);
  const canonicals = [], metadata = [], bodies = [];
  function visit(node, inHead = false) {
    const attr = name => node.attrs?.find(a => a.name === name)?.value;
    const tag = node.tagName;
    if (inHead && tag === "link" && attr("rel")?.toLowerCase() === "canonical") canonicals.push(attr("href"));
    if ((inHead && (tag === "title" ||
        (tag === "meta" && (["description", "robots"].includes(attr("name")?.toLowerCase()) ||
          attr("property")?.toLowerCase().startsWith("og:"))))) ||
        (tag === "script" && attr("type")?.toLowerCase() === "application/ld+json")) {
      metadata.push(serializeOuter(node));
    }
    // Related-card dates/read times can change across the whole blog.
    if (tag === "p" && attr("class") === "blog-related-meta") node.childNodes = [];
    const childInHead = inHead || tag === "head";
    node.childNodes?.forEach(child => visit(child, childInHead));
    if (tag === "main") bodies.push(serializeOuter(node));
  }
  visit(tree);
  if (canonicals.length !== 1 || canonicals[0] !== url || bodies.length !== 1 || noIndex(html)) {
    throw new Error("Expected indexable canonical page with one main: " + url);
  }
  return createHash("sha256").update(JSON.stringify([metadata, bodies])).digest("hex");
}

function fileFor(root, url) {
  return join(root, url.slice(host.length), "index.html");
}

export function build(root) {
  const robots = read(join(root, "robots.txt"));
  if (auditRobotsText(robots).length || !/^Sitemap: https:\/\/pipelab\.org\/sitemap\.xml$/mi.test(robots)) {
    throw new Error("Invalid production robots.txt");
  }
  const xml = read(join(root, "sitemap.xml"));
  const pages = new Map();
  for (const [url, dates] of sitemapEntries(xml)) {
    if (!/^https:\/\/pipelab\.org\/(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/)*$/.test(url) || pages.has(url)) {
      throw new Error("Invalid or duplicate sitemap URL");
    }
    pages.set(url, { date: dates[0], digest: fingerprint(read(fileFor(root, url)), url) });
  }
  return { root, robots, xml, pages, redirects: read(join(root, "_redirects")).split(/\r?\n/) };
}

export function changed(old, head) {
  return [...new Set([...head.pages.keys(), ...old.pages.keys()])].filter(url => {
    const before = old.pages.get(url), after = head.pages.get(url);
    return before?.digest !== after?.digest || before?.date !== after?.date;
  }).sort();
}

function matches(head, url, { status, location, body, robots }) {
  const expected = head.pages.get(url);
  if (expected) return status === 200 && !noIndexHeader(robots) && fingerprint(body, url) === expected.digest;
  const path = url.slice(host.length);
  const redirect = head.redirects.map(line => line.trim().split(/\s+/)).find(([from]) => from === path);
  if (redirect) {
    const [, to, code] = redirect;
    return [301, 308].includes(status) && String(status) === code &&
      new URL(to, host).origin === host && location === new URL(to, host).href;
  }
  const file = fileFor(head.root, url);
  if (existsSync(file)) return status === 200 && noIndex(read(file)) && noIndex(body);
  return status === 404 || status === 410;
}

export async function verify(head, urls, request = get) {
  for (const [path, expected] of [["sitemap.xml", head.xml], ["robots.txt", head.robots]]) {
    const { status, body } = await request(host + "/" + path);
    if (status !== 200 || body !== expected) throw new Error("Waiting for production " + path);
  }
  async function check(url) {
    if (!matches(head, url, await request(url))) throw new Error("Waiting for " + url);
  }
  // Probe one changed page first when a same-day edit leaves the sitemap unchanged.
  if (urls.length) await check(urls[0]);
  for (let i = 1; i < urls.length; i += 5) {
    const batch = await Promise.allSettled(urls.slice(i, i + 5).map(check));
    for (const result of batch) if (result.status === "rejected") throw result.reason;
  }
}

export async function publish(old, head, {
  check = currentHead, probe = verify, wait = sleep,
  submit = urls => execFileSync(process.execPath, [submitScript, "-"],
    { input: urls.join("\n"), stdio: ["pipe", "inherit", "inherit"] }),
} = {}) {
  const urls = changed(old, head);
  if (urls.length > 10000) throw new Error("Expected a single IndexNow batch");
  console.log(urls.length + " changed URLs from " + head.pages.size + " canonical pages");
  const deadline = Date.now() + 8 * 60_000;
  for (;;) {
    check();
    try {
      await probe(head, urls);
      break;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      console.log(error.message);
      await wait(15_000);
    }
  }
  check();
  if (urls.length) await submit(urls);
  else console.log("Production sitemap and robots verified. No changes to submit.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === "base") {
    const head = currentHead();
    const base = await baseline();
    git("merge-base", "--is-ancestor", base, head);
    console.log(base);
  } else if (process.argv[2] === "notify") {
    await publish(build(process.argv[3]), build(process.argv[4]));
  } else throw new Error("Expected base or notify");
}
