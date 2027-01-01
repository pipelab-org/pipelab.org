import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse as parseHTML } from "parse5";
import * as commonmark from "commonmark";
import { stringify } from "yaml";
import { parse as parseToml } from "smol-toml";
import { describeLinks, parseListing, resolveArtifact, schema, validateListing, validateURL } from "../scripts/hub/validate.mjs";
import { auditHubTemplates } from "../scripts/hub/template-lint.mjs";
import worker from "../src/worker.js";
import { createServer } from "node:http";
import { tmpdir } from "node:os";

const root = path.resolve(import.meta.dirname, "..");
const read = file => readFileSync(path.join(root, file), "utf8").replaceAll("\r\n", "\n");
const base = JSON.parse(read("test/hub-fixtures/listing.json"));
const clone = value => structuredClone(value);
function temp(t) {
  // Match the existing integration-test pattern. Keeping mutable fixtures out
  // of the checkout also prevents races with tests that enumerate source files.
  const dir = mkdtempSync(path.join(tmpdir(), "hub-core-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("hub validator refuses schema, fact-token, Unicode, YAML and URL bypasses", t => {
  assert.deepEqual(validateListing(base), base);
  assert.deepEqual(parseListing(stringify(base)), base);
  const bad = change => { const value = clone(base); change(value); assert.throws(() => validateListing(value)); };
  for (const token of ["{{stat:community_rules}}", "{{stat:nope}}"]) {
    for (const field of ["title", "summary"]) bad(x => { x[field] = token; });
    bad(x => { x.setup[0].command = token; });
    bad(x => { x.disclosures.ai_text = token; });
    bad(x => { x.evidence.method = token; });
    bad(x => { x.limitations = [token]; });
  }
  for (const key of ["aliases", "url", "outputs", "layout", "build", "robots", "capability", "sitemap", "redirect", "sponsored"]) bad(x => { x[key] = "/pricing/"; });
  bad(x => { x.links.extra = "https://example.com/"; });
  bad(x => { x.maintainer.capability = "injected"; });
  bad(x => { x.disclosures.sponsored = true; });
  bad(x => { x.id = "bad\nslug 301"; });
  bad(x => { x.limitations = []; });
  bad(x => { x.evidence.date = "2026-02-30"; });
  for (const char of ["\u202e", "\u2066", "\u200b", "\u00ad", "\u0085", "\u0000"]) {
    bad(x => { x.title += char; });
    bad(x => { x.summary += char; });
  }
  bad(x => { x.title += "\u200d"; });
  bad(x => { x.title += "\n"; });
  for (const command of ["echo\nexit", "echo \u001b[31m", "echo café"]) bad(x => { x.setup[0].command = command; });
  const shaped = clone(base); shaped.summary = "Persian\u200c and emoji\u200d\ntext";
  assert.equal(validateListing(shaped).summary, shaped.summary);
  const nfc = clone(base); nfc.title = "Cafe\u0301";
  assert.equal(validateListing(nfc).title, "Café");
  nfc.title = "e\u0301".repeat(50);
  assert.equal(validateListing(nfc).title, "é".repeat(50));
  for (const value of ["http://example.com/", "javascript:alert(1)", "https://user@example.com/", "https://example.com:443/", "https://EXAMPLE.com/", "https://%65xample.com/", "https://127.0.0.1/", "https://2130706433/", "https://[::1]/", "https://example.com\\@evil.com/", "https://example.com./", "https://example.com\n/", "//example.com/"]) bad(x => { x.links.source = value; });
  assert.equal(validateURL("https://xn--bcher-kva.example/path").decodedHost, "bücher.example");
  assert.equal(validateURL("https://short.example/x").host, "short.example");
  const bundle = { ...base, type: "bundle", bundle_name: "example-bundle", bundle_sha256: "a".repeat(64), signer_fingerprint: "b".repeat(64) };
  delete bundle.learn_page;
  assert.doesNotThrow(() => validateListing(bundle));
  assert.throws(() => validateListing({ ...bundle, requires_pro: false }));
  assert.throws(() => parseListing(stringify(base) + "id: duplicate\n"));
  assert.throws(() => parseListing("id: &id [*id]\n"));
  const dir = temp(t); writeFileSync(path.join(dir, "evidence.json"), "{}");
  assert.equal(resolveArtifact(dir, "evidence.json"), path.join(dir, "evidence.json"));
  for (const file of ["../evidence.json", "/etc/passwd", "https://example.com/evidence", "a/../evidence.json"]) assert.throws(() => resolveArtifact(dir, file));
  assert.deepEqual(JSON.parse(read("assets/hub/schema/listing-v1.json")), schema);
  assert.equal(read("assets/hub/schema/listing-v1.json"), read("scripts/hub/schema/listing-v1.json"));
});

test("hub lint follows partials transitively and refuses fact processors and trust casts", t => {
  assert.deepEqual(auditHubTemplates(root), []);
  const dir = temp(t);
  cpSync(path.join(root, "themes/pipelab/layouts"), path.join(dir, "themes/pipelab/layouts"), { recursive: true });
  mkdirSync(path.join(dir, "content/hub"), { recursive: true });
  cpSync(path.join(root, "content/hub/_content.gotmpl"), path.join(dir, "content/hub/_content.gotmpl"));
  for (const call of ['{{ partial "fact-text.html" . }}', '{{ partialCached "fact-value.html" . . }}', "{{ . | markdownify }}", "{{ .Content }}", "{{ . | safeHTML }}", "{{ . | safe.JS }}", '{{ partial $name . }}']) {
    writeFileSync(path.join(dir, "themes/pipelab/layouts/partials/hub-md-label.html"), call);
    assert.ok(auditHubTemplates(dir).length, call);
  }
});

function walkFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walkFiles(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);
}
function elements(node) {
  return [ ...(node.tagName ? [node] : []), ...(node.childNodes || []).flatMap(elements) ];
}
const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
const textContent = node => node.nodeName === "#text" ? node.value : (node.childNodes || []).map(textContent).join("");
const shape = html => elements(parseHTML(html)).map(node => [node.tagName, node.attrs.map(a => a.name)]);
const scripts = html => elements(parseHTML(html)).filter(node => node.tagName === "script");
const executable = html => scripts(html).filter(node => !["application/ld+json", "application/json"].includes(attr(node, "type"))).map(node => [node.attrs, textContent(node)]);

const schemaAsset = "hub/schema/listing-v1.json";
const schemaRoute = "/schemas/pipelab-hub/listing-v1.json";
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

function buildFixture(t) {
  const dir = temp(t);
  cpSync(path.join(root, "data"), path.join(dir, "data"), { recursive: true });
  mkdirSync(path.join(dir, "data/hub/generated"), { recursive: true });
  mkdirSync(path.join(dir, "content/learn"), { recursive: true });
  cpSync(path.join(root, "content/hub"), path.join(dir, "content/hub"), { recursive: true });
  cpSync(path.join(root, "content/learn/mcp-security.md"), path.join(dir, "content/learn/mcp-security.md"));
  mkdirSync(path.join(dir, "content/blog"));
  writeFileSync(path.join(dir, "content/blog/pipelock-v3100-release.md"), '---\ntitle: Release control\ndate: 2026-11-05\n---\n');
  cpSync(path.join(root, "assets/hub"), path.join(dir, "assets/hub"), { recursive: true });
  mkdirSync(path.join(dir, "assets/hub/community/example/example-bundle"), { recursive: true });
  writeFileSync(path.join(dir, "assets/hub/community/example/example-bundle/bundle.yaml"), "fixture: exact-byte-download\n");
  writeFileSync(path.join(dir, "assets/hub/community/example/example-bundle/bundle.yaml.sig"), "fixture-signature\n");
  const community = "/hub/community/example/example-bundle/";
  const routesFile = path.join(dir, "data/hub/generated/routes.json");
  const downloadEntries = ["bundle.yaml", "bundle.yaml.sig"].map(name => ({
    route: community + name, kind: "bundle-download", ownership: "hub",
    sha256: sha256(readFileSync(path.join(dir, "assets", community, name))),
  }));
  const schemaEntry = {
    route: schemaRoute, kind: "schema", ownership: "hub",
    sha256: sha256(readFileSync(path.join(root, "scripts", schemaAsset))),
  };
  writeFileSync(routesFile, JSON.stringify({ entries: [schemaEntry, ...downloadEntries] }));
  // Keep a real source root for the repository-file launch switch. Templates
  // read unchanged public evidence through the symlink; distribute only the
  // small static control set in these repeated builds.
  symlinkSync(path.join(root, "static"), path.join(dir, "static"), process.platform === "win32" ? "junction" : "dir");
  cpSync(path.join(root, "layouts"), path.join(dir, "layouts"), { recursive: true });
  mkdirSync(path.join(dir, "distribution"));
  for (const file of ["rules", "_headers", "robots.txt"]) cpSync(path.join(root, "static", file), path.join(dir, "distribution", file), { recursive: true });
  const config = read("hugo.toml");
  const build = (value, listing = base, recordOverrides = {}, env = {}) => {
    writeFileSync(path.join(dir, "data/hub/generated/listings.json"), JSON.stringify((Array.isArray(listing) ? listing : [listing]).map(listing => ({ listing, evidence_present: true, link_hosts: describeLinks(listing.links), ...recordOverrides }))));
    const overlay = `\nthemesDir = ${JSON.stringify(path.join(root, "themes"))}\ncontentDir = ${JSON.stringify(path.join(dir, "content"))}\nassetDir = ${JSON.stringify(path.join(dir, "assets"))}\ndataDir = ${JSON.stringify(path.join(dir, "data"))}\nstaticDir = ${JSON.stringify(path.join(dir, "distribution"))}\n`;
    // Top-level keys must precede the first TOML table.
    writeFileSync(path.join(dir, "hugo.toml"), overlay + config);
    const launch = path.join(dir, "data/hub/launch.toml");
    if (value === null) rmSync(launch, { force: true });
    else writeFileSync(launch, value === undefined ? "" : `open = ${value}\n`);
    const result = spawnSync(process.env.HUGO_BIN || "hugo", ["--source", dir, "--config", path.join(dir, "hugo.toml"), "--destination", path.join(dir, "public"), "--clock", "2026-11-05T00:00:00Z", "--gc", "--cleanDestinationDir"], { encoding: "utf8", timeout: 180_000, env: { ...process.env, ...env } });
    return { ...result, output: result.stdout + result.stderr };
  };
  const built = file => readFileSync(path.join(dir, "public", file), "utf8");
  return { dir, build, built };
}

async function staticServing(t, directory) {
  // Cloudflare's configured asset-first shape, not a negotiation emulation.
  // This fixture models delivery; it makes no claim about a deployed response.
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://example.com").pathname;
    const relative = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
    const file = path.resolve(directory, `.${relative}`);
    if (file.startsWith(directory + path.sep) && existsSync(file)) {
      const bytes = readFileSync(file);
      res.setHeader("Content-Type", file.endsWith(".md") ? "text/markdown; charset=utf-8" : file.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream");
      res.end(req.method === "HEAD" ? undefined : bytes);
    } else {
      const response = await worker.fetch(new Request(`https://example.com${pathname}`, { method: req.method, headers: req.headers }), {});
      res.writeHead(response.status); res.end(req.method === "HEAD" ? undefined : await response.text());
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test("policy facts render as prose while technical facts keep their code semantics", t => {
  const fixture = buildFixture(t);
  const fact = { key: "Rehearsal only", value: "This page contains fictional text for the staging rehearsal." };
  const references = [
    { path: "contribute", title: "Rehearsal contributions", reference_kind: "policy" },
    { path: "fixture-reference", title: "Fixture reference", reference_kind: "rule" },
  ].map(reference => ({ ...reference, display_facts: [fact] }));
  writeFileSync(path.join(fixture.dir, "data/hub/generated/references.json"), JSON.stringify(references));
  const result = fixture.build("true");
  assert.equal(result.status, 0, result.output);
  for (const [route, tag] of [["contribute", "p"], ["fixture-reference", "code"]]) {
    const prefix = `hub/${route}/`;
    const nodes = elements(parseHTML(fixture.built(prefix + "index.html")));
    const facts = nodes.filter(node => attr(node, "data-hub-fact") === fact.key);
    assert.equal(facts.length, 1);
    assert.equal(facts[0].tagName, tag);
    assert.equal(textContent(facts[0]), fact.value);
    assert.ok(fixture.built(prefix + "index.md").includes(JSON.stringify({ hub_fact: fact.key, value: fact.value })));
  }
});

test("open builds publish only the signed community downloads selected by the catalog", t => {
  const f = buildFixture(t);
  const artifact = "hub/community/example/example-bundle/bundle.yaml";
  const routes = path.join(f.dir, "data/hub/generated/routes.json");
  const manifest = JSON.parse(readFileSync(routes, "utf8"));
  const withdrawal = { entries: manifest.entries.filter(entry => entry.kind !== "bundle-download") };
  writeFileSync(routes, JSON.stringify(withdrawal));
  const withdrawn = f.build("true");
  assert.equal(withdrawn.status, 0, withdrawn.output);
  assert.equal(existsSync(path.join(f.dir, "public", artifact)), false);
  assert.equal(existsSync(path.join(f.dir, "public", artifact + ".sig")), false);

  const retained = {
    entries: manifest.entries.map(entry => entry.kind === "bundle-download" ? { ...entry, kind: "retained-download" } : entry),
  };
  writeFileSync(routes, JSON.stringify(retained));
  const kept = f.build("true");
  assert.notEqual(kept.status, 0, "retained pairs require accepted license companions");
  assert.match(kept.output, /hub retained license delivery differs/);

  // A retained pair keeps its accepted license file; a stray one is refused.
  const retainedLicense = "hub/community/example/example-bundle/license.txt";
  const licenseText = "Retained license text\n";
  writeFileSync(path.join(f.dir, "assets", retainedLicense), licenseText);
  const licenseEntry = { route: "/" + retainedLicense, kind: "license-download", ownership: "hub", sha256: sha256(licenseText) };
  const lifecycleFile = path.join(f.dir, "data/hub/generated/lifecycle.json");
  const accepted = { route: "/hub/community/example/example-bundle/", license: "MIT", license_sha256: sha256(licenseText) };
  writeFileSync(lifecycleFile, JSON.stringify({ listings: [accepted] }));
  const noticeText = "Retained copyright notice\n";
  const noticeEntry = { route: accepted.route + "notice.txt", kind: "notice-download", ownership: "hub", sha256: sha256(noticeText) };
  writeFileSync(path.join(f.dir, "assets", accepted.route.slice(1), "notice.txt"), noticeText);
  writeFileSync(lifecycleFile, JSON.stringify({ listings: [{ ...accepted, notice_sha256: noticeEntry.sha256 }] }));
  writeFileSync(routes, JSON.stringify({ entries: [...retained.entries, licenseEntry] }));
  const absentNotice = f.build("true");
  assert.notEqual(absentNotice.status, 0, "accepted notice may not disappear");
  assert.match(absentNotice.output, /hub retained license delivery differs/);
  writeFileSync(routes, JSON.stringify({ entries: [...retained.entries, licenseEntry, noticeEntry] }));
  const keptLicense = f.build("true");
  assert.equal(keptLicense.status, 0, keptLicense.output);
  assert.equal(f.built(retainedLicense), licenseText);
  writeFileSync(routes, JSON.stringify({ entries: [...withdrawal.entries, licenseEntry] }));
  const strayLicense = f.build("true");
  assert.notEqual(strayLicense.status, 0);
  assert.match(strayLicense.output, /hub license delivery manifest differs/);
  writeFileSync(routes, JSON.stringify({ entries: [...retained.entries, { ...licenseEntry, sha256: sha256("Changed license\n") }, noticeEntry] }));
  writeFileSync(path.join(f.dir, "assets", retainedLicense), "Changed license\n");
  const changedLicense = f.build("true");
  assert.notEqual(changedLicense.status, 0, "retained license must match accepted bytes even if manifest and resource agree");
  assert.match(changedLicense.output, /hub retained license delivery differs/);
  writeFileSync(path.join(f.dir, "assets", retainedLicense), licenseText);
  writeFileSync(routes, JSON.stringify({ entries: [...retained.entries, licenseEntry, noticeEntry] }));

  writeFileSync(path.join(f.dir, "assets", artifact + ".sig"), "different signature\n");
  const changed = f.build("true");
  assert.notEqual(changed.status, 0);
  assert.match(changed.output, /Hub community download digest differs/);
});

test("community listings deliver license and notices on the page, mirror and as downloads", t => {
  const f = buildFixture(t);
  const directory = "hub/community/example/example-bundle/";
  const license = "MIT License\n\nCopyright (c) 2026 Example <maintainer>\n\nPermission is hereby granted, free of charge.\n";
  const notice = "Example notice ``` with fence\n";
  for (const [name, text] of [["license.txt", license], ["notice.txt", notice]]) writeFileSync(path.join(f.dir, "assets", directory, name), text);
  const routes = path.join(f.dir, "data/hub/generated/routes.json");
  const manifest = JSON.parse(readFileSync(routes, "utf8"));
  manifest.entries.push(
    { route: "/" + directory + "license.txt", kind: "license-download", ownership: "hub", sha256: sha256(license) },
    { route: "/" + directory + "notice.txt", kind: "notice-download", ownership: "hub", sha256: sha256(notice) },
  );
  writeFileSync(routes, JSON.stringify(manifest));
  const material = {
    license: { name: "LICENSE", route: "/" + directory + "license.txt", text: license, sha256: sha256(license) },
    notices: [{ name: "NOTICE", route: "/" + directory + "notice.txt", text: notice, sha256: sha256(notice) }],
  };
  const page = "hub/recipes/example-recipe/";
  const built = f.build("true", base, { badge: "community", license_material: material });
  assert.equal(built.status, 0, built.output);
  assert.equal(f.built(directory + "license.txt"), license);
  assert.equal(f.built(directory + "notice.txt"), notice);
  assert.equal(f.built(directory + "bundle.yaml"), "fixture: exact-byte-download\n");
  const html = parseHTML(f.built(page + "index.html"));
  const sidebar = elements(html).find(node => node.tagName === "aside");
  const sidebarLinks = elements(sidebar).filter(node => node.tagName === "a").map(node => attr(node, "href"));
  assert.ok(sidebarLinks.includes(`/${directory}license.txt`));
  assert.ok(sidebarLinks.includes(`/${directory}notice.txt`));
  assert.ok(!textContent(html).includes(license) && !textContent(html).includes(notice));
  const markdown = f.built(page + "index.md");
  const blocks = [];
  const walker = new commonmark.Parser().parse(markdown).walker();
  for (let event; (event = walker.next());) if (event.entering && event.node.type === "code_block") blocks.push(event.node.literal);
  assert.ok(blocks.includes(license), markdown);
  assert.ok(blocks.includes(notice), markdown);
  assert.match(markdown, /## License/);
  assert.match(markdown, /## Notices/);
  assert.ok(markdown.includes(`(https://pipelab.org/${directory}license.txt)`), markdown);
  assert.ok(markdown.includes(`(https://pipelab.org/${directory}notice.txt)`), markdown);
  const links = elements(html).filter(node => node.tagName === "a").map(node => attr(node, "href"));
  assert.ok(links.includes(`/${directory}license.txt`) && links.includes(`/${directory}notice.txt`), String(links));

  for (const kind of ["license-download", "notice-download"]) {
    writeFileSync(routes, JSON.stringify({ entries: manifest.entries.filter(entry => entry.kind !== kind) }));
    const absentRoute = f.build("true", base, { badge: "community", license_material: material });
    assert.notEqual(absentRoute.status, 0, "missing " + kind + " must fail");
    assert.match(absentRoute.output, /hub license delivery manifest differs/);
  }
  writeFileSync(routes, JSON.stringify(manifest));

  const hiddenNotice = f.build("true", base, { badge: "community", license_material: { ...material, notices: [] } });
  assert.notEqual(hiddenNotice.status, 0, "downloaded notice must also appear on the page");
  assert.match(hiddenNotice.output, /hub license delivery manifest differs/);
  const otherText = "Different license text\n";
  const splitMaterial = { ...material, license: { ...material.license, text: otherText, sha256: sha256(otherText) } };
  const split = f.build("true", base, { badge: "community", license_material: splitMaterial });
  assert.notEqual(split.status, 0, "self-consistent page material must match the served manifest");
  assert.match(split.output, /hub license delivery manifest differs/);

  const missing = f.build("true", base, { badge: "community" });
  assert.notEqual(missing.status, 0);
  assert.match(missing.output, /hub license text is missing/);
  const drifted = f.build("true", base, { badge: "community", license_material: { ...material, notices: [{ ...material.notices[0], text: "other\n" }] } });
  assert.notEqual(drifted.status, 0);
  assert.match(drifted.output, /hub license or notice text differs from its download/);
  writeFileSync(path.join(f.dir, "assets", directory, "license.txt"), "changed\n");
  const changed = f.build("true", base, { badge: "community", license_material: material });
  assert.notEqual(changed.status, 0);
  assert.match(changed.output, /Hub community download digest differs/);
});

test("official notices cannot disappear from the page and mirror", t => {
  const f = buildFixture(t);
  const name = "pipelock-community", directory = "/rules/" + name + "/";
  const license = read("static" + directory + "license.txt");
  const notice = read("static" + directory + "notice.txt");
  const material = {
    license: { name: "LICENSE", route: directory + "license.txt", text: license, sha256: sha256(license) },
    notices: [{ name: "NOTICE", route: directory + "notice.txt", text: notice, sha256: sha256(notice) }],
  };
  const routes = path.join(f.dir, "data/hub/generated/routes.json");
  const schema = JSON.parse(readFileSync(routes, "utf8")).entries.filter(entry => entry.kind === "schema");
  const entries = [material.license, ...material.notices].map(file => ({ route: file.route, sha256: file.sha256,
    kind: file.name === "LICENSE" ? "license-download" : "notice-download", ownership: "official-registry", listing_id: base.id }));
  writeFileSync(routes, JSON.stringify({ entries: [...schema, ...entries] }));
  const listing = { ...base, bundle_name: name };
  const built = f.build("true", listing, { badge: "official", license_material: material });
  assert.equal(built.status, 0, built.output);
  for (const file of ["index.html", "index.md"]) assert.ok(f.built("hub/recipes/example-recipe/" + file).includes(notice.split("\n")[0]));
  const hidden = f.build("true", listing, { badge: "official", license_material: { ...material, notices: [] } });
  assert.notEqual(hidden.status, 0, "official served notice must appear on the page");
  assert.match(hidden.output, /hub official license delivery differs/);
  writeFileSync(routes, JSON.stringify({ entries: [schema[0], entries[0]] }));
  const erased = f.build("true", listing, { badge: "official", license_material: { ...material, notices: [] } });
  assert.notEqual(erased.status, 0, "omitting both generated notice records cannot hide a served notice");
  assert.match(erased.output, /hub official license delivery differs/);
});

test("Hugo checks digests against the configured resources it publishes", t => {
  const f = buildFixture(t);
  const assets = path.join(f.dir, "assets");
  const alternate = path.join(f.dir, "alternate-assets");
  const config = "hub/configs/example-config/pipelock.yaml";
  const report = "hub/verifiers/example-verifier/conformance.json";
  const signature = "hub/community/example/example-bundle/bundle.yaml.sig";
  const configBytes = Buffer.from("fixture: exact configuration\r\n");
  const reportBytes = Buffer.from('{"fixture":"example report"}\n');
  for (const [file, bytes] of [[config, configBytes], [report, reportBytes]]) {
    const filename = path.join(assets, file);
    mkdirSync(path.dirname(filename), { recursive: true });
    writeFileSync(filename, bytes);
  }
  cpSync(assets, alternate, { recursive: true });

  const files = [
    [schemaAsset, schemaRoute.slice(1), '{"title":"Alternate fixture"}\n', /Hub listing schema digest differs/],
    [config, config, "fixture: alternate configuration\n", /assessed hub configuration digest differs/],
    [report, report, '{"fixture":"alternate report"}\n', /verifier conformance digest differs/],
    [signature, signature, "alternate fixture signature\n", /Hub community download digest differs/],
  ];
  for (const [file, , changed] of files) writeFileSync(path.join(alternate, file), changed);
  const listings = [
    { ...base, id: "example-config", type: "config" },
    { ...base, id: "example-verifier", type: "verifier" },
  ];
  const build = () => f.build("true", listings, {
    config_sha256: sha256(configBytes), assessed_config_sha256: sha256(configBytes),
    conformance: { sha256: sha256(reportBytes) },
  }, { HUGO_ASSETDIR: alternate });
  const refused = build();
  assert.equal(refused.status, 1, refused.output);
  for (const [, , , error] of files) assert.match(refused.output, error);

  for (const [file, , changed] of files) {
    cpSync(path.join(assets, file), path.join(alternate, file));
    writeFileSync(path.join(assets, file), changed);
  }
  const accepted = build();
  assert.equal(accepted.status, 0, accepted.output);
  const publicDir = path.join(f.dir, "public");
  for (const [file, output] of files) {
    const bytes = readFileSync(path.join(alternate, file));
    assert.deepEqual(readFileSync(path.join(publicDir, output)), bytes, output);
    const { dir, name, ext } = path.parse(file);
    assert.equal(existsSync(path.join(publicDir, dir, name + "." + sha256(bytes) + ext)), false, file);
  }
  assert.equal(existsSync(path.join(publicDir, schemaAsset)), false);
});

test("real Hugo builds enforce omitted/false closed, true open, and invalid switch errors", async t => {
  const f = buildFixture(t);
  const origin = await staticServing(t, path.join(f.dir, "public"));
  const hubURL = /\/hub\//;
  const checkClosed = async () => {
    assert.deepEqual(readFileSync(path.join(f.dir, "public/_headers")), readFileSync(path.join(root, "static/_headers")));
    assert.equal(existsSync(path.join(f.dir, "public/hub")), false);
    assert.equal(existsSync(path.join(f.dir, "public/schemas/pipelab-hub")), false);
    for (const file of walkFiles(path.join(f.dir, "public"))) assert.doesNotMatch(readFileSync(file, "utf8"), hubURL, path.relative(f.dir, file));
    for (const file of walkFiles(path.join(root, "static/rules"))) {
      const relative = path.relative(path.join(root, "static"), file);
      assert.deepEqual(readFileSync(path.join(f.dir, "public", relative)), readFileSync(file), relative);
    }
    assert.ok(f.built("llms.txt").includes("v3.9 upgrade actions"));
    assert.ok(f.built("learn/mcp-security/index.md").includes("MCP"));
    for (const route of ["/hub/", "/hub/index.md", "/hub/index.json", "/hub/community/example/example-bundle/bundle.yaml", "/schemas/pipelab-hub/listing-v1.json"]) {
      assert.equal((await fetch(origin + route, { headers: { Accept: "text/markdown" } })).status, 404, route);
    }
    const official = await fetch(`${origin}/rules/pipelock-community/bundle.yaml`);
    assert.equal(official.status, 200);
    assert.deepEqual(Buffer.from(await official.arrayBuffer()), readFileSync(path.join(root, "static/rules/pipelock-community/bundle.yaml")));
  };
  for (const value of [null, undefined, "false"]) {
    const result = f.build(value); assert.equal(result.status, 0, result.output); await checkClosed();
  }
  const open = f.build("true"); assert.equal(open.status, 0, open.output);
  assert.ok(f.built("hub/index.html").includes("Example recipe"));
  assert.equal(existsSync(path.join(f.dir, "public/hub/index.xml")), false);
  assert.equal(existsSync(path.join(f.dir, "public/hub/_index")), false);
  assert.equal(existsSync(path.join(f.dir, "public/hub/recipes/index.xml")), false);
  assert.ok(f.built("hub/recipes/example-recipe/index.md").includes("pipelock run --config <file>"));
  assert.ok(f.built("llms.txt").includes("[PipeLab Hub](https://pipelab.org/hub/)"));
  const catalog = f.built("hub/index.html");
  const projects = 'aria-controls="nav-menu-product"';
  const hubMenuLink = 'class="nav-menu-row" href="/hub/"';
  assert.ok(catalog.includes(projects + ' data-current-section="true"'));
  assert.ok(catalog.includes(hubMenuLink + ' aria-current="page"'));
  assert.ok(f.built("learn/mcp-security/index.html").includes(hubMenuLink));
  assert.ok(catalog.includes('data-fx="reveal spotlight"'));
  assert.match(catalog, /<script src="\/js\/site-fx\.min\.[a-f0-9]+\.js" integrity="sha256-/);
  assert.equal(f.built("schemas/pipelab-hub/listing-v1.json"), read("scripts/hub/schema/listing-v1.json"));
  assert.equal(f.built("hub/community/example/example-bundle/bundle.yaml"), "fixture: exact-byte-download\n");
  assert.equal(f.built("hub/community/example/example-bundle/bundle.yaml.sig"), "fixture-signature\n");
  for (const route of ["/hub/recipes/example-recipe/", "/learn/mcp-security/"]) {
    const html = await fetch(origin + route, { headers: { Accept: "text/markdown" } });
    assert.equal(html.status, 200); assert.match(html.headers.get("Content-Type"), /^text\/html/);
    const mirror = `${route}index.md`;
    const response = await fetch(origin + mirror);
    assert.equal(response.status, 200); assert.match(response.headers.get("Content-Type"), /^text\/markdown/);
    assert.equal(await response.text(), f.built(mirror.slice(1)));
    const head = await fetch(origin + mirror, { method: "HEAD" });
    assert.equal(head.status, 200); assert.equal(await head.text(), "");
  }
  const mirror = path.join(f.dir, "public/hub/recipes/example-recipe/index.md");
  const saved = readFileSync(mirror); rmSync(mirror);
  const missing = await fetch(`${origin}/hub/recipes/example-recipe/index.md`);
  assert.equal(missing.status, 404); assert.doesNotMatch(await missing.text(), /Example recipe/);
  writeFileSync(mirror, saved);
  const reclosed = f.build("false"); assert.equal(reclosed.status, 0, reclosed.output); await checkClosed();
  for (const value of ['"true"', '"yes"', "1", "0", "[]", "{}", '"false"']) {
    const result = f.build(value);
    assert.notEqual(result.status, 0, value);
    assert.match(result.output, /data\/hub\/launch.toml: open must be a boolean/, value);
  }
});

test("real Hugo environment overrides cannot open the repository-file hub switch", t => {
  const f = buildFixture(t);
  const closed = () => {
    assert.equal(existsSync(path.join(f.dir, "public/hub")), false);
    assert.equal(existsSync(path.join(f.dir, "public/schemas/pipelab-hub")), false);
    const files = walkFiles(path.join(f.dir, "public"));
    for (const file of files) assert.doesNotMatch(readFileSync(file, "utf8"), /\/hub\//, file);
    assert.deepEqual(readFileSync(path.join(f.dir, "public/_headers")), readFileSync(path.join(root, "static/_headers")));
    return Object.fromEntries(files.map(file => {
      const bytes = readFileSync(file);
      // rss.xml uses wall-clock `now`, which v0.147.7's --clock does not freeze.
      // Compare every other byte, including the complete unmodified headers.
      const stable = file.endsWith(".xml") ? bytes.toString("utf8").replace(/<lastBuildDate>[^<]*<\/lastBuildDate>/g, "<lastBuildDate>BUILD_TIME</lastBuildDate>") : bytes;
      return [path.relative(path.join(f.dir, "public"), file), createHash("sha256").update(stable).digest("hex")];
    }));
  };
  let result = f.build("false"); assert.equal(result.status, 0, result.output);
  const expected = closed();
  // Hugo v0.147.7: configuration/introduction/#environment-variables describes
  // the prefix and custom delimiter. allconfig/load.go and metadecoders decode
  // JSON, YAML and TOML maps as well as scalar values.
  const attempts = [];
  for (const name of ["HUGO_PARAMS_HUB_OPEN", "HUGOxPARAMSxHUBxOPEN", "HUGOxparamsxhubxopen"]) {
    for (const value of ["true", "1", "yes"]) attempts.push({ [name]: value });
  }
  for (const name of ["HUGO_PARAMS_HUB", "HUGOxPARAMSxHUB"]) {
    for (const value of [true, "true", 1]) attempts.push({ [name]: JSON.stringify({ open: value }) });
    for (const value of ["open = true", "open: true"]) attempts.push({ [name]: value });
  }
  const params = parseToml(read("hugo.toml")).params;
  attempts.push({ HUGO_PARAMS: JSON.stringify({ ...params, hub: { open: true } }) });
  // A configurable data directory must not replace the repository launch file.
  const alternate = path.join(f.dir, "alternate-data");
  cpSync(path.join(f.dir, "data"), alternate, { recursive: true });
  writeFileSync(path.join(alternate, "hub/launch.toml"), "open = true\n");
  attempts.push({ HUGO_DATADIR: alternate }, { HUGOxDATADIR: alternate });
  for (const env of attempts) {
    const label = Object.entries(env).map(([name, value]) => `${name}=${name === "HUGO_PARAMS" ? '{"hub":{"open":true},...existing params}' : value}`).join(", ");
    result = f.build("false", base, {}, env);
    assert.equal(result.status, 0, `${label}\n${result.output}`);
    assert.deepEqual(closed(), expected, label);
    t.diagnostic(`${label}: exit 0, closed output matches (RSS build timestamp excluded)`);
  }
  for (const value of [null, undefined]) {
    result = f.build(value, base, {}, { HUGO_PARAMS_HUB_OPEN: "true" });
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(closed(), expected);
  }
  result = f.build("true", base, {}, { HUGO_PARAMS_HUB_OPEN: "false" });
  assert.equal(result.status, 0, result.output);
  assert.ok(f.built("hub/index.html").includes("Example recipe"));
});

test("hub malicious twin retains literal text in HTML, JSON, metadata and CommonMark", t => {
  const f = buildFixture(t);
  const malicious = clone(base);
  const payload = 'CANARY **b** [l](https://e.example) `c` </script><script>x=1</script> "><img src=x onerror=x> ]]> {{ .Site }} ::error::x';
  malicious.title = 'CANARY "</script><script>x=1</script>\\';
  for (const key of ["summary"]) malicious[key] = payload;
  malicious.maintainer.name = 'CANARY **b** [l](https://e.example)';
  malicious.setup = [{ text: payload + "\n# heading\n  indented", command: "echo ````` <file> > output && pipelock --help" }];
  malicious.limitations = [payload]; malicious.not_claimed = [payload];
  malicious.evidence.method = payload;
  malicious.disclosures.ai_text = payload; malicious.disclosures.conflict_of_interest = payload;
  malicious.links.source = "https://xn--bcher-kva.example/source";
  const valid = validateListing(malicious);
  const benign = clone(valid);
  const replaceText = value => typeof value === "string" && value.includes("CANARY") ? "Ordinary fixture text" : Array.isArray(value) ? value.map(replaceText) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k,v]) => [k,replaceText(v)])) : value;
  Object.assign(benign, replaceText(benign));
  const first = f.build("true", benign); assert.equal(first.status, 0, first.output);
  const route = "hub/recipes/example-recipe/index.html";
  const twin = f.built(route);
  const second = f.build("true", valid); assert.equal(second.status, 0, second.output);
  const html = f.built(route);
  assert.ok(html.includes("xn--bcher-kva.example; decoded: bücher.example"));
  assert.deepEqual(shape(html), shape(twin));
  assert.deepEqual(executable(html), executable(twin));
  for (const node of scripts(html)) {
    if (["application/ld+json", "application/json"].includes(attr(node, "type"))) assert.doesNotThrow(() => JSON.parse(textContent(node)));
    else { assert.ok(attr(node, "src")); assert.equal(textContent(node).trim(), ""); }
  }
  const dom = elements(parseHTML(html));
  for (const node of dom.filter(node => attr(node, "data-hub-field"))) {
    const key = attr(node, "data-hub-field");
    const expected = key.split(".").reduce((value, part) => value[part], valid);
    assert.equal(textContent(node), String(expected), key);
  }
  for (const node of dom) for (const attribute of node.attrs) {
    assert.doesNotMatch(attribute.name, /^on/);
    if (["href", "src"].includes(attribute.name)) { assert.ok(!attribute.value.includes("#ZgotmplZ")); assert.ok(!/^[a-z]+:/i.test(attribute.value) || attribute.value.startsWith("https:")); }
  }
  const dataBlocks = scripts(html).filter(node => attr(node, "type") === "application/ld+json").map(node => JSON.parse(textContent(node)));
  assert.equal(dataBlocks.find(block => block["@type"] === "BreadcrumbList").itemListElement.at(-1).name, valid.title);
  const description = dom.find(node => node.tagName === "meta" && attr(node, "name") === "description");
  assert.match(attr(description, "content"), /^Pipelock recipe listing example-recipe\./);
  assert.ok(attr(description, "content").length >= 120 && attr(description, "content").length <= 155);
  const md = f.built("hub/recipes/example-recipe/index.md");
  const ast = new commonmark.Parser().parse(md); const iterator = ast.walker(); const literals = []; let event;
  while ((event = iterator.next())) {
    if (!event.entering) continue;
    assert.ok(!["html_inline", "html_block", "image", "link"].includes(event.node.type), event.node.type);
    if (["text", "code_block"].includes(event.node.type)) literals.push(event.node.literal);
    if (["softbreak", "linebreak"].includes(event.node.type)) literals.push("\n");
  }
  const serialized = literals.join("");
  assert.ok(serialized.includes("xn--bcher-kva.example; decoded: bücher.example"));
  for (const text of [valid.title, payload, valid.setup[0].command]) assert.ok(serialized.includes(text), text);
  assert.match(md, /^Source: https:\/\/pipelab.org\/hub\/recipes\/example-recipe\//);
  assert.deepEqual(JSON.parse(f.built("hub/index.json")), { format: 1, items: [{ id: valid.id, type: valid.type, title: valid.title, summary: valid.summary, badge: "none", url: "/hub/recipes/example-recipe/" }] });
  assert.doesNotMatch(f.built("index.xml"), /\/hub\/|CANARY/);
  assert.doesNotMatch(f.built("index.md"), /CANARY/);
  for (const file of walkFiles(path.join(f.dir, "public"))) {
    if (readFileSync(file, "utf8").includes("CANARY")) assert.ok(path.relative(path.join(f.dir, "public"), file).replaceAll(path.sep, "/").startsWith("hub/"), file);
  }
  for (const line of f.built("_redirects").split("\n").filter(line => line.startsWith("/hub"))) assert.match(line, /^\/hub(?:\/[a-z0-9-]+)* \/hub(?:\/[a-z0-9-]+)*\/ 301$/);
  assert.doesNotMatch(read("static/_redirects"), /^\/hub\//m);
  const headers = f.built("_headers");
  const csp = headers.split("/hub/*\n")[1] || headers.split("\n\n")[0];
  assert.ok(csp); assert.match(csp, /script-src-attr 'none'/); assert.doesNotMatch(csp.match(/script-src [^;]+/)[0], /unsafe-inline/);
  for (const link_hosts of [{}, { source: { host: "other.example", decoded_host: "other.example" } }]) {
    const refused = f.build("true", valid, { link_hosts });
    assert.notEqual(refused.status, 0);
    assert.match(refused.output, /hub punycode link requires matching decoded host metadata/);
  }
});

test("hub descriptions and serializers keep fact tokens literal behind the validator", t => {
  // Deliberately supply normalized fixture data directly to Hugo: this exercises
  // the structural defense independently of the production validator refusal.
  const f = buildFixture(t); const listing = clone(base);
  listing.title = "{{stat:community_rules}}";
  listing.summary = "{{stat:nope}}";
  const result = f.build("true", listing); assert.equal(result.status, 0, result.output);
  const html = f.built("hub/recipes/example-recipe/index.html");
  const fields = elements(parseHTML(html)).filter(node => attr(node, "data-hub-field"));
  assert.equal(textContent(fields.find(node => attr(node, "data-hub-field") === "title")), listing.title);
  assert.equal(textContent(fields.find(node => attr(node, "data-hub-field") === "summary")), listing.summary);
  const md = f.built("hub/recipes/example-recipe/index.md");
  assert.ok(new commonmark.HtmlRenderer().render(new commonmark.Parser().parse(md)).includes("{{stat:nope}}"));
  const index = JSON.parse(f.built("hub/index.json")); assert.equal(index.items[0].title, listing.title);
  assert.equal(index.items[0].summary, listing.summary);
});

test("Worker remains API-only and preserves API routing without an ASSETS binding", async () => {
  let touched = false;
  const env = { ASSETS: { fetch() { touched = true; throw new Error("must not execute"); } } };
  for (const route of ["/hub/", "/hub/index.md", "/learn/mcp-security/", "/unknown"]) {
    for (const method of ["GET", "HEAD"]) {
      const response = await worker.fetch(new Request(`https://example.com${route}`, { method, headers: { Accept: "text/markdown" } }), env);
      assert.equal(response.status, 404); assert.equal(response.headers.get("Vary"), null);
    }
  }
  assert.equal(touched, false);
  assert.equal((await worker.fetch(new Request("https://example.com/api/results", { method: "OPTIONS" }), {})).status, 204);
  assert.equal((await worker.fetch(new Request("https://example.com/api/results/not-a-uuid"), {})).status, 400);
  assert.equal((await worker.fetch(new Request("https://example.com/api/contact", { method: "POST", headers: { "Content-Type": "text/plain" }, body: "x" }), {})).status, 415);
  assert.equal((await worker.fetch(new Request("https://example.com/api/gh-advisory", { method: "POST", body: "{}" }), {})).status, 403);
});


test("Hub breadcrumbs preserve a path-prefixed base URL and section scripts stay external", t => {
  const f = buildFixture(t);
  const result = f.build("true", base, {}, { HUGO_BASEURL: "https://example.com/preview/" });
  assert.equal(result.status, 0, result.output);
  for (const [route, count] of [["hub/index.html", 2], ["hub/recipes/example-recipe/index.html", 3]]) {
    const blocks = scripts(f.built(route));
    for (const node of blocks) {
      if (["application/ld+json", "application/json"].includes(attr(node, "type"))) assert.doesNotThrow(() => JSON.parse(textContent(node)));
      else { assert.ok(attr(node, "src")); assert.equal(textContent(node).trim(), ""); }
    }
    const crumb = blocks.filter(node => attr(node, "type") === "application/ld+json").map(node => JSON.parse(textContent(node))).find(block => block["@type"] === "BreadcrumbList");
    assert.equal(crumb.itemListElement.length, count);
    assert.equal(new Set(crumb.itemListElement.map(item => item.item)).size, count);
    assert.equal(crumb.itemListElement[1].item, "https://example.com/preview/hub/");
  }
});

test("config change prose keeps the schema's Unicode character bound", () => {
  const listing = { ...base, type: "config", base_preset: "generic-agent", changes: [{ op: "set", path: "logging.level", value: "x".repeat(1000) }] };
  delete listing.learn_page;
  assert.doesNotThrow(() => validateListing(listing));
  listing.changes[0].value += "x";
  assert.throws(() => validateListing(listing));
});

test("duplicate generated listing paths fail the Hugo build", t => {
  const f = buildFixture(t);
  const result = f.build("true", [base, { ...base, title: "Collision" }]);
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /hub duplicate listing path/);
});
