import assert from "node:assert/strict";
import test from "node:test";

import { auditHeaderOnlyMirrors, auditInstallMirror, knownHeaderOnlyMirrors, isHeaderOnlyMirror } from "../scripts/mirror-parity.mjs";

const header = "# Install\nCanonical URL: https://pipelab.org/install/\nDescription: Text.\nSubtitle: More.\nUpdated: 2026-12-19\n\n";
const commands = ["pipelock init", "pipelock run", "pipelock verify", "pipelock setup", "brew x", "docker y", "helm z"];
const spans = commands.map((command) => `<span class="cmd-text">${command}</span>`).join("");
const page = (extra = "") => `<nav><code>ignored</code></nav><main>${spans}
<button data-inst-cmd="git clone a&#10;make b"></button><pre><code>trial=one &amp;&amp;
echo &#34;ok&#34;</code></pre><h3>Make a key</h3>${extra}</main>`;
const block = (text) => "```sh\n" + text + "\n```\n\n";
const mirror = header + commands.map(block).join("") + block("git clone a\nmake b") +
  block('trial=one &&\necho "ok"') + "### 1. Make a key\n";

test("a mirror with only header lines is empty, one line of content is not", () => {
  assert.equal(isHeaderOnlyMirror(header), true);
  assert.equal(isHeaderOnlyMirror(header + "<!-- layout placeholder -->\n"), true);
  assert.equal(isHeaderOnlyMirror(`${header}Do this.\n`), false);
});

test("a new empty mirror fails and a listed one passes", () => {
  const routes = new Map([["/install/", header]]);
  assert.match(auditHeaderOnlyMirrors(routes, [])[0], /^\/install\/: markdown mirror has a title and no content/);
  assert.deepEqual(auditHeaderOnlyMirrors(routes, ["/install/"]), []);
});

test("the exception list only shrinks", () => {
  assert.match(auditHeaderOnlyMirrors(new Map([["/a/", `${header}Text.`]]), ["/a/"])[0], /remove it/);
  assert.match(auditHeaderOnlyMirrors(new Map(), ["/gone/"])[0], /has no markdown mirror/);
});

test("matching install page and mirror pass, and navigation is ignored", () => {
  assert.deepEqual(auditInstallMirror(page(), mirror), []);
});

test("a command or step added only to the HTML page fails", () => {
  const html = page('<span class="cmd-text">pipelock new</span><h3>New step</h3>');
  assert.deepEqual(auditInstallMirror(html, mirror), [
    '/install/: markdown mirror is missing "pipelock new"',
    '/install/: markdown mirror is missing "New step"',
  ]);
});

test("changed page markup fails instead of passing with nothing to compare", () => {
  assert.match(auditInstallMirror("<main><p>Install</p></main>", mirror)[0], /no longer matches the page markup/);
});

// Remove a route from this fixture when its exception is retired.
test("the exception roster matches the reviewed debt", () => {
  const reviewed = [
    "/account/",
    "/agent-evidence/",
    "/buildhop/",
    ...[
      "allowed-safe-read", "amber-warning-observed", "hostile-page-session-keys",
      "mcp-poisoned-tool-description", "multi-step-policy-chain", "operation-aware-policy",
      "poisoned-readme-key-paste", "poisoned-ticket-webhook-exfil",
      "prompt-injection-response-blocked", "secret-exfil-url-blocked",
      "ssrf-internal-target-blocked", "websocket-fragmented-secret",
    ].map((id) => `/playground/replay/${id}/`),
  ];
  assert.deepEqual(knownHeaderOnlyMirrors, reviewed);
});

test("commands and steps must match in the right Markdown elements", () => {
  const edited = mirror.replace("pipelock run", "pipelock run --debug")
    .replace("### 1. Make a key", "Make a key.");
  assert.deepEqual(auditInstallMirror(page(), edited), [
    '/install/: markdown mirror is missing "pipelock run"',
    '/install/: markdown mirror is missing "Make a key"',
  ]);
});

test("class lists, nested command markup, and lower-level step headings are audited", () => {
  const html = page("<span class='cmd-text extra'>pipelock <em>new</em> &apos;example&apos;</span>" +
    "<h4>A mandatory extra step</h4>");
  assert.deepEqual(auditInstallMirror(html, mirror), [
    '/install/: markdown mirror is missing "pipelock new \'example\'"',
    '/install/: markdown mirror is missing "A mandatory extra step"',
  ]);
});

test("a copy control without extractable text fails even when other controls still match", () => {
  assert.match(auditInstallMirror(page("<button data-cmd-copy>New command</button>"), mirror)[0],
    /no longer matches the page markup/);
});
