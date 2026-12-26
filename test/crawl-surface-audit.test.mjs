import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { auditCrawlSurface, auditRobotsText, auditSitemapXml } from "../scripts/crawl-surface-audit.mjs";

const sitemap = "Sitemap: https://pipelab.org/sitemap.xml";
const now = new Date("2026-12-25T18:00:00Z");
const bots = ["Googlebot", "Bingbot", "OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"];

test("robots audit detects root blocks for each required bot", () => {
  for (const bot of bots) {
    for (const rule of ["/", "/*", "/$", "/*$"]) {
      const robots = [`User-agent: ${bot}`, `Disallow: ${rule} # comment`, sitemap].join("\r");
      assert.match(auditRobotsText(robots).join("\n"), new RegExp(bot));
    }
  }
});

test("robots audit merges named groups, honors specificity and ignores unrelated records", () => {
  const robots = [
    "# User-agent: anthropic-ai",
    "User-agent: *",
    "Disallow: /",
    ...bots.map((bot) => `User-agent: ${bot}`),
    "Disallow: /",
    ...bots.map((bot) => `User-agent: ${bot.toUpperCase()}`),
    sitemap,
    "Allow: /$",
    "Disallow: /*.html",
    "Disallow: /%2A",
  ].join("\r\n");
  assert.deepEqual(auditRobotsText(robots), []);
  assert.deepEqual(auditRobotsText([sitemap, "User-agent: *", "Allow: /", "Disallow: /"].join("\n")), []);
  assert.deepEqual(auditRobotsText([sitemap, "User-agent: Googlebot", "Disallow:"].join("\n")), []);
  assert.match(auditRobotsText([sitemap, "User-agent: *", "Disallow: /"].join("\n")).join("\n"), /Googlebot/);
  for (const agent of ["googlebot*", "googlebot/1.2"]) {
    assert.match(auditRobotsText([sitemap, `User-agent: ${agent}`, "Disallow: /"].join("\n")).join("\n"), /Googlebot/);
  }
});

test("robots audit requires an active Sitemap and rejects active obsolete tokens", () => {
  const robots = "# Sitemap: https://pipelab.org/sitemap.xml\nUser-agent: ANTHROPIC-AI # no rules";
  const issues = auditRobotsText(robots).join("\n");
  assert.match(issues, /missing Sitemap/);
  assert.match(issues, /obsolete bot token "anthropic-ai"/);
  assert.match(auditRobotsText("Sitemap: later").join("\n"), /missing Sitemap/);
});

const xml = (contents) => `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${contents}</urlset>`;
const entry = (contents) => `<url><loc>https://pipelab.org/eula/?a=1&amp;b=2</loc>${contents}</url>`;

test("sitemap audit accepts editorial and undated entries, offsets and XML comments", () => {
  assert.deepEqual(auditSitemapXml(xml([
    entry("<lastmod>2026-10-29T00:00:00+00:00</lastmod>"),
    entry("<lastmod>2026-12-26T00:59+07:00</lastmod>"),
    entry("<lastmod>2024-02-29</lastmod>"),
    entry("<!-- <lastmod>tomorrow</lastmod> -->"),
  ].join("")), now), []);
  assert.deepEqual(auditSitemapXml(
    '<s:urlset xmlns:s="http://www.sitemaps.org/schemas/sitemap/0.9"><s:url><s:loc>https://pipelab.org/</s:loc><s:lastmod><![CDATA[2026-12-25]]></s:lastmod></s:url></s:urlset>',
    now,
  ), []);
});

test("sitemap audit rejects future instants, impossible dates and invalid present values", () => {
  for (const lastmod of [
    "<lastmod>2026-12-25T18:00:00.001Z</lastmod>",
    "<lastmod>2026-12-26</lastmod>",
    "<lastmod>2026-02-29T00:00:00Z</lastmod>",
    "<lastmod>2026-04-31</lastmod>",
    "<lastmod>2026-12-24T24:00:00Z</lastmod>",
    "<lastmod>12/25/2026</lastmod>",
    "<lastmod/>",
    "<lastmod> </lastmod>",
    "<lastmod><time>2026-12-25</time></lastmod>",
    "<lastmod>2026-12-25</lastmod><lastmod>2026-12-26</lastmod>",
  ]) {
    assert.match(auditSitemapXml(xml(entry(lastmod)), now).join("\n"), /lastmod/, lastmod);
  }
});

test("sitemap audit fails on malformed XML, fake roots and missing entries", () => {
  for (const sitemapXml of [
    xml(entry("")).replace("</urlset>", ""),
    `<other>${xml(entry(""))}</other>`,
    xml(`<!-- ${entry("")} -->`),
    xml("<url><lastmod>2026-12-25</lastmod></url>"),
  ]) {
    assert.match(auditSitemapXml(sitemapXml, now).join("\n"), /sitemap\.xml:/, sitemapXml);
  }
});

test("crawl audit reports missing and invalid generated artifacts", (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "site-crawl-audit-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.deepEqual(auditCrawlSurface(dir, now), [
    "robots.txt: missing from public/",
    "sitemap.xml: missing from public/",
  ]);
  writeFileSync(path.join(dir, "robots.txt"), "User-agent: *\nDisallow: /*");
  writeFileSync(path.join(dir, "sitemap.xml"), xml(entry("<lastmod>2026-12-26</lastmod>")));
  const issues = auditCrawlSurface(dir, now).join("\n");
  assert.match(issues, /disallows search\/citation crawler/);
  assert.match(issues, /future lastmod/);
});
