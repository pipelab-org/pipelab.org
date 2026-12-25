import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const REQUIRED_SEARCH_BOTS = [
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "Claude-SearchBot",
  "PerplexityBot",
];

const OBSOLETE_BOT_TOKENS = new Set(["anthropic-ai"]);

export function auditRobotsText(text) {
  const issues = [];
  const groups = new Map();
  const sitemaps = [];
  let currentAgents = [];
  let seenRuleInGroup = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split("#", 1)[0].trim();
    if (!line || !line.includes(":")) continue;
    const idx = line.indexOf(":");
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();

    if (key === "user-agent") {
      if (seenRuleInGroup) {
        currentAgents = [];
        seenRuleInGroup = false;
      }
      if (val) currentAgents.push(val.toLowerCase());
    } else if (key === "allow" || key === "disallow") {
      seenRuleInGroup = true;
      for (const agent of currentAgents) {
        if (!groups.has(agent)) groups.set(agent, []);
        groups.get(agent).push({ kind: key, path: val });
      }
    } else if (key === "sitemap" && val) {
      sitemaps.push(val);
    }
  }

  if (sitemaps.length === 0) {
    issues.push("robots.txt: missing Sitemap directive");
  }

  for (const agent of groups.keys()) {
    if (OBSOLETE_BOT_TOKENS.has(agent)) {
      issues.push(`robots.txt: active rule uses obsolete bot token "${agent}"`);
    }
  }

  for (const bot of REQUIRED_SEARCH_BOTS) {
    const rules = groups.get(bot.toLowerCase()) ?? groups.get("*") ?? [];
    let bestLen = -1;
    let bestAllow = true;
    for (const { kind, path: rulePath } of rules) {
      if (!rulePath) {
        if (kind === "disallow" && bestLen < 0) bestAllow = true;
        continue;
      }
      if ("/".startsWith(rulePath) || rulePath === "/") {
        const len = rulePath.length;
        if (len > bestLen || (len === bestLen && kind === "allow")) {
          bestLen = len;
          bestAllow = kind === "allow";
        }
      }
    }
    if (!bestAllow) {
      issues.push(`robots.txt: disallows search/citation crawler "${bot}" at /`);
    }
  }

  return issues;
}

export function auditSitemapXml(xmlText, nowUtc = new Date()) {
  const issues = [];
  if (!/<urlset\b/i.test(xmlText)) {
    issues.push("sitemap.xml: missing <urlset> root element");
    return issues;
  }

  const urlBlocks = [...xmlText.matchAll(/<url>([\s\S]*?)<\/url>/gi)];
  if (urlBlocks.length === 0) {
    issues.push("sitemap.xml: contains zero <url> entries");
    return issues;
  }

  // Allow up to +1 day for UTC vs local-offset build timestamps.
  const maxDateMs = nowUtc.getTime() + 24 * 60 * 60 * 1000;

  for (const [, block] of urlBlocks) {
    const loc = block.match(/<loc>([^<]+)<\/loc>/i)?.[1]?.trim() || "(unknown)";
    const lastmod = block.match(/<lastmod>([^<]+)<\/lastmod>/i)?.[1]?.trim();
    if (!lastmod) continue;

    if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(lastmod)) {
      issues.push(`sitemap.xml: ${loc} has non-ISO lastmod "${lastmod}"`);
      continue;
    }
    const parsed = Date.parse(lastmod);
    if (Number.isNaN(parsed)) {
      issues.push(`sitemap.xml: ${loc} has unparseable lastmod "${lastmod}"`);
    } else if (parsed > maxDateMs) {
      issues.push(`sitemap.xml: ${loc} has future lastmod "${lastmod}"`);
    }
  }

  return issues;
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
