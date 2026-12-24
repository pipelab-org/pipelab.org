import assert from "node:assert/strict";
import test from "node:test";

import { auditHeaderOnlyMirrors, auditInstallMirror, installPageFacts, isHeaderOnlyMirror } from "../scripts/mirror-parity.mjs";

const header = "# Install\nCanonical URL: https://pipelab.org/install/\nDescription: Text.\nSubtitle: More.\nUpdated: 2026-12-19\n\n";
const commands = ["pipelock init", "pipelock run", "pipelock verify", "pipelock setup", "brew x", "docker y", "helm z"];
const spans = commands.map((command) => `<span class="cmd-text">${command}</span>`).join("");
const page = (extra = "") => `<nav><code>ignored</code></nav><main>${spans}
<button data-inst-cmd="git clone a&#10;make b"></button><pre><code>trial=one &amp;&amp;
echo &#34;ok&#34;</code></pre><h3>Make a key</h3>${extra}</main>`;
const mirror = `${header}${commands.join("\n")}\ngit clone a\nmake b\ntrial=one &&\necho "ok"\n### 1. Make a key\n`;

test("a mirror with only header lines is empty, one line of content is not", () => {
  assert.equal(isHeaderOnlyMirror(header), true);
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
  assert.ok(!installPageFacts(page()).includes("ignored"));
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
