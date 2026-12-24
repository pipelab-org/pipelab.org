// Text versions (index.md) are what AI agents read. A page whose copy lives in a
// layout or data file needs its own markdown template; the default one renders
// only the page body, which leaves those pages with a title and nothing else.

const decode = (text) => text
  .replace(/<[^>]+>/g, "")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;|&#34;/g, '"')
  .replace(/&#39;|&#x27;/g, "'").replace(/&#10;/g, "\n").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const squash = (text) => text.replace(/\s+/g, " ").trim();

// Header-only text versions that predate this check. This list may only shrink.
export const knownHeaderOnlyMirrors = [
  "/account/",
  "/agent-evidence/",
  "/buildhop/",
  "/playground/replay/allowed-safe-read/",
  "/playground/replay/amber-warning-observed/",
  "/playground/replay/hostile-page-session-keys/",
  "/playground/replay/mcp-poisoned-tool-description/",
  "/playground/replay/multi-step-policy-chain/",
  "/playground/replay/operation-aware-policy/",
  "/playground/replay/poisoned-readme-key-paste/",
  "/playground/replay/poisoned-ticket-webhook-exfil/",
  "/playground/replay/prompt-injection-response-blocked/",
  "/playground/replay/secret-exfil-url-blocked/",
  "/playground/replay/ssrf-internal-target-blocked/",
  "/playground/replay/websocket-fragmented-secret/",
];

const headerLine = /^(?:# .*|(?:Canonical URL|Description|Subtitle|Published|Updated): .*|\s*)$/;

export function isHeaderOnlyMirror(mirror) {
  return mirror.split("\n").every((line) => headerLine.test(line));
}

export function auditHeaderOnlyMirrors(mirrorByRoute, known = knownHeaderOnlyMirrors) {
  const issues = [];
  for (const [route, mirror] of mirrorByRoute) {
    const empty = isHeaderOnlyMirror(mirror);
    if (empty && !known.includes(route)) {
      issues.push(`${route}: markdown mirror has a title and no content; add a markdown template for this layout`);
    }
    if (!empty && known.includes(route)) {
      issues.push(`${route}: markdown mirror now has content; remove it from knownHeaderOnlyMirrors`);
    }
  }
  for (const route of known) {
    if (!mirrorByRoute.has(route)) issues.push(`${route}: listed in knownHeaderOnlyMirrors but has no markdown mirror`);
  }
  return issues;
}

// Every command, code sample and step title a reader sees on /install/.
export function installPageFacts(html) {
  const main = html.match(/<main\b[\s\S]*?<\/main>/i)?.[0] ?? html;
  const found = [
    /<span\b[^>]*class="cmd-text"[^>]*>([\s\S]*?)<\/span>/g,
    /data-inst-cmd="([^"]+)"/g,
    /<pre\b[^>]*>([\s\S]*?)<\/pre>/g,
    /<h3\b[^>]*>([\s\S]*?)<\/h3>/g,
    /<code\b[^>]*>([\s\S]*?)<\/code>/g,
  ].flatMap((pattern) => [...main.matchAll(pattern)].map((match) => match[1]));
  return [...new Set(found.map((text) => squash(decode(text))).filter(Boolean))];
}

export function auditInstallMirror(html, mirror) {
  const facts = installPageFacts(html);
  if (facts.length < 10) {
    return [`/install/: found only ${facts.length} commands and steps; the parity check no longer matches the page markup`];
  }
  const text = squash(mirror);
  return facts
    .filter((fact) => !text.includes(fact))
    .map((fact) => `/install/: markdown mirror is missing "${fact.slice(0, 80)}"`);
}
