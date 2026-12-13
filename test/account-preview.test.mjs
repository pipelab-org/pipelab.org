import assert from "node:assert/strict";
import test from "node:test";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import net from "node:net";
import { fileURLToPath } from "node:url";

// A filesystem path, not URL.pathname, so a checkout path with spaces still works.
const script = fileURLToPath(new URL("../scripts/account-preview.mjs", import.meta.url));

function run(args, { timeout = 3000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => { child.kill("SIGTERM"); }, timeout);
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

test("preview options without a value or an invalid port exit 2", async () => {
  const missing = await run(["--port"]);
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /--port needs a value/);

  const bad = await run(["--port", "70000"]);
  assert.equal(bad.code, 2);
  assert.match(bad.stderr, /TCP port/);
});

test("preview answers 400 for a bad percent-escape and keeps an explicit content type", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "account-preview-"));
  const port = await freePort();
  try {
    mkdirSync(root, { recursive: true });
    writeFileSync(path.join(root, "page.js"), "var kept = true;\n");
    writeFileSync(path.join(root, "_headers"), "/page.js\n  Content-Type: text/plain\n  X-Preview-Test: kept\n");
    const child = spawn(process.execPath, [script, "--host", "127.0.0.1", "--port", String(port), "--public", root], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    // Listen for exit now: the child can exit during the readiness loop, and a
    // listener added later would wait forever.
    const closed = new Promise((resolve) => child.on("close", resolve));
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    try {
      let up = false;
      for (let i = 0; i < 50; i++) {
        try {
          const probe = await fetch(`http://127.0.0.1:${port}/page.js`);
          if (probe.status === 200) { up = true; break; }
        } catch { /* not listening yet */ }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      assert.equal(up, true, stderr);
      const page = await fetch(`http://127.0.0.1:${port}/page.js`);
      assert.equal(page.status, 200);
      assert.equal(page.headers.get("content-type"), "text/plain");
      assert.equal(page.headers.get("x-preview-test"), "kept");
      const bad = await fetch(`http://127.0.0.1:${port}/%`);
      assert.equal(bad.status, 400);
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
      await closed;
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
