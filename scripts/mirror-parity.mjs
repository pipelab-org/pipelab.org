import * as commonmark from "commonmark";
import { parse } from "parse5";

// Text versions (index.md) are what AI agents read. A page whose copy lives in a
// layout or data file needs its own markdown template; the default one renders
// only the page body, which leaves those pages with a title and nothing else.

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
  return mirror.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/).every((line) => headerLine.test(line));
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

const squash = (text) => text.replace(/\s+/g, " ").trim();
const codeText = (text) => text.replace(/\r\n/g, "\n").trim();

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

function textContent(node) {
  if (node.nodeName === "#text") return node.value;
  return (node.childNodes ?? []).map(textContent).join("");
}

function attr(node, name) {
  return node.attrs.find((attribute) => attribute.name === name)?.value;
}

function hasClass(node, name) {
  return (attr(node, "class") ?? "").split(/\s+/).includes(name);
}

// Take commands from the actual copy controls, install tabs and code, and
// count step headings separately so a mention in prose can't replace a step.
function installFacts(html) {
  const main = [...elements(parse(html))].find((node) => node.tagName === "main");
  const facts = { code: new Set(), heading: new Set(), tabs: 0, copy: 0, blocks: 0, missingCopy: false };
  if (!main) return facts;

  for (const node of elements(main)) {
    const tag = node.tagName;
    const tabCommand = attr(node, "data-inst-cmd");
    const commandText = hasClass(node, "cmd-text");
    if (tabCommand) {
      facts.tabs++;
      facts.code.add(codeText(tabCommand));
    }
    if (commandText) facts.copy++;
    if (tag === "pre") facts.blocks++;
    if (commandText || tag === "pre" || (tag === "code" && !tagWithin(node, "pre"))) {
      facts.code.add(codeText(textContent(node)));
    }
    if (/^h[2-6]$/.test(tag)) facts.heading.add(squash(textContent(node)));
    if (attr(node, "data-cmd-copy") !== undefined &&
        ![...elements(node)].some((child) => hasClass(child, "cmd-text"))) {
      facts.missingCopy = true;
    }
  }

  return facts;
}

function tagWithin(node, tag) {
  for (let ancestor = node.parentNode; ancestor; ancestor = ancestor.parentNode) {
    if (ancestor.tagName === tag) return true;
  }
  return false;
}

function mirrorFacts(mirror) {
  const facts = { code: new Set(), heading: new Set() };
  const walker = new commonmark.Parser().parse(mirror).walker();
  let event;
  let heading = null;
  while ((event = walker.next())) {
    const { node, entering } = event;
    if (node.type === "heading") {
      if (!entering) facts.heading.add(squash(heading).replace(/^\d+\.\s+/, ""));
      heading = entering ? "" : null;
    }
    if (!entering) continue;
    if (node.type === "code" || node.type === "code_block") facts.code.add(codeText(node.literal));
    if (heading !== null && node.literal) heading += node.literal;
  }
  return facts;
}

export function auditInstallMirror(html, mirror) {
  const facts = installFacts(html);
  if (!facts.tabs || !facts.copy || !facts.blocks || !facts.heading.size || facts.missingCopy) {
    return ["/install/: the parity check no longer matches the page markup (expected install tabs, copy controls, code blocks and step headings)"];
  }
  const text = mirrorFacts(mirror);
  return ["code", "heading"].flatMap((kind) => [...facts[kind]]
    .filter((fact) => !text[kind].has(fact))
    .map((fact) => '/install/: markdown mirror is missing "' + squash(fact).slice(0, 80) + '"'));
}
