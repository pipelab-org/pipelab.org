// Browser-local receipt-chain and published-session-bundle verification. Input is never
// uploaded; dynamic output is assigned through textContent only.
(function () {
  "use strict";

  var tool = document.querySelector(".verify-tool");
  if (!tool) return;

  var MAX_INPUT_BYTES = 25 * 1024 * 1024;
  var MAX_KEY_BYTES = 32 * 1024;
  var MAX_WASM_BYTES = 20 * 1024 * 1024;
  // Match Pipelock's bounded recorder-reader ceiling. Raw receipt JSONL can
  // take its compatibility path in the verifier, so bound the number of
  // synchronous signature checks before entering WebAssembly.
  var MAX_CHAIN_RECORDS = 10000;
  var chainFile = tool.querySelector("[data-chain-file]");
  var chainText = tool.querySelector("[data-chain-text]");
  var keyFile = tool.querySelector("[data-key-file]");
  var keyText = tool.querySelector("[data-key-text]");
  var dropzone = tool.querySelector("[data-dropzone]");
  var fileStatus = tool.querySelector("[data-file-status]");
  var output = tool.querySelector("[data-output]");
  var consoleBox = tool.querySelector(".verify-tool-console");
  var runButton = tool.querySelector("[data-run]");
  var sampleButton = tool.querySelector("[data-sample]");
  var trust = tool.querySelector("[data-trust-state]");
  var trustTitle = tool.querySelector("[data-trust-title]");
  var trustCopy = tool.querySelector("[data-trust-copy]");
  var selectedFile = null;
  var verifierReady = null;
  // Bumps when the key or the file changes, including while a check is running.
  // A finished check paints only if this value is still the one it started with.
  var inputGeneration = 0;
  var activeRuns = 0;
  var pendingKeyReads = 0;

  function syncRunButton() {
    runButton.disabled = activeRuns > 0 || pendingKeyReads > 0;
  }

  function byteLength(text) {
    return new Blob([text]).size;
  }

  function setOutput(state, lines) {
    consoleBox.dataset.consoleState = state;
    output.textContent = Array.isArray(lines) ? lines.join("\n") : String(lines);
  }

  var STALE_INPUT = "Inputs changed. Click Verify locally to check them.";

  // A check that started on older inputs must not replace a newer result, and
  // must not leave "running" up after the inputs moved.
  function setRunOutput(generation, state, lines) {
    if (generation !== inputGeneration) {
      if (consoleBox.dataset.consoleState === "running" && activeRuns <= 1) setOutput("idle", STALE_INPUT);
      return;
    }
    setOutput(state, lines);
  }

  function setFileStatus(message, state) {
    fileStatus.textContent = message;
    fileStatus.dataset.state = state || "idle";
  }

  // Any change to the key or the input invalidates a shown result, so a green
  // verdict never stays on screen for inputs it did not check.
  function invalidateResult() {
    inputGeneration++;
    if (consoleBox.dataset.consoleState === "running") return;
    if (consoleBox.dataset.consoleState !== "idle") {
      setOutput("idle", STALE_INPUT);
    }
  }

  function hasPinnedKey() {
    return keyText.value.trim().length > 0;
  }

  function updateTrustState() {
    if (hasPinnedKey()) {
      trust.dataset.trustState = "pinned";
      trustTitle.textContent = "Pinned to the supplied key";
      trustCopy.textContent = "The verifier will require each receipt-chain segment to match the public key you supplied. Nothing is verified until you run it.";
      return;
    }
    trust.dataset.trustState = "unpinned";
    trustTitle.textContent = "Internal consistency only";
    trustCopy.textContent = "No key is pinned. The tool can check whether supplied records agree with their embedded signer key, but cannot establish whose key it is.";
  }

  async function bytesWithLimit(response, maxBytes, label) {
    var contentLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > maxBytes) throw new Error(label + " is too large");
    var buffer = await response.arrayBuffer();
    if (buffer.byteLength > maxBytes) throw new Error(label + " is too large");
    return new Uint8Array(buffer);
  }

  function loadScript(src, integrity, label) {
    return new Promise(function (resolve, reject) {
      if (!integrity) { reject(new Error(label + " is missing its expected integrity digest")); return; }
      var script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.integrity = integrity;
      script.onload = resolve;
      script.onerror = function () { reject(new Error("could not load " + label)); };
      document.head.appendChild(script);
    });
  }

  // Fail closed: when a build-time digest is expected, refuse to proceed
  // unless the fetched bytes can be verified against it. That means a
  // non-HTTPS context (no crypto.subtle) refuses rather than skipping.
  async function checkDigest(bytes, integrity, label) {
    if (!integrity) throw new Error(label + " is missing its expected integrity digest");
    var parts = integrity.split("-");
    if (parts[0] !== "sha256" || !parts[1]) throw new Error(label + " has an unsupported integrity format");
    if (!window.crypto || !window.crypto.subtle) throw new Error("a secure (HTTPS) context is required to verify " + label + " integrity");
    var digest = await window.crypto.subtle.digest("SHA-256", bytes);
    var b64 = btoa(String.fromCharCode.apply(null, new Uint8Array(digest)));
    if (b64 !== parts[1]) throw new Error(label + " failed its integrity check");
  }

  function ensureVerifier() {
    if (verifierReady) return verifierReady;
    verifierReady = (async function () {
      // Always instantiate our own digest-verified module; preexisting
      // globals of the same names are not trusted to be the shipped verifier.
      // The memory filesystem must load after the Go runtime stub, which marks
      // its file flags as unused, and before the module starts.
      await loadScript(tool.dataset.wasmExec, tool.dataset.wasmExecIntegrity, "the Go WASM runtime");
      if (!tool.dataset.memfs || !tool.dataset.memfsIntegrity) throw new Error("the receipt filesystem helper is missing its expected integrity digest");
      await loadScript(tool.dataset.memfs, tool.dataset.memfsIntegrity, "the receipt filesystem helper");
      var response = await fetch(tool.dataset.wasm, { cache: "force-cache", redirect: "error" });
      if (!response.ok) throw new Error("verifier download failed (" + response.status + ")");
      var wasm = await bytesWithLimit(response, MAX_WASM_BYTES, "verifier wasm");
      await checkDigest(wasm, tool.dataset.wasmIntegrity, "verifier wasm");
      var go = new window.Go();
      var result = await WebAssembly.instantiate(wasm, go.importObject);
      var run = go.run(result.instance);
      if (run && typeof run.catch === "function") run.catch(function () {});
      var deadline = Date.now() + 8000;
      // pipelockVerifyReceiptV3 is optional. An older build still checks legacy
      // chains; a v3 stream then gets an explicit unsupported result.
      while ((typeof window.pipelockVerifyChain !== "function" || typeof window.pipelockVerifyBundle !== "function") && Date.now() < deadline) {
        await new Promise(function (resolve) { setTimeout(resolve, 25); });
      }
      if (typeof window.pipelockVerifyChain !== "function" || typeof window.pipelockVerifyBundle !== "function") {
        throw new Error("verifier did not initialize");
      }
    })();
    verifierReady.catch(function () { verifierReady = null; });
    return verifierReady;
  }

  function isJsonlFile(file) {
    return /\.jsonl$/i.test(file.name) || /jsonl/i.test(file.type || "");
  }

  function setSelectedFile(file) {
    if (!file) return;
    if (file.size > MAX_INPUT_BYTES) {
      selectedFile = null;
      setFileStatus("Rejected: " + file.name + " exceeds the 25 MB local input limit.", "fail");
      setOutput("fail", "INPUT REJECTED\nThe selected file exceeds this tool's 25 MB limit. Nothing was uploaded.");
      return;
    }
    selectedFile = file;
    var kind = isJsonlFile(file) ? "JSONL receipt chain" : (/\.json$/i.test(file.name) ? "JSON receipt file" : "published session bundle");
    setFileStatus(kind + " selected: " + file.name + " (" + Math.ceil(file.size / 1024) + " KB).", "ready");
    if (isJsonlFile(file)) chainText.value = "";
  }

  function assertChainRecordLimit(chain) {
    var records = 0;
    var hasContent = false;
    for (var i = 0; i < chain.length; i++) {
      var code = chain.charCodeAt(i);
      if (code === 10) {
        if (hasContent) {
          records++;
          if (records > MAX_CHAIN_RECORDS) throw new Error("chain exceeds the 10,000-record local limit");
          hasContent = false;
        }
      } else if (code > 32) {
        hasContent = true;
      }
    }
    if (hasContent && records + 1 > MAX_CHAIN_RECORDS) throw new Error("chain exceeds the 10,000-record local limit");
  }

  function addChecks(lines, result) {
    if (!result || !Array.isArray(result.checks)) return;
    result.checks.forEach(function (check) {
      lines.push("CHECK " + (check.pass ? "PASS" : "FAIL") + ": " + String(check.name || "unnamed"));
    });
  }



  function bundleResultLines(result) {
    var lines = [result && result.valid ? "BUNDLE VALID" : "VERIFICATION FAILED", "TRUST: verified against the compiled PipeLab published key"];
    if (result && result.receipts != null) lines.push("RECEIPTS: " + result.receipts);
    if (result && (result.root_hash || result.rootHash)) lines.push("ROOT HASH: " + (result.root_hash || result.rootHash));
    addChecks(lines, result);
    if (!result || !result.valid) lines.push("ERROR: " + ((result && result.error) || "bundle did not verify"));
    lines.push("");
    lines.push("LIMITS: A valid bundle does not prove that the supplied records are complete or that its producer was honest.");
    return lines;
  }

  async function verifyChain(chain, fileName, generation) {
    if (byteLength(chain) > MAX_INPUT_BYTES) throw new Error("chain text exceeds the 25 MB local input limit");
    assertChainRecordLimit(chain);
    if (generation !== inputGeneration) {
      setRunOutput(generation, "idle", STALE_INPUT);
      return;
    }
    if (!window.pipelabVerifyDispatch || typeof window.pipelabVerifyDispatch.verify !== "function") {
      throw new Error("verifier dispatch did not load");
    }
    var presented = window.pipelabVerifyDispatch.verify({
      text: chain,
      fileName: fileName || "",
      pinnedKey: keyText.value
    }, window);
    setRunOutput(generation, presented.state, presented.lines);
  }

  async function verifyBundle(file, generation) {
    var bytes = new Uint8Array(await file.arrayBuffer());
    if (generation !== inputGeneration) {
      setRunOutput(generation, "idle", STALE_INPUT);
      return;
    }
    if (bytes.byteLength > MAX_INPUT_BYTES) throw new Error("bundle exceeds the 25 MB local input limit");
    var result = window.pipelockVerifyBundle(bytes);
    setRunOutput(generation, result && result.valid ? "valid" : "fail", bundleResultLines(result));
  }

  async function runVerification() {
    var generation = inputGeneration;
    activeRuns++;
    syncRunButton();
    if (byteLength(keyText.value) > MAX_KEY_BYTES) {
      setRunOutput(generation, "fail", "INPUT REJECTED\nThe pasted public key exceeds the 32 KB limit. An Ed25519 public key is 64 hex characters.");
      activeRuns--;
      syncRunButton();
      return;
    }
    setRunOutput(generation, "running", "Loading the verifier into this browser...");
    try {
      await ensureVerifier();
      if (generation !== inputGeneration) {
        setRunOutput(generation, "idle", STALE_INPUT);
        return;
      }
      if (selectedFile && !isJsonlFile(selectedFile) && !/\.json$/i.test(selectedFile.name)) {
        setRunOutput(generation, "running", "Checking the published session bundle locally...");
        await verifyBundle(selectedFile, generation);
      } else {
        var chain = selectedFile ? await selectedFile.text() : chainText.value;
        var fileName = selectedFile ? selectedFile.name : "";
        if (generation !== inputGeneration) {
          setRunOutput(generation, "idle", STALE_INPUT);
          return;
        }
        if (!chain.trim()) throw new Error("add a JSONL receipt chain or a v3 receipt stream before verifying");
        setRunOutput(generation, "running", "Checking the receipt locally...");
        await verifyChain(chain, fileName, generation);
      }
    } catch (error) {
      setRunOutput(generation, "fail", ["VERIFICATION FAILED", "ERROR: " + (error && error.message ? error.message : "unknown error"), "", "Nothing was uploaded.", "", "Run locally instead:", "  pipelock verify-receipt --key <key> <file>", "  https://pipelab.org/learn/verify-a-receipt/"]);
    } finally {
      activeRuns--;
      syncRunButton();
    }
  }

  async function loadSample() {
    var sampleGen = ++inputGeneration;
    sampleButton.disabled = true;
    setOutput("running", "Loading the published reference capture into this page...");
    try {
      var responses = await Promise.all([
        fetch(tool.dataset.sampleChain, { cache: "no-cache", redirect: "error" }),
        fetch(tool.dataset.sampleKey, { cache: "no-cache", redirect: "error" })
      ]);
      if (!responses[0].ok || !responses[1].ok) throw new Error("could not load the reference capture");
      var chainBytes = await bytesWithLimit(responses[0], MAX_INPUT_BYTES, "reference chain");
      await checkDigest(chainBytes, tool.dataset.sampleChainIntegrity, "reference chain");
      var keyBytes = await bytesWithLimit(responses[1], MAX_KEY_BYTES, "reference key");
      await checkDigest(keyBytes, tool.dataset.sampleKeyIntegrity, "reference key");
      if (sampleGen !== inputGeneration) return;
      inputGeneration++;
      chainText.value = new TextDecoder().decode(chainBytes);
      keyText.value = new TextDecoder().decode(keyBytes).trim();
      selectedFile = null;
      if (chainFile) chainFile.value = "";
      setFileStatus("Reference JSONL chain loaded for local verification.", "ready");
      updateTrustState();
      setOutput("idle", "Reference chain and its published key are ready. Click Verify locally.");
    } catch (error) {
      if (sampleGen === inputGeneration) {
        setOutput("fail", "Could not load the reference capture: " + (error && error.message ? error.message : "unknown error"));
      }
    } finally {
      sampleButton.disabled = false;
      // Inputs changed while the sample loaded: drop its loading message too,
      // unless a check that started since then owns the console.
      if (sampleGen !== inputGeneration && activeRuns === 0 && consoleBox.dataset.consoleState === "running") {
        setOutput("idle", STALE_INPUT);
      }
    }
  }

  chainFile.addEventListener("change", function () { invalidateResult(); setSelectedFile(chainFile.files && chainFile.files[0]); });
  keyFile.addEventListener("change", async function () {
    var file = keyFile.files && keyFile.files[0];
    if (!file) return;
    if (file.size > MAX_KEY_BYTES) {
      invalidateResult();
      setOutput("fail", "KEY REJECTED\nThe public-key file exceeds the 32 KB local limit.");
      return;
    }
    // Hold verification until the new key is in place, so a click during the
    // read can't verify against the previous key.
    pendingKeyReads++;
    syncRunButton();
    invalidateResult();
    var text;
    try {
      text = (await file.text()).trim();
    } finally {
      pendingKeyReads--;
      syncRunButton();
    }
    // Apply only if this is still the current selection; a slower earlier
    // read must not overwrite a newer file's key.
    if ((keyFile.files && keyFile.files[0]) !== file) return;
    keyText.value = text;
    updateTrustState();
    invalidateResult();
  });
  keyText.addEventListener("input", function () { updateTrustState(); invalidateResult(); });
  // Pasting or editing chain text supersedes an earlier file pick, so the
  // verify button always runs the input the user can currently see.
  chainText.addEventListener("input", function () {
    invalidateResult();
    if (selectedFile && chainText.value.trim()) {
      selectedFile = null;
      chainFile.value = "";
      setFileStatus("File selection cleared. The pasted chain below will be verified.", "");
    }
  });
  sampleButton.addEventListener("click", loadSample);
  runButton.addEventListener("click", runVerification);

  ["dragenter", "dragover"].forEach(function (eventName) {
    dropzone.addEventListener(eventName, function (event) { event.preventDefault(); dropzone.classList.add("is-dragging"); });
  });
  ["dragleave", "drop"].forEach(function (eventName) {
    dropzone.addEventListener(eventName, function (event) { event.preventDefault(); dropzone.classList.remove("is-dragging"); });
  });
  dropzone.addEventListener("drop", function (event) {
    invalidateResult();
    setSelectedFile(event.dataTransfer.files && event.dataTransfer.files[0]);
  });
  dropzone.addEventListener("click", function (event) { if (event.target !== chainFile) chainFile.click(); });
  dropzone.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); chainFile.click(); }
  });

  updateTrustState();
})();
