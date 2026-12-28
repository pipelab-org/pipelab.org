import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const REQUIRED_SEARCH_BOTS = [
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "Claude-SearchBot",
  "PerplexityBot",
];

export function auditRobotsText(text) {
  const issues = [];
  const groups = new Map();
  let hasSitemap = false;
  let currentAgents = [];
  let seenRuleInGroup = false;

  for (const rawLine of text.split(/\r\n?|\n/)) {
    const line = rawLine.split("#", 1)[0];
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (key === "user-agent") {
      let agent = value.toLowerCase();
      // Google also recognizes its token followed by a wildcard or version.
      if (/^googlebot(?:\*|\/\S+)$/.test(agent)) agent = "googlebot";
      if (!/^(?:[a-z_-]+|\*)$/.test(agent)) continue;
      if (seenRuleInGroup) {
        currentAgents = [];
        seenRuleInGroup = false;
      }
      currentAgents.push(agent);
      if (!groups.has(agent)) groups.set(agent, []);
    } else if ((key === "allow" || key === "disallow") && currentAgents.length > 0) {
      if (value && !/^\/[^\s]*$/.test(value)) continue;
      seenRuleInGroup = true;
      for (const agent of currentAgents) {
        groups.get(agent).push({ kind: key, path: value });
      }
    } else if (key === "sitemap" && /^https?:\/\/\S+$/i.test(value) && URL.canParse(value)) {
      hasSitemap = true;
    }
  }

  if (!hasSitemap) issues.push("robots.txt: missing Sitemap directive with an absolute HTTP(S) URL");

  if (groups.has("anthropic-ai")) {
    issues.push('robots.txt: active directive uses obsolete bot token "anthropic-ai"');
  }

  for (const bot of REQUIRED_SEARCH_BOTS) {
    const rules = groups.get(bot.toLowerCase()) ?? groups.get("*") ?? [];
    let bestLength = 0;
    let allowed = true;

    for (const { kind, path: rulePath } of rules) {
      // For the single-octet target "/", only the slash, zero-width
      // wildcard matches, and an optional terminal anchor can match.
      if (!/^\/\**\$?$/.test(rulePath)) continue;
      const length = rulePath.length;
      if (length > bestLength || (length === bestLength && kind === "allow")) {
        bestLength = length;
        allowed = kind === "allow";
      }
    }
    if (!allowed) issues.push(`robots.txt: disallows search/citation crawler "${bot}" at /`);
  }
  return issues;
}

// Python 3 is already a site preflight prerequisite. Use its standard XML
// parser so comments, namespaces, and escaped text are handled structurally.
const readSitemapEntries = `
import json
import sys
from xml.etree import ElementTree as ET

namespace = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
try:
    root = ET.parse(sys.stdin.buffer).getroot()
except ET.ParseError as error:
    sys.exit(f"malformed XML ({error})")
if root.tag != namespace + "urlset":
    sys.exit("missing sitemap <urlset> root element")
urls = root.findall(namespace + "url")
if not urls:
    sys.exit("contains zero <url> entries")

entries = []
for url in urls:
    locations = url.findall(namespace + "loc")
    location = locations[0].text if len(locations) == 1 and not len(locations[0]) else None
    dates = [None if len(node) else (node.text or "").strip()
             for node in url.findall(namespace + "lastmod")]
    entries.append(((location or "").strip(), dates))
print(json.dumps(entries))
`;

const lastmodFormat = /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.(\d+))?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/;

export function sitemapEntries(xmlText, nowUtc = new Date()) {
  const parsed = spawnSync("python3", ["-I", "-c", readSitemapEntries], {
    input: xmlText,
    encoding: "utf8",
    timeout: 10000,
  });
  if (parsed.error || parsed.status !== 0) {
    const detail = parsed.error?.message || parsed.stderr?.trim() || "XML parser exited unexpectedly";
    throw new Error(`sitemap.xml: ${detail}`);
  }

  const issues = [];
  const now = nowUtc.getTime();
  if (!Number.isFinite(now)) throw new Error("sitemap.xml: invalid audit clock");

  const entries = JSON.parse(parsed.stdout);
  for (const [loc, dates] of entries) {
    if (!loc) issues.push("sitemap.xml: <url> entry needs one nonempty <loc>");
    const label = loc || "(unknown location)";
    if (dates.length > 1) issues.push(`sitemap.xml: ${label} has multiple lastmod elements`);

    for (const lastmod of dates) {
      const match = lastmod?.match(lastmodFormat);
      const calendarDate = match && new Date(`${match[1]}T00:00:00Z`);
      const instant = match ? Date.parse(lastmod) : NaN;
      if (!Number.isFinite(instant) || calendarDate.toISOString().slice(0, 10) !== match[1]) {
        issues.push(`sitemap.xml: ${label} has invalid ISO lastmod ${JSON.stringify(lastmod)}`);
      } else if (instant > now || (instant === now && /[1-9]/.test(match[2]?.slice(3) ?? ""))) {
        issues.push(`sitemap.xml: ${label} has future lastmod "${lastmod}"`);
      }
    }
  }
  if (issues.length) throw new Error(issues.join("\n"));
  return entries;
}

export function auditSitemapXml(xmlText, nowUtc = new Date()) {
  try {
    sitemapEntries(xmlText, nowUtc);
    return [];
  } catch (error) {
    return error.message.split("\n");
  }
}

export function auditCrawlSurface(publicDir, nowUtc = new Date()) {
  const issues = [];
  const robotsPath = path.join(publicDir, "robots.txt");
  if (!existsSync(robotsPath)) {
    issues.push("robots.txt: missing from public/");
  } else {
    issues.push(...auditRobotsText(readFileSync(robotsPath, "utf8")));
  }

  const sitemapPath = path.join(publicDir, "sitemap.xml");
  if (!existsSync(sitemapPath)) {
    issues.push("sitemap.xml: missing from public/");
  } else {
    issues.push(...auditSitemapXml(readFileSync(sitemapPath, "utf8"), nowUtc));
  }

  return issues;
}
