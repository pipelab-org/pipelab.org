// Format dispatch for the browser receipt verifier. Legacy chains use
// pipelockVerifyChain. v3 streams use the in-memory receipt filesystem and
// pipelockVerifyReceiptV3. A build without that entrypoint fails closed.
(function (root) {
  "use strict";

  var V3_PREFIX = "{\"payloadType\":\"application/vnd.pipelock.receipt.";
  var UNSUPPORTED_V3 = "This verifier build doesn't read v3 receipts.";

  function fileBase(fileName) {
    return String(fileName || "").split(/[\\/]/).pop();
  }

  // The publisher's profile suffix is case-sensitive
  // (`\.receipt-v([0-9]+)\.jsonl$`). A different case is not that name.
  function exactReceiptProfile(name) {
    return /\.receipt-v[0-9]+\.jsonl$/.test(name);
  }

  function caseVariantReceiptProfile(name) {
    return /\.receipt-v[0-9]+\.jsonl$/i.test(name) && !exactReceiptProfile(name);
  }

  function claimsReceiptV3(text, fileName) {
    var name = fileBase(fileName);
    if (exactReceiptProfile(name)) return true;
    return String(text || "").replace(/^\s+/, "").indexOf(V3_PREFIX) === 0;
  }

  function streamName(fileName) {
    var base = fileBase(fileName);
    // Keep an exact profile name so FILE_LAYOUT and UNKNOWN_PROFILE run.
    // Keep a case-variant too: rewriting it to a neutral name plus an explicit
    // format skips those checks and can show a pinned stream as valid.
    if (exactReceiptProfile(base) || caseVariantReceiptProfile(base)) return base;
    return "pasted.jsonl";
  }

  function normalizeKey(raw) {
    var key = String(raw || "").replace(/\s+/g, "").toLowerCase();
    return /^[0-9a-f]{64}$/.test(key) ? key : "";
  }

  function failed(message) {
    return {
      state: "fail",
      lines: ["VERIFICATION FAILED", "ERROR: " + message, "", "Nothing was marked valid."]
    };
  }

  function unsupportedV3() {
    return {
      state: "fail",
      lines: ["VERIFICATION FAILED", UNSUPPORTED_V3, "", "Nothing was marked valid."]
    };
  }

  function standaloneDemoRejection() {
    return {
      state: "fail",
      lines: [
        "VERIFICATION FAILED",
        "Standalone demo receipts do not open in this browser verifier.",
        "pipelock demo writes pretty-printed .json files. Check one with: pipelock verify-receipt --key <key> <file>",
        "This page reads a JSONL receipt chain or a v3 .receipt-v3.jsonl stream.",
        "",
        "Nothing was marked valid."
      ]
    };
  }

  function isStandaloneReceipt(text) {
    var raw = String(text || "").trim();
    if (!raw || raw.charAt(0) !== "{") return false;
    if (claimsReceiptV3(raw, "")) return false;
    var value;
    try {
      value = JSON.parse(raw);
    } catch (_) {
      return false;
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    return typeof value.signature === "string" && typeof value.signer_key === "string" && !!value.action_record && !value.payloadType;
  }

  function presentV3(parsed) {
    if (!parsed || typeof parsed !== "object") return failed("verifier returned an unreadable result");
    if (parsed.error && !parsed.verdict) return failed(String(parsed.error));
    var verdict = String(parsed.verdict || "UNKNOWN");
    var integrity = String(parsed.integrity || "unknown");
    var completeness = String(parsed.completeness || "unknown");
    var mode = parsed.trust && parsed.trust.mode ? String(parsed.trust.mode) : "";
    var trustState = String(parsed.trust_state || "");
    var pinned = trustState === "pinned" && mode === "pinned_keys";
    // A missing counts object is not evidence that the count is complete.
    var counts = parsed.counts;
    var countsComplete = !!(counts && counts.complete === true);
    var unknownEffects = counts && typeof counts.effects_unknown === "number" ? counts.effects_unknown : null;
    var noUnknown = unknownEffects === 0;
    var green = parsed.exit_code === 0 && verdict === "VALID" && integrity === "ok" && completeness === "complete" && pinned && countsComplete && noUnknown;
    var headline = verdict === "VALID" && !green ? "NOT ACCEPTED" : verdict;
    var lines = [
      "VERDICT: " + headline,
      pinned ? "TRUST: pinned key" : "TRUST: unpinned"
    ];
    if (headline !== verdict) lines.push("VERIFIER VERDICT: " + verdict);
    if (mode) lines.push("TRUST MODE: " + mode);
    lines.push("INTEGRITY: " + integrity);
    lines.push("COMPLETENESS: " + completeness);
    if (unknownEffects !== null) lines.push("EFFECTS UNKNOWN: " + unknownEffects);
    if (parsed.counts && parsed.counts.complete === false) lines.push("COUNTS COMPLETE: false");
    if (Array.isArray(parsed.findings)) {
      parsed.findings.forEach(function (finding) {
        finding = finding || {};
        lines.push("FINDING: " + String(finding.code || "unknown") + (finding.class ? " class=" + finding.class : ""));
      });
    }
    if (Array.isArray(parsed.limits)) {
      parsed.limits.forEach(function (limit) { lines.push("LIMIT: " + limit); });
    }
    var unpinnedPass = !pinned && parsed.exit_code === 0 && verdict === "SELF-CONSISTENT ONLY" && integrity === "ok" && completeness === "complete" && countsComplete && noUnknown;
    var qualified = integrity !== "failed" && (
      completeness === "incomplete" || completeness === "end_unproven" || completeness === "unknown" ||
      verdict === "INCOMPLETE" || verdict === "UNSUPPORTED" || verdict.indexOf("UNPROVEN") !== -1 ||
      !countsComplete || !noUnknown
    );
    var state = "fail";
    if (green) state = "valid";
    else if (unpinnedPass) state = "unpinned";
    else if (qualified) state = "incomplete";
    if (state !== "valid") {
      lines.push("");
      lines.push(state === "unpinned"
        ? "NOT A PINNED RESULT: the records may agree with their embedded key. That key was not pinned."
        : "NOT VALID: pinned, complete verification did not pass.");
    }
    return { state: state, lines: lines };
  }

  function extractFirstSignerKey(chain) {
    var lines = chain.split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      var entry;
      try {
        entry = JSON.parse(lines[i]);
      } catch (_) {
        continue;
      }
      var key = entry && entry.detail && entry.detail.signer_key;
      if (typeof key === "string" && /^[0-9a-f]{64}$/i.test(key.trim())) return key.trim();
    }
    return "";
  }

  function presentLegacy(result, pinned, tofuKey) {
    var passed = !!(result && result.valid);
    var state = passed ? (pinned ? "valid" : "unpinned") : "fail";
    var lines = [passed ? "CHAIN VALID" : "VERIFICATION FAILED"];
    lines.push(pinned ? "TRUST: pinned key" : "TRUST: unpinned, internal consistency only");
    if (!pinned && tofuKey) lines.push("TOFU KEY: " + tofuKey);
    var count = result && (result.receipts != null ? result.receipts : result.receiptCount);
    if (count != null) lines.push("RECEIPTS: " + count);
    var root = result && (result.root_hash || result.rootHash);
    if (root) lines.push("ROOT HASH: " + root);
    if (result && result.finalSeq != null) lines.push("FINAL SEQUENCE: " + result.finalSeq);
    if (result && Array.isArray(result.checks)) {
      result.checks.forEach(function (check) {
        lines.push("CHECK " + (check.pass ? "PASS" : "FAIL") + ": " + String(check.name || "unnamed"));
      });
    }
    if (!passed) lines.push("ERROR: " + ((result && result.error) || "chain did not verify"));
    if (state === "unpinned") {
      lines.push("");
      lines.push("NOT A PINNED RESULT: the records may agree with their embedded key. That key was not pinned.");
    }
    lines.push("");
    // The browser legacy path checks only the signed action receipts. The CLI
    // also checks the recorder hash chain and evidence receipts, so an edit to
    // an unsigned recorder entry fails there but not here.
    lines.push("SCOPE: This checks the signed action receipts in the file for signatures, integrity, and order. It doesn't check other recorder entries, such as decision summaries, checkpoints, or evidence receipts. Run pipelock verify-receipt to check the whole file.");
    lines.push("LIMITS: It can't prove records are complete, that all actions crossed Pipelock, or that an operator is honest.");
    return { state: state, lines: lines };
  }

  function verify(input, api) {
    var text = String(input && input.text || "");
    var fileName = input && input.fileName || "";
    var pinnedRaw = String(input && input.pinnedKey || "").trim();
    var pinned = pinnedRaw.length > 0;
    api = api || {};
    if (claimsReceiptV3(text, fileName)) {
      if (typeof api.pipelockVerifyReceiptV3 !== "function") return unsupportedV3();
      if (typeof api.pipelockMountReceiptGroup !== "function" || typeof api.pipelockUnmountReceiptGroup !== "function") {
        return failed("in-memory receipt filesystem is unavailable");
      }
      var key = "";
      if (pinned) {
        key = normalizeKey(pinnedRaw);
        if (!key) return failed("The pinned public key must be 64 hexadecimal characters.");
      }
      var mounted = streamName(fileName);
      var files = {};
      files[mounted] = new TextEncoder().encode(text);
      // Explicit format is only for a name the profile rule does not spell.
      // A case-variant suffix must not take that path: the verifier would
      // accept the bytes without FILE_LAYOUT or UNKNOWN_PROFILE.
      var options = {
        keys: key ? [key] : [],
        allow_unpinned: !key
      };
      if (!caseVariantReceiptProfile(mounted)) options.format = "v3";
      var raw;
      try {
        raw = api.pipelockVerifyReceiptV3(files, options, "result");
      } catch (error) {
        return failed(error && error.message ? error.message : "receipt v3 verification failed");
      }
      if (raw && typeof raw === "object") return presentV3(raw);
      if (typeof raw !== "string") return failed("verifier returned an unreadable result");
      try {
        return presentV3(JSON.parse(raw));
      } catch (_) {
        return failed("verifier returned unreadable JSON");
      }
    }
    if (isStandaloneReceipt(text)) return standaloneDemoRejection();
    if (typeof api.pipelockVerifyChain !== "function") return failed("verifier did not initialize");
    var tofuKey = "";
    if (!pinned) {
      tofuKey = extractFirstSignerKey(text);
      if (!tofuKey) return failed("cannot derive a TOFU key from a receipt's embedded signer key");
    }
    var trustedKey = pinned ? pinnedRaw : tofuKey;
    var result;
    try {
      result = api.pipelockVerifyChain(text, [trustedKey]);
    } catch (error) {
      return failed(error && error.message ? error.message : "chain verification failed");
    }
    return presentLegacy(result, pinned, tofuKey);
  }

  root.pipelabVerifyDispatch = {
    claimsReceiptV3: claimsReceiptV3,
    isStandaloneReceipt: isStandaloneReceipt,
    presentV3: presentV3,
    unsupportedMessage: UNSUPPORTED_V3,
    verify: verify
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
