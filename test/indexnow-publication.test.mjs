import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { baseline, build, changed, publish, verify } from "../scripts/indexnow-publication.mjs";

const site = "https://pipelab.org";
const url = site + "/a/";
const html = (link, text, nav = "", extra = "") =>
  '<html><head><link rel="canonical" href="' + link + '">' + extra +
  "</head><body><nav>" + nav + "</nav><main>" + text + "</main></body></html>";

function fixture(t, entries, redirects = "") {
  const root = mkdtempSync(join(tmpdir(), "publication-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, "_redirects"), redirects);
  writeFileSync(join(root, "robots.txt"), "User-agent: *\nAllow: /\nSitemap: " + site + "/sitemap.xml\n");
  let xml = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';
  for (const [slug, text, nav, extra, date] of entries) {
    const link = site + "/" + slug + "/";
    const dir = join(root, slug);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.html"), html(link, text, nav, extra));
    xml += "<url><loc>" + link + "</loc>" + (date ? "<lastmod>" + date + "</lastmod>" : "") + "</url>";
  }
  writeFileSync(join(root, "sitemap.xml"), xml + "</urlset>");
  return build(root);
}

function live(head, pages) {
  return async link => {
    if (link === site + "/sitemap.xml") return { status: 200, body: head.xml };
    if (link === site + "/robots.txt") return { status: 200, body: head.robots };
    return pages[link];
  };
}

test("compare editorial changes, not shared navigation, order or related dates", t => {
  const old = fixture(t, [["a", "old"], ["b", 'same<p class="blog-related-meta">1 min</p>'], ["c", "title"], ["d", "date"], ["retired", "gone"]]);
  const head = fixture(t, [["b", 'same<p class="blog-related-meta">2 min</p>', "new"], ["a", "new", "new"], ["c", "title", "", "<title>new</title>"],
    ["d", "date", "", "", "2026-01-01"], ["added", "added"]]);
  assert.deepEqual(changed(old, head), ["a", "added", "c", "d", "retired"].map(slug => site + "/" + slug + "/"));
  assert.deepEqual(changed(head, head), []);
  assert.throws(() => fixture(t, [["a", "a"], ["a", "again"]]), /duplicate/);
  assert.throws(() => fixture(t, [["a", "a", "", '<meta name="robots" content="noindex">']]), /indexable/);
  assert.throws(() => fixture(t, [["a", "a", "", '<meta name="robots" content="none">']]), /indexable/);
  const navSvgOld = fixture(t, [["a", "same", "<svg><title>v1</title></svg>"]]);
  const navSvgNew = fixture(t, [["a", "same", "<svg><title>v2</title></svg>"]]);
  assert.deepEqual(changed(navSvgOld, navSvgNew), []);
});

test("a verified attempt survives a retry, skipped jobs and intervening failed pushes", async () => {
  const run = id => ({ id, run_number: id, run_attempt: 1, event: "push", status: "completed",
    head_branch: "main", head_repository: { full_name: "pipelab-org/pipelab.org" }, head_sha: String(id).repeat(40) });
  const runs = [run(2), { ...run(3), head_branch: "topic" }, { ...run(4), run_attempt: 2, status: "in_progress" },
    run(5), { ...run(6), status: "queued" }, { ...run(7), conclusion: "skipped" }];
  const history = async path => {
    if (path.startsWith("workflows/")) return { workflow_runs: runs };
    if (path === "runs/5/attempts/1/jobs") return { jobs: [{ steps: [] }] };
    assert.equal(path, "runs/4/attempts/1/jobs");
    return { jobs: [{ steps: [{ name: "Verify production and notify IndexNow", conclusion: "success" }] }] };
  };
  assert.equal(await baseline(history), run(4).head_sha);
  await assert.rejects(baseline(async path => path.startsWith("workflows/")
    ? { workflow_runs: [{ ...run(8), run_attempt: undefined }, run(4)] } : history(path)), { message: "Invalid run" });
  await assert.rejects(baseline(async path => path.startsWith("workflows/")
    ? { workflow_runs: [{ ...run(8), run_number: undefined }, run(4)] } : history(path)), { message: "Invalid run" });
  await assert.rejects(baseline(async path => path.startsWith("workflows/")
    ? { workflow_runs: [run(4)] } : {}), { message: "Invalid run jobs" });
  await assert.rejects(baseline(async () => ({ workflow_runs: [] })), /No verified/);
  await assert.rejects(baseline(async () => { throw Error("rate limit"); }), /rate limit/);
});

test("no submission on incomplete propagation, wrong canonicals or a newer main", async t => {
  const old = fixture(t, [["a", "old"], ["b", "old"]]);
  const head = fixture(t, [["a", "new"], ["b", "new"]]);
  const calls = [];
  const pages = { [url]: { status: 200, body: html(url, "new") },
    [site + "/b/"]: { status: 200, body: html(site + "/b/", "old") } };
  const options = {
    check() {}, submit: batch => calls.push(batch),
    probe: (state, batch) => verify(state, batch, live(state, pages)),
    wait() { throw Error("stale"); },
  };
  await assert.rejects(publish(old, head, options), /stale/);
  await assert.rejects(verify(head, [url], live(head, { [url]: { status: 200, body: html(site, "new") } })), /canonical/);
  await assert.rejects(verify(head, [url], live(head, {
    [url]: { status: 200, body: '<html><head></head><body><link rel="canonical" href="' + url + '"><main>new</main></body></html>' },
  })), /canonical/);
  await assert.rejects(verify(head, [url], live(head, {
    [url]: { status: 200, body: html(url, "new"), robots: ["nosnippet", "googlebot: noindex"] },
  })), /Waiting for/);
  await assert.rejects(verify(head, [url], live(head, {
    [url]: { status: 200, body: html(url, "new"), robots: ["none"] },
  })), /Waiting for/);
  await assert.rejects(verify(head, [], async () => ({ status: 200, body: "stale" })), /sitemap/);
  await publish(head, head, options);
  let checks = 0;
  await assert.rejects(publish(old, head, { ...options, probe() {},
    check() { if (++checks === 2) throw Error("superseded"); } }), /superseded/);
  assert.deepEqual(calls, []);
  await publish(old, head, { ...options, wait() {
    pages[site + "/b/"].body = html(site + "/b/", "new") + "<script>edge()</script>";
  } });
  assert.deepEqual(calls, [[url, site + "/b/"]]);
  await assert.rejects(publish(old, head, { ...options, submit() { throw Error("rejected"); } }), /rejected/);
});

test("removal must propagate as a missing page, configured redirect or intentional noindex", async t => {
  const head = fixture(t, [["b", "new"]]);
  const probe = response => verify(head, [url], live(head, { [url]: response }));
  await probe({ status: 410 });
  await assert.rejects(probe({ status: 200, body: "old" }));
  head.redirects = ["/a/ /b/ 301"];
  await assert.rejects(probe({ status: 301, location: "https://example.org/b/" }));
  await probe({ status: 301, location: site + "/b/" });
  head.redirects = [];
  const body = html(url, "gone", "", '<meta name="robots" content="noindex">');
  mkdirSync(join(head.root, "a"));
  writeFileSync(join(head.root, "a/index.html"), body);
  await assert.rejects(probe({ status: 200, body: html(url, "old") }));
  await probe({ status: 200, body });
});
