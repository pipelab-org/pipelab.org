// Sandbox preview for the account page: the built site plus the real Worker.
//
// `hugo server` serves files only and `wrangler dev` cannot be pointed at the
// Polar sandbox through an egress proxy, so this serves public/ with the
// headers from static/_headers and sends /api/* to src/worker.js in-process.
//
// It always runs the Worker in ACCOUNT_MODE=preview, which refuses the
// production Polar API and the production hosts and keeps mail in a local
// outbox (/api/account/preview-outbox). It is a DEVELOPMENT tool: nothing here
// ships in the build.
//
//   hugo --gc   # with HUGOxPARAMSx* overrides for the preview, see below
//   node scripts/account-preview.mjs --env-file <file> [--host 127.0.0.1] [--port 8791]
//
// The env file holds KEY=VALUE lines and lives outside the repository:
//   POLAR_API_BASE=https://sandbox-api.polar.sh
//   POLAR_ACCESS_TOKEN=<sandbox organization token>
//   ACCOUNT_SESSION_SECRET=<32+ random characters>
//   ACCOUNT_PORTAL_URL=https://sandbox.polar.sh/<sandbox-org>/portal
// Build with HUGOxPARAMSxPOLAR_CUSTOMER_PORTAL set to the same portal and,
// optionally, HUGOxPARAMSxTURNSTILE_SITE_KEY=1x00000000000000000000AA
// (Cloudflare's public always-pass test key) to show the widget. The "x"
// delimiter keeps Hugo from splitting the underscored parameter names.
//
// Outbound requests use Node's fetch; run with NODE_USE_ENV_PROXY=1 to send
// them through the proxy in HTTPS_PROXY.

import http from "node:http";
import { readFileSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import worker from "../src/worker.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// An absent option takes its default; an option given without a value is a
// usage error rather than a silent fallback to a different preview.
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const value = process.argv[i + 1];
  if (!value || value.startsWith("--")) {
    console.error(`account-preview: --${name} needs a value`);
    process.exit(2);
  }
  return value;
};

const HOST = arg("host", "127.0.0.1");
const PORT = Number(arg("port", "8791"));
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error("account-preview: --port must be a TCP port number");
  process.exit(2);
}
const PUBLIC = path.resolve(arg("public", path.join(repoRoot, "public")));
const ENV_FILE = arg("env-file", "");

function readEnvFile(file) {
  const env = {};
  if (!file) return env;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index < 1) continue;
    env[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim();
  }
  return env;
}

// Preview mode is not optional here.
const env = { ...readEnvFile(ENV_FILE), ACCOUNT_MODE: "preview" };

// Minimal reader for Cloudflare's _headers format: a path line, then indented
// "Name: value" lines, where "! Name" removes a header set by an earlier rule.
// Paths are exact or end in "*".
function parseHeaders(file) {
  const rules = [];
  let current = null;
  for (const raw of readFileSync(file, "utf8").split("\n")) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    if (!/^\s/.test(raw)) {
      current = { pattern: raw.trim(), ops: [] };
      rules.push(current);
      continue;
    }
    if (!current) continue;
    const line = raw.trim();
    if (line.startsWith("!")) {
      current.ops.push({ remove: line.slice(1).trim().toLowerCase() });
    } else {
      const index = line.indexOf(":");
      if (index > 0) current.ops.push({ name: line.slice(0, index).trim(), value: line.slice(index + 1).trim() });
    }
  }
  return rules;
}

const headerRules = parseHeaders(path.join(PUBLIC, "_headers"));

function headersFor(pathname) {
  // Lower-cased name -> [display name, value].
  const result = new Map();
  for (const rule of headerRules) {
    const matches = rule.pattern.endsWith("*")
      ? pathname.startsWith(rule.pattern.slice(0, -1))
      : pathname === rule.pattern;
    if (!matches) continue;
    for (const op of rule.ops) {
      if (op.remove) {
        result.delete(op.remove);
        continue;
      }
      const key = op.name.toLowerCase();
      const existing = result.get(key);
      // Cloudflare joins a header set by two matching rules.
      result.set(key, [op.name, existing ? `${existing[1]}, ${op.value}` : op.value]);
    }
  }
  return Object.fromEntries(result.values());
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".xml": "application/xml",
  ".webmanifest": "application/manifest+json",
};

function serveStatic(req, res, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }
  let file = path.join(PUBLIC, pathname);
  // Compare with a trailing separator so a sibling such as public-old/ is refused.
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(400);
    res.end();
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!pathname.endsWith("/")) {
      res.writeHead(308, { Location: `${pathname}/${url.search}` });
      res.end();
      return;
    }
    file = path.join(file, "index.html");
  }
  let status = 200;
  if (!existsSync(file) || !statSync(file).isFile()) {
    status = 404;
    file = path.join(PUBLIC, "404.html");
  }
  // The extension gives the default type; an explicit _headers rule wins.
  const ruled = headersFor(pathname);
  const explicitType = Object.keys(ruled).some((key) => key.toLowerCase() === "content-type");
  const headers = explicitType
    ? ruled
    : { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", ...ruled };
  res.writeHead(status, headers);
  res.end(readFileSync(file));
}

async function serveWorker(req, res, url) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
    else if (value !== undefined) headers.set(key, value);
  }
  headers.set("cf-connecting-ip", req.socket.remoteAddress || "");
  const request = new Request(url, {
    method: req.method,
    headers,
    body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
  });
  const pending = [];
  const response = await worker.fetch(request, env, { waitUntil: (p) => pending.push(p) });
  const out = {};
  response.headers.forEach((value, key) => {
    if (key === "set-cookie") return;
    out[key] = value;
  });
  const cookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  if (cookies.length) out["set-cookie"] = cookies;
  res.writeHead(response.status, out);
  res.end(Buffer.from(await response.arrayBuffer()));
  await Promise.allSettled(pending);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);
  const started = Date.now();
  const done = () => {
    // Paths only: never query strings, cookies or bodies.
    if (url.pathname.startsWith("/api/")) console.log(`${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - started}ms`);
  };
  res.on("finish", done);
  if (url.pathname.startsWith("/api/")) {
    serveWorker(req, res, url).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  } else {
    serveStatic(req, res, url);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`account preview on http://${HOST}:${PORT}/account/ (Polar ${env.POLAR_API_BASE || "unset"})`);
});
