import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const toolSrc = readFileSync(path.join(root, "themes/pipelab/assets/js/verify-tool.js"), "utf8");

function element() {
  const listeners = new Map();
  return {
    dataset: {},
    classList: { add() {}, remove() {} },
    textContent: "",
    value: "",
    disabled: false,
    files: [],
    addEventListener(type, fn) {
      const list = listeners.get(type) || [];
      list.push(fn);
      listeners.set(type, list);
    },
    dispatch(type, event) {
      for (const fn of listeners.get(type) || []) fn(event);
    },
  };
}

function page() {
  const tool = element();
  const chainFile = element();
  const chainText = element();
  const keyFile = element();
  const keyText = element();
  const dropzone = element();
  const fileStatus = element();
  const output = element();
  const consoleBox = element();
  const runButton = element();
  const sampleButton = element();
  const trust = element();
  const trustTitle = element();
  const trustCopy = element();
  consoleBox.dataset.consoleState = "idle";
  const nodes = new Map([
    ["[data-chain-file]", chainFile],
    ["[data-chain-text]", chainText],
    ["[data-key-file]", keyFile],
    ["[data-key-text]", keyText],
    ["[data-dropzone]", dropzone],
    ["[data-file-status]", fileStatus],
    ["[data-output]", output],
    [".verify-tool-console", consoleBox],
    ["[data-run]", runButton],
    ["[data-sample]", sampleButton],
    ["[data-trust-state]", trust],
    ["[data-trust-title]", trustTitle],
    ["[data-trust-copy]", trustCopy],
  ]);
  tool.querySelector = (selector) => nodes.get(selector) || null;
  const wasmBytes = new Uint8Array([1, 2, 3, 4]);
  tool.dataset.wasm = "/verifier.wasm";
  tool.dataset.wasmExec = "/wasm_exec.js";
  tool.dataset.memfs = "/receipt-memfs.js";
  tool.dataset.wasmExecIntegrity = "sha256-stub";
  tool.dataset.memfsIntegrity = "sha256-stub";
  tool.dataset.wasmIntegrity = "sha256-" + createHash("sha256").update(wasmBytes).digest("base64");
  return {
    tool, chainFile, chainText, keyText, dropzone, fileStatus, output, consoleBox, runButton, wasmBytes,
  };
}

function loadTool(ui, hooks) {
  const context = {
    console,
    setTimeout,
    clearTimeout,
    Promise,
    Uint8Array,
    Blob,
    crypto: webcrypto,
    TextEncoder,
    TextDecoder,
    btoa,
    document: {
      querySelector(selector) {
        return selector === ".verify-tool" ? ui.tool : null;
      },
      createElement() {
        return element();
      },
      head: {
        appendChild(node) {
          if (typeof node.onload === "function") node.onload();
        },
      },
    },
    fetch: async () => ({
      ok: true,
      headers: { get: () => String(ui.wasmBytes.byteLength) },
      arrayBuffer: async () => ui.wasmBytes.buffer,
    }),
    WebAssembly: { instantiate: async () => ({ instance: {} }) },
    Go: function Go() {
      return { importObject: {}, run() { return Promise.resolve(); } };
    },
  };
  context.window = context;
  context.globalThis = context;
  context.pipelockVerifyChain = function pipelockVerifyChain() {};
  context.pipelockVerifyBundle = function pipelockVerifyBundle() {};
  context.pipelabVerifyDispatch = {
    verify() {
      hooks.calls += 1;
      return { state: "valid", lines: ["VERDICT: VALID"] };
    },
  };
  vm.createContext(context);
  vm.runInContext(toolSrc, context);
  return context;
}

test("dropping a new file clears a verdict that is already on screen", () => {
  const ui = page();
  loadTool(ui, { calls: 0 });
  ui.consoleBox.dataset.consoleState = "valid";
  ui.output.textContent = "CHAIN VALID\nTRUST: pinned key";
  ui.dropzone.dispatch("drop", {
    preventDefault() {},
    dataTransfer: { files: [{ name: "other.jsonl", size: 20, type: "", text: async () => "{}\n" }] },
  });
  assert.equal(ui.consoleBox.dataset.consoleState, "idle");
  assert.match(ui.output.textContent, /Inputs changed/);
  assert.match(ui.fileStatus.textContent, /other\.jsonl/);
});

test("a check still running cannot paint a verdict after the key changes", async () => {
  const ui = page();
  const hooks = { calls: 0 };
  loadTool(ui, hooks);
  let releaseText;
  const file = {
    name: "chain.jsonl",
    size: 12,
    type: "",
    text() {
      return new Promise((resolve) => {
        releaseText = () => resolve("{\"payload\":1}\n");
      });
    },
  };
  ui.chainFile.dispatch("change", {});
  ui.chainFile.files = [file];
  ui.chainFile.dispatch("change", {});
  ui.runButton.dispatch("click", {});
  const deadline = Date.now() + 2000;
  while (!releaseText && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(typeof releaseText, "function");
  ui.keyText.value = "ab".repeat(32);
  ui.keyText.dispatch("input", {});
  releaseText();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(hooks.calls, 0);
  assert.notEqual(ui.consoleBox.dataset.consoleState, "valid");
  assert.match(ui.output.textContent, /Inputs changed/);
});
