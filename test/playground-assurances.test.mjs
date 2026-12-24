import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const sourceRoot = process.cwd();

function makeFixture(appraisal) {
  const root = mkdtempSync(path.join(os.tmpdir(), "site-assurance-test-"));
  const scenario = path.join(root, "static", "playground-replay", "signed-case");
  mkdirSync(scenario, { recursive: true });
  mkdirSync(path.join(root, "scripts"), { recursive: true });
  cpSync(
    path.join(sourceRoot, "scripts", "verify-playground-assurances.mjs"),
    path.join(root, "scripts", "verify-playground-assurances.mjs"),
  );
  writeFileSync(
    path.join(root, "scripts", "pipelock-verifier-pin.env"),
    "PIPELAB_VERIFIER_VERSION=3.4.0\n",
  );
  writeFileSync(
    path.join(root, "static", "playground-replay", "gallery.json"),
    JSON.stringify({ signer_key: "ab".repeat(32), scenarios: [{ id: "signed-case" }] }),
  );
  writeFileSync(
    path.join(root, "static", "playground-replay", "appraiser-trust.json"),
    `${JSON.stringify({
      trusted_keys: { "test-key": "00".repeat(32) },
      trust_entries: { "test-key": { mediator_id: "test-mediator", role: "mediator" } },
    })}\n`,
  );
  writeFileSync(path.join(scenario, "assurance.json"), "{}\n");
  writeFileSync(path.join(scenario, "appraisal.json"), `${JSON.stringify(appraisal)}\n`);

  const layout = path.join(root, "themes", "pipelab", "layouts", "playground");
  mkdirSync(layout, { recursive: true });
  const replayKey = "cd".repeat(32);
  writeFileSync(path.join(layout, "list.html"), `verify-run app/run --archive \\\n--orchestrator-key ${replayKey}\n`);
  const demo = path.join(root, "static", "playground", "demo");
  mkdirSync(path.join(demo, "kits"), { recursive: true });
  writeFileSync(path.join(demo, "viewer.js"), "tar xzf replay-bundle.tar.gz && ./pipelock-verifier verify-run pipelock-session --archive\n");
  const packed = spawnSync("python3", ["-c", `import io,sys,tarfile,zipfile
d, key = sys.argv[1:]
note = f"tar xzf replay-bundle.tar.gz\\npipelock-verifier verify-run pipelock-session --orchestrator-key {key} --archive\\n".encode()
with tarfile.open(d+"/replay-bundle.tar.gz","w:gz") as t:
  for name, data in (("pipelock-session/run.txt", b"bundle"), ("pipelock-session/VERIFY.txt", note), ("pipelock-session/replay-archive-authorization.json", b"{}")):
    m=tarfile.TarInfo(name); m.size=len(data); t.addfile(m, io.BytesIO(data))
for o, script in (("linux","verify.sh"),("macos","Verify.command"),("windows","Verify.bat")):
  body = f"verify-run run --orchestrator-key {key} --archive\\n".encode()
  with zipfile.ZipFile(d+"/kits/pipelock-verify-"+o+".zip","w") as z:
    z.writestr("pipelock-live-verify-"+o+"/app/run/run.txt", o.encode())
    z.writestr("pipelock-live-verify-"+o+"/app/run/replay-archive-authorization.json", b"{}")
    z.writestr("pipelock-live-verify-"+o+"/"+script, body)`, demo, replayKey], { encoding: "utf8", timeout: 10_000 });
  assert.equal(packed.status, 0, packed.stderr);

  const verifier = path.join(root, ".pipelock-verifier");
  writeFileSync(
    verifier,
    `#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
if (process.argv.includes("--version")) {
  console.log("pipelock-verifier 3.4.0 (test fixture)");
} else if (process.argv[2] === "audit-packet") {
  const key = process.argv[process.argv.indexOf("--key") + 1];
  if (process.env.FAKE_PACKET_REFUSED || key !== "ab".repeat(32)) {
    console.error("VALID PREFIX, END UNPROVEN");
    process.exit(3);
  }
} else if (process.argv[2] === "verify-run") {
  const key = process.argv[process.argv.indexOf("--orchestrator-key") + 1];
  const run = readFileSync(process.argv[3] + "/run.txt", "utf8");
  if ((!process.env.FAKE_ALLOW_MISSING_AUTH && !existsSync(process.argv[3] + "/replay-archive-authorization.json")) || process.env.FAKE_REPLAY_REFUSED === run || key !== "cd".repeat(32) || !process.argv.includes("--archive")) {
    console.error("VALID PREFIX, END UNPROVEN");
    process.exit(1);
  }
  console.log("archive mode: root-authorized permanent replay; delegation time window intentionally not evaluated");
  console.log("result: VALID");
} else {
  process.stdout.write(readFileSync(process.env.FAKE_VERIFIER_OUTPUT, "utf8"));
}
`,
  );
  chmodSync(verifier, 0o755);
  return { root, scenario, verifier };
}

function runFixture(fixture, output, env = {}) {
  const outputPath = path.join(fixture.root, "verifier-output.json");
  writeFileSync(outputPath, `${JSON.stringify(output)}\n`);
  return spawnSync(process.execPath, ["scripts/verify-playground-assurances.mjs"], {
    cwd: fixture.root,
    encoding: "utf8",
    env: {
      ...process.env,
      FAKE_VERIFIER_OUTPUT: outputPath,
      ...env,
    },
  });
}

const validAppraisal = {
  profile: "aarp/v0.1",
  assertion_signed: true,
  signatures: [{ alg: "ed25519", key_id: "test-key", signer_role: "mediator", status: "verified" }],
  verified_claims: ["mediator_key_pinned", "receipt_signature_valid"],
  axes: {
    identity: ["mediator_key_pinned"],
    integrity: ["receipt_signature_valid"],
  },
  assurance: { axes_with_verified_claims: ["identity", "integrity"] },
};

test("accepts a pinned signature appraisal that matches the committed bytes", () => {
  const fixture = makeFixture(validAppraisal);
  const result = runFixture(fixture, validAppraisal);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /1 audit packets and signed appraisals verified, with 4 replay downloads,/);
});

test("rejects an appraisal-matching exit-zero verifier output whose signature verdict is false", () => {
  const invalidAppraisal = {
    profile: "aarp/v0.1",
    assertion_signed: false,
    signatures: [{ alg: "ed25519", key_id: "test-key", signer_role: "mediator", status: "failed" }],
    verified_claims: [],
    axes: {},
    assurance: { axes_with_verified_claims: [] },
  };
  const fixture = makeFixture(invalidAppraisal);
  const result = runFixture(fixture, invalidAppraisal);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /without validating the required signatures and trust binding/);
});

test("rejects a valid signature appraisal that differs from the committed projection", () => {
  const fixture = makeFixture({ ...validAppraisal, does_not_assert: ["action_safety"] });
  const result = runFixture(fixture, validAppraisal);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /differs from committed appraisal\.json/);
});

test("rejects required claims that are not bound to their AARP assurance axes", () => {
  const unboundAppraisal = {
    ...validAppraisal,
    axes: { identity: [], integrity: [] },
    assurance: { axes_with_verified_claims: [] },
  };
  const fixture = makeFixture(unboundAppraisal);
  const result = runFixture(fixture, unboundAppraisal);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /without validating the required signatures and trust binding/);
});

test("rejects duplicate gallery ids that would verify one envelope twice", () => {
  const fixture = makeFixture(validAppraisal);
  writeFileSync(
    path.join(fixture.root, "static", "playground-replay", "gallery.json"),
    JSON.stringify({ signer_key: "ab".repeat(32), scenarios: [{ id: "signed-case" }, { id: "signed-case" }] }),
  );
  const result = runFixture(fixture, validAppraisal);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /duplicate scenario id/);
});

test("rejects an on-disk signed envelope omitted from the gallery", () => {
  const fixture = makeFixture(validAppraisal);
  const omitted = path.join(fixture.root, "static", "playground-replay", "omitted-case");
  mkdirSync(omitted);
  writeFileSync(path.join(omitted, "assurance.json"), "{}\n");
  writeFileSync(path.join(omitted, "appraisal.json"), `${JSON.stringify(validAppraisal)}\n`);
  const result = runFixture(fixture, validAppraisal);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /omitted=omitted-case/);
});

test("rejects a published audit packet the pinned verifier refuses", () => {
  const fixture = makeFixture(validAppraisal);
  const result = runFixture(fixture, validAppraisal, { FAKE_PACKET_REFUSED: "1" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /signed-case: audit packet refused \(exit 3\): VALID PREFIX, END UNPROVEN/);
});

test("rejects a replay download the pinned verifier refuses or cannot open", () => {
  for (const [run, name] of [["bundle", "replay-bundle.tar.gz"], ["linux", "kits/pipelock-verify-linux.zip"], ["macos", "kits/pipelock-verify-macos.zip"], ["windows", "kits/pipelock-verify-windows.zip"]]) {
    const fixture = makeFixture(validAppraisal);
    const refused = runFixture(fixture, validAppraisal, { FAKE_REPLAY_REFUSED: run });
    assert.equal(refused.status, 1);
    assert.ok(refused.stderr.includes(`${name}: replay refused (exit 1): VALID PREFIX, END UNPROVEN`), refused.stderr);
    writeFileSync(path.join(fixture.root, "static", "playground", "demo", name), "not an archive");
    const broken = runFixture(fixture, validAppraisal);
    assert.equal(broken.status, 1);
    assert.ok(broken.stderr.includes(`${name}: cannot unpack`), broken.stderr);
  }
});

test("rejects archive mode that still succeeds after the authorization is removed", () => {
  const fixture = makeFixture(validAppraisal);
  const result = runFixture(fixture, validAppraisal, { FAKE_ALLOW_MISSING_AUTH: "1" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /replay-bundle\.tar\.gz: archive mode accepted a run with no authorization/);
});

test("rejects a page command or launcher that drops archive verification", () => {
  const fixture = makeFixture(validAppraisal);
  const demo = path.join(fixture.root, "static", "playground", "demo");
  const kit = path.join(demo, "kits", "pipelock-verify-linux.zip");
  const packed = readFileSync(kit);
  const rewritten = spawnSync("python3", ["-c", `import zipfile,sys
with zipfile.ZipFile(sys.argv[1],"w") as z:
  z.writestr("pipelock-live-verify-linux/app/run/run.txt", "linux")
  z.writestr("pipelock-live-verify-linux/verify.sh", "verify-run run --orchestrator-key ${"cd".repeat(32)}")`, kit], { encoding: "utf8" });
  assert.equal(rewritten.status, 0, rewritten.stderr);
  const launcher = runFixture(fixture, validAppraisal);
  assert.equal(launcher.status, 1);
  assert.match(launcher.stderr, /pipelock-verify-linux\.zip: visitor command does not select archive verification/);
  writeFileSync(kit, packed);
  writeFileSync(path.join(demo, "viewer.js"), "tar xzf replay-bundle.tar.gz && ./pipelock-verifier verify-run pipelock-session\n");
  const dropped = runFixture(fixture, validAppraisal);
  assert.equal(dropped.status, 1);
  assert.match(dropped.stderr, /playground replay command does not select archive verification/);
});

test("rejects an episode whose key or packet differs from the gallery", () => {
  const key = "ab".repeat(32);
  for (const [packet, pageKey, expected, folder = "./packet"] of [
    ["signed-case", "cd".repeat(32), /002\.md: signer key differs from the gallery/],
    ["missing-case", key, /002\.md: packet missing-case is not in the gallery/],
    ["signed-case", key, /002\.md: verify command is not the one this audit runs/, "."],
    ["signed-case", key, null],
  ]) {
    const fixture = makeFixture(validAppraisal);
    const episodes = path.join(fixture.root, "content", "make-it-leak");
    mkdirSync(episodes, { recursive: true });
    writeFileSync(path.join(episodes, "002.md"), `---\npacket: "${packet}"\nsigner_key: "${key}"\n---\npipelock-verifier audit-packet ${folder} --key ${pageKey}\n`);
    const result = runFixture(fixture, validAppraisal);
    assert.equal(result.status, expected ? 1 : 0, result.stderr);
    if (expected) assert.match(result.stderr, expected);
  }
});

test("the standalone packet download is a current gallery packet", () => {
  const files = JSON.parse(spawnSync("python3", ["-c",
    "import hashlib,json,sys,zipfile\nwith zipfile.ZipFile(sys.argv[1]) as z:\n print(json.dumps({n: hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist()}))",
    path.join(sourceRoot, "static/playground/demo/audit-packet.zip"),
  ], { encoding: "utf8", timeout: 10_000 }).stdout);
  const names = ["evidence.jsonl", "manifest.json", "packet.json", "summary.md", "verifier.txt"];
  assert.deepEqual(Object.keys(files).sort(), names.map((name) => `packet/${name}`));
  for (const name of names) {
    const published = readFileSync(path.join(sourceRoot, "static/playground-replay/secret-exfil-url-blocked", name));
    assert.equal(files[`packet/${name}`], createHash("sha256").update(published).digest("hex"), name);
  }
});
