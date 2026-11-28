import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import worker from "../src/worker.js";

function readWranglerConfig() {
  const source = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  return JSON.parse(source.split("\n").filter((line) => !/^\s*\/\//.test(line)).join("\n"));
}

test("wrangler.jsonc serves static 404.html while routing /api/* to the API-only Worker first", () => {
  const config = readWranglerConfig();
  assert.equal(config.assets?.directory, "./public");
  assert.equal(config.assets?.not_found_handling, "404-page");
  assert.deepEqual(config.assets?.run_worker_first, ["/api/*"]);
  assert.equal(config.assets?.binding, undefined);
});

test("unmatched /api/* routes return JSON 404", async () => {
  const res = await worker.fetch(
    new Request("https://pipelab.org/api/unknown-endpoint", { method: "GET" }),
    {}
  );

  assert.equal(res.status, 404);
  assert.match(res.headers.get("content-type") || "", /application\/json/i);
  assert.deepEqual(await res.json(), { error: "Not Found" });
});

test("staging origin keeps closed private noindex 404 even on /api/* paths", async () => {
  for (const path of ["/unknown", "/api/unknown", "/hub/"]) {
    const res = await worker.fetch(
      new Request(`https://hub-staging.pipelab.org${path}`, { method: "GET" }),
      {}
    );
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.equal(await res.text(), "Not Found");
  }
});
