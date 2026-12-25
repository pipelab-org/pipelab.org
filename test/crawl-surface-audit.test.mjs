import assert from "node:assert/strict";
import test from "node:test";

import { auditRobotsText, auditSitemapXml } from "../scripts/crawl-surface-audit.mjs";

test("auditRobotsText ignores obsolete tokens in comments and allows wildcard search bots", () => {
  const robots = [
    "# Previous policy mentioned anthropic-ai in a comment.",
    "User-agent: *",
    "Allow: /",
    "Sitemap: https://pipelab.org/sitemap.xml",
  ].join("\n");
  assert.deepEqual(auditRobotsText(robots), []);
});

test("auditRobotsText flags active obsolete tokens, blocked search bots, and missing sitemap", () => {
  const robots = [
    "User-agent: anthropic-ai",
    "Disallow: /",
    "",
    "User-agent: PerplexityBot",
    "Disallow: /",
  ].join("\n");
  const issues = auditRobotsText(robots);
  assert.equal(issues.some((i) => i.includes("missing Sitemap")), true);
  assert.equal(issues.some((i) => i.includes('obsolete bot token "anthropic-ai"')), true);
  assert.equal(issues.some((i) => i.includes('disallows search/citation crawler "PerplexityBot"')), true);
});

test("auditSitemapXml accepts intentionally undated entries and flags bad or future lastmod", () => {
  const now = new Date("2026-12-25T18:00:00Z");
  const cleanXml = `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://pipelab.org/eula/</loc><lastmod>2026-10-29T00:00:00+00:00</lastmod></url>
  <url><loc>https://pipelab.org/capabilities/a2a-scanning/</loc></url>
</urlset>`;
  assert.deepEqual(auditSitemapXml(cleanXml, now), []);

  const badXml = `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://pipelab.org/future/</loc><lastmod>2027-02-01T00:00:00Z</lastmod></url>
  <url><loc>https://pipelab.org/bad/</loc><lastmod>12/25/2026</lastmod></url>
</urlset>`;
  const issues = auditSitemapXml(badXml, now);
  assert.equal(issues.length, 2);
  assert.equal(issues.some((i) => i.includes("future lastmod")), true);
  assert.equal(issues.some((i) => i.includes("non-ISO lastmod")), true);
});
