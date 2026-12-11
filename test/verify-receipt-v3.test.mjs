import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { test } from "node:test";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Fixture is the public Pipelock conformance vector g02-valid-signature:
// a closed two-record v3 stream that verifies pinned and complete.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dispatchSrc = readFileSync(path.join(root, "themes/pipelab/assets/js/verify-dispatch.js"), "utf8");
const wasmExecSrc = readFileSync(path.join(root, "themes/pipelab/assets/verifier/wasm_exec.js"), "utf8");
const memfsSrc = readFileSync(path.join(root, "themes/pipelab/assets/verifier/receipt-memfs.js"), "utf8");
const fixtureName = "11111111111111111111111111111111-0000000000000000.receipt-v3.jsonl";
const v3Text = readFileSync(path.join(root, "test/fixtures/verify", fixtureName), "utf8");
const v3Key = readFileSync(path.join(root, "test/fixtures/verify/v3-pinned.pub"), "utf8").trim();
const legacyText = readFileSync(path.join(root, "themes/pipelab/assets/verifier/evidence-proxy-0.jsonl"), "utf8");
const legacyKey = readFileSync(path.join(root, "themes/pipelab/assets/verifier/receipt-key.pub.txt"), "utf8").trim();
const shippedWasm = path.join(root, "themes/pipelab/assets/verifier/pipelock-verifier.wasm");
const verifierDir = path.join(root, "themes/pipelab/assets/verifier");
const parityDir = path.join(root, "test/fixtures/verify/parity");
const parity = JSON.parse(readFileSync(path.join(parityDir, "expect.json"), "utf8"));

function loadDispatch() {
  const context = {
    TextEncoder,
    TextDecoder,
    Uint8Array,
    JSON,
    console,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(dispatchSrc, context);
  return context.pipelabVerifyDispatch;
}

function tamperOneByte(text) {
  const marker = '"instance":"example"';
  const at = text.indexOf(marker);
  assert.notEqual(at, -1);
  const index = at + marker.length - 2;
  assert.equal(text[index], "e");
  return text.slice(0, index) + "f" + text.slice(index + 1);
}

function bootContext(wasmPath, options = {}) {
  const context = {
    console,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    WebAssembly,
    URL,
    crypto: webcrypto,
    performance,
    setTimeout,
    clearTimeout,
    Math,
    Date,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Error,
    JSON,
    Promise,
    Map,
    Set,
  };
  context.globalThis = context;
  context.window = context;
  context.wasmBytes = new Uint8Array(readFileSync(wasmPath));
  vm.createContext(context);
  vm.runInContext(wasmExecSrc, context);
  if (options.memfs !== false) vm.runInContext(memfsSrc, context);
  vm.runInContext(dispatchSrc, context);
  return context;
}

async function startWasm(context) {
  await vm.runInContext(`(async () => {
    const go = new Go();
    const result = await WebAssembly.instantiate(wasmBytes, go.importObject);
    const run = go.run(result.instance);
    if (run && typeof run.catch === "function") run.catch(() => {});
    const deadline = Date.now() + 8000;
    while (typeof pipelockVerifyChain !== "function" && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    if (typeof pipelockVerifyChain !== "function") throw new Error("verifier did not initialize");
  })()`, context);
}

function presented(context, text, fileName, pinnedKey) {
  context.inputText = text;
  context.inputName = fileName;
  context.inputKey = pinnedKey;
  return vm.runInContext(`pipelabVerifyDispatch.verify({
    text: inputText,
    fileName: inputName,
    pinnedKey: inputKey,
  }, {
    pipelockVerifyChain: typeof pipelockVerifyChain === "function" ? pipelockVerifyChain : undefined,
    pipelockVerifyReceiptV3: typeof pipelockVerifyReceiptV3 === "function" ? pipelockVerifyReceiptV3 : undefined,
    pipelockMountReceiptGroup: typeof pipelockMountReceiptGroup === "function" ? pipelockMountReceiptGroup : undefined,
    pipelockUnmountReceiptGroup: typeof pipelockUnmountReceiptGroup === "function" ? pipelockUnmountReceiptGroup : undefined,
  })`, context);
}

function assertNotShownValid(result) {
  assert.notEqual(result.state, "valid");
  assert.notEqual(result.lines[0], "VERDICT: VALID");
  assert.notEqual(result.lines[0], "CHAIN VALID");
}

test("the verify page says a restart that continues in another file is a CLI check", () => {
  const page = readFileSync(path.join(root, "themes/pipelab/layouts/verify/single.html"), "utf8");
  const markdown = readFileSync(path.join(root, "themes/pipelab/layouts/verify/single.markdown.md"), "utf8");
  for (const copy of [page, markdown]) {
    assert.match(copy, /one file/);
    assert.match(copy, /later file after a restart/);
    assert.match(copy, /pipelock verify-receipt/);
  }
});

test("v3 presentation keeps incomplete, unpinned, and unknown off the valid state", () => {
  const dispatch = loadDispatch();
  const incomplete = dispatch.presentV3({
    verdict: "INCOMPLETE", integrity: "ok", completeness: "incomplete", exit_code: 3,
    trust_state: "pinned", trust: { mode: "pinned_keys" }, counts: { complete: false, effects_unknown: 0 },
  });
  assert.equal(incomplete.state, "incomplete");
  assertNotShownValid(incomplete);
  assert.match(incomplete.lines.join("\n"), /COMPLETENESS: incomplete/);

  const unpinned = dispatch.presentV3({
    verdict: "SELF-CONSISTENT ONLY", integrity: "ok", completeness: "complete", exit_code: 0,
    trust_state: "unpinned", trust: { mode: "unpinned" }, counts: { complete: true, effects_unknown: 0 },
  });
  assert.equal(unpinned.state, "unpinned");
  assertNotShownValid(unpinned);
  assert.match(unpinned.lines.join("\n"), /TRUST: unpinned/);

  const unknown = dispatch.presentV3({
    verdict: "VALID", integrity: "ok", completeness: "complete", exit_code: 0,
    trust_state: "pinned", trust: { mode: "pinned_keys" }, counts: { complete: true, effects_unknown: 2 },
  });
  assert.equal(unknown.state, "incomplete");
  assertNotShownValid(unknown);

  const base = {
    verdict: "VALID", integrity: "ok", completeness: "complete", exit_code: 0,
    trust_state: "pinned", trust: { mode: "pinned_keys" },
  };
  const omittedComplete = dispatch.presentV3({ ...base, counts: { effects_unknown: 0 } });
  assert.notEqual(omittedComplete.state, "valid");
  assertNotShownValid(omittedComplete);
  const omittedUnknown = dispatch.presentV3({ ...base, counts: { complete: true } });
  assert.notEqual(omittedUnknown.state, "valid");
  assertNotShownValid(omittedUnknown);
  const splitTrust = dispatch.presentV3({
    ...base,
    trust_state: "unpinned",
    trust: { mode: "pinned_keys" },
    counts: { complete: true, effects_unknown: 0 },
  });
  assert.notEqual(splitTrust.state, "valid");
  assertNotShownValid(splitTrust);

  const missing = dispatch.verify({ text: v3Text, fileName: fixtureName, pinnedKey: v3Key }, {});
  assert.equal(missing.state, "fail");
  assert.equal(missing.lines.includes(dispatch.unsupportedMessage), true);
});

test("standalone pipelock demo JSON is rejected instead of treated as a chain", () => {
  const dispatch = loadDispatch();
  const demo = JSON.stringify({
    version: 1,
    action_record: { verdict: "block" },
    signature: "ed25519:abcd",
    signer_key: "ab".repeat(32),
  }, null, 2);
  assert.equal(dispatch.isStandaloneReceipt(demo), true);
  const result = dispatch.verify({ text: demo, fileName: "demo.json", pinnedKey: "ab".repeat(32) }, {
    pipelockVerifyChain() { throw new Error("legacy chain must not see a demo JSON file"); },
  });
  assert.equal(result.state, "fail");
  assert.match(result.lines.join("\n"), /do not open in this browser verifier/);
  assertNotShownValid(result);
});

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

// Every .wasm file in the repository, skipping generated and dependency trees.
function wasmFiles(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if ([".git", "node_modules", "public", "resources"].includes(entry.name)) continue;
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) wasmFiles(target, found);
    else if (entry.name.endsWith(".wasm")) found.push(path.relative(root, target));
  }
  return found;
}

let shipped;
function shippedVerifier() {
  shipped ??= (async () => {
    const context = bootContext(shippedWasm);
    await startWasm(context);
    return context;
  })();
  return shipped;
}

test("the verifier files match provenance.json and there is one wasm copy", () => {
  const provenance = JSON.parse(readFileSync(path.join(verifierDir, "provenance.json"), "utf8"));
  for (const part of ["wasm", "receipt_memfs", "wasm_exec"]) {
    const file = path.join(verifierDir, provenance[part].file);
    assert.equal(sha256(file), provenance[part].sha256, `${provenance[part].file} does not match provenance.json`);
  }
  assert.match(provenance.wasm.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(wasmFiles(root), ["themes/pipelab/assets/verifier/pipelock-verifier.wasm"]);
});

test("legacy chain still verifies when the receipt filesystem helper is absent", async () => {
  const context = bootContext(shippedWasm, { memfs: false });
  await startWasm(context);
  assert.equal(typeof context.pipelockMountReceiptGroup, "undefined");
  const legacy = presented(context, legacyText, "evidence-proxy-0.jsonl", legacyKey);
  assert.equal(legacy.state, "valid", legacy.lines.join("\n"));
  const blocked = presented(context, v3Text, fixtureName, v3Key);
  assert.equal(blocked.state, "fail", blocked.lines.join("\n"));
  assertNotShownValid(blocked);
});

test("shipped verifier wasm verifies the pinned v3 conformance vector and the legacy reference chain", async () => {
  const context = await shippedVerifier();
  assert.equal(typeof context.pipelockVerifyReceiptV3, "function");
  assert.equal(typeof context.pipelockMountReceiptGroup, "function");

  const valid = presented(context, v3Text, fixtureName, v3Key);
  assert.equal(valid.state, "valid", valid.lines.join("\n"));
  assert.equal(valid.lines[0], "VERDICT: VALID");
  assert.match(valid.lines.join("\n"), /TRUST: pinned key/);
  assert.match(valid.lines.join("\n"), /COMPLETENESS: complete/);
  assert.match(valid.lines.join("\n"), /INTEGRITY: ok/);

  const pasted = presented(context, v3Text, "", v3Key);
  assert.equal(pasted.state, "valid", pasted.lines.join("\n"));

  const badLayout = presented(context, v3Text, "bad.receipt-v3.jsonl", v3Key);
  assert.equal(badLayout.state, "fail", badLayout.lines.join("\n"));
  assertNotShownValid(badLayout);
  assert.match(badLayout.lines.join("\n"), /FILE_LAYOUT/);

  const futureProfile = presented(
    context,
    v3Text,
    "11111111111111111111111111111111-0000000000000000.receipt-v4.jsonl",
    v3Key,
  );
  assert.equal(futureProfile.state, "incomplete", futureProfile.lines.join("\n"));
  assertNotShownValid(futureProfile);
  assert.match(futureProfile.lines.join("\n"), /UNKNOWN_PROFILE/);

  const tampered = presented(context, tamperOneByte(v3Text), fixtureName, v3Key);
  assert.equal(tampered.state, "fail", tampered.lines.join("\n"));
  assertNotShownValid(tampered);
  assert.match(tampered.lines.join("\n"), /SIGNATURE_EQUATION/);

  const unpinned = presented(context, v3Text, fixtureName, "");
  assert.equal(unpinned.state, "unpinned", unpinned.lines.join("\n"));
  assertNotShownValid(unpinned);

  const legacy = presented(context, legacyText, "evidence-proxy-0.jsonl", legacyKey);
  assert.equal(legacy.state, "valid", legacy.lines.join("\n"));
  assert.equal(legacy.lines[0], "CHAIN VALID");
});

// The publisher's profile suffix is case-sensitive. Changing only that case
// must not skip FILE_LAYOUT or UNKNOWN_PROFILE by taking the explicit-format
// path, and it must not pull a legacy chain into the v3 reader.
test("a case-variant receipt profile suffix is not a pinned v3 accept", async () => {
  const context = await shippedVerifier();
  const upperLayout = presented(context, v3Text, "bad.receipt-v3.JSONL", v3Key);
  assert.equal(upperLayout.state, "fail", upperLayout.lines.join("\n"));
  assertNotShownValid(upperLayout);
  assert.match(upperLayout.lines.join("\n"), /V3_CONTENT_UNCLAIMED/);

  const upperStream = presented(context, v3Text, fixtureName.replace(".jsonl", ".JSONL"), v3Key);
  assert.equal(upperStream.state, "fail", upperStream.lines.join("\n"));
  assertNotShownValid(upperStream);
  assert.match(upperStream.lines.join("\n"), /V3_CONTENT_UNCLAIMED/);

  const upperFuture = presented(
    context,
    v3Text,
    "11111111111111111111111111111111-0000000000000000.receipt-v4.JSONL",
    v3Key,
  );
  assert.equal(upperFuture.state, "fail", upperFuture.lines.join("\n"));
  assertNotShownValid(upperFuture);
  assert.match(upperFuture.lines.join("\n"), /V3_CONTENT_UNCLAIMED/);

  const legacyCase = presented(context, legacyText, "evidence-proxy-0.receipt-v3.JSONL", legacyKey);
  assert.equal(legacyCase.state, "valid", legacyCase.lines.join("\n"));
  assert.equal(legacyCase.lines[0], "CHAIN VALID");
});

// Each case records what pipelock verify-receipt returned for the same bytes
// and key at parity.pipelock_commit; the page must reach the same outcome.
for (const c of parity.cases) {
  test(`CLI parity: ${c.name}`, async () => {
    const context = await shippedVerifier();
    const sample = parity.samples[c.sample];
    let text = readFileSync(path.join(parityDir, sample.file), "utf8");
    if (c.tamper) {
      assert.equal(text[c.tamper.offset], c.tamper.from, "tamper offset no longer points at the recorded byte");
      text = text.slice(0, c.tamper.offset) + c.tamper.to + text.slice(c.tamper.offset + 1);
    }
    const key = readFileSync(path.join(parityDir, c.key || sample.signer), "utf8").trim();
    const result = presented(context, text, c.pasted ? "" : sample.file, key);
    const shown = result.lines.join("\n");
    assert.equal(result.state, c.browser.state, shown);
    assert.equal(result.lines[0], c.browser.first, shown);
    if (c.cli.exit === 0) assert.equal(result.state, "valid", shown);
    if (c.cli.exit === 1 && !c.browser.requiresScopeLine) assertNotShownValid(result);
    if (c.sample === "v3") assert.equal(result.lines[0], `VERDICT: ${c.cli.verdict}`, shown);
    if (c.sample === "legacy" && result.state === "valid") {
      assert.match(shown, /^SCOPE: This checks the signed action receipts in the file/m);
    }
  });
}
