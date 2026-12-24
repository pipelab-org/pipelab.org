#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";

const repoRoot = process.cwd();
const replayRoot = path.join(repoRoot, "static", "playground-replay");
const verifierBin = path.join(repoRoot, ".pipelock-verifier");

function readPin() {
  const pinPath = path.join(repoRoot, "scripts", "pipelock-verifier-pin.env");
  const entries = readFileSync(pinPath, "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const separator = line.indexOf("=");
      if (separator <= 0) throw new Error(`invalid verifier pin line: ${line}`);
      return [line.slice(0, separator), line.slice(separator + 1)];
    });
  return Object.fromEntries(entries);
}

function requirePinnedVerifier(version) {
  const result = spawnSync(verifierBin, ["--version"], { encoding: "utf8", timeout: 10_000 });
  if (result.error) throw new Error(`cannot run pinned verifier ${verifierBin}: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`verifier version probe exited ${result.status}: ${(result.stderr || result.stdout).trim()}`);
  }
  const expectedPrefix = `pipelock-verifier ${version} `;
  if (!result.stdout.startsWith(expectedPrefix)) {
    throw new Error(`verifier version mismatch: expected ${version}, got ${result.stdout.trim()}`);
  }
}

function scenarioDirectory(id) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`invalid gallery scenario id: ${id}`);
  const candidate = path.join(replayRoot, id);
  if (!existsSync(candidate) || !lstatSync(candidate).isDirectory()) {
    throw new Error(`gallery scenario directory is missing: ${id}`);
  }
  const resolvedRoot = realpathSync(replayRoot);
  const resolvedCandidate = realpathSync(candidate);
  if (!resolvedCandidate.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error(`gallery scenario resolves outside replay root: ${id}`);
  }
  return resolvedCandidate;
}

// The published download: a visitor runs this command with this key.
function verifyPacket(id, directory, signerKey) {
  // From the folder above, as the pages say. v3.9.0 refuses "." itself.
  const result = spawnSync(verifierBin, ["audit-packet", `./${path.basename(directory)}`, "--key", signerKey], {
    cwd: path.dirname(directory), encoding: "utf8", timeout: 30_000, maxBuffer: 1024 * 1024,
  });
  if (result.error) throw new Error(`${id}: verifier failed to start: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${id}: audit packet refused (exit ${result.status}): ${(result.stderr || result.stdout).trim()}`);
  }
}

// Episode pages repeat the signer key in their verify command.
function verifyEpisodes(scenarioIds, signerKey) {
  const root = path.join(repoRoot, "content", "make-it-leak");
  if (!existsSync(root)) return;
  for (const file of readdirSync(root).filter((name) => /^\d+\.md$/.test(name))) {
    const page = readFileSync(path.join(root, file), "utf8");
    const packet = page.match(/^packet: "([^"]+)"$/m)?.[1];
    if (!scenarioIds.includes(packet)) throw new Error(`make-it-leak/${file}: packet ${packet} is not in the gallery`);
    if (!page.includes("audit-packet ./packet --key ")) throw new Error(`make-it-leak/${file}: verify command is not the one this audit runs`);
    const keys = page.match(/\b[0-9a-f]{64}\b/g) || [];
    if (keys.length < 2 || keys.some((key) => key !== signerKey)) {
      throw new Error(`make-it-leak/${file}: signer key differs from the gallery`);
    }
  }
}

function verifyScenario(id, trust, signerKey) {
  const directory = scenarioDirectory(id);
  verifyPacket(id, directory, signerKey);
  const assurancePath = path.join(directory, "assurance.json");
  const appraisalPath = path.join(directory, "appraisal.json");
  if (!existsSync(assurancePath) || !lstatSync(assurancePath).isFile()) {
    throw new Error(`${id}: assurance.json is missing or not a regular file`);
  }
  if (!existsSync(appraisalPath) || !lstatSync(appraisalPath).isFile()) {
    throw new Error(`${id}: appraisal.json is missing or not a regular file`);
  }

  const result = spawnSync(
    verifierBin,
    ["aarp", "assurance.json", "--trust", "../appraiser-trust.json", "--json"],
    { cwd: directory, encoding: "utf8", timeout: 30_000, maxBuffer: 1024 * 1024 },
  );
  if (result.error) throw new Error(`${id}: verifier failed to start: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${id}: verifier exited ${result.status}: ${(result.stderr || result.stdout).trim()}`);
  }

  let actual;
  try {
    actual = JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(`${id}: verifier did not emit one JSON appraisal: ${error.message}`);
  }

  const verifiedClaims = new Set(actual.verified_claims || []);
  const identityClaims = new Set(actual.axes?.identity || []);
  const integrityClaims = new Set(actual.axes?.integrity || []);
  const verifiedAxes = new Set(actual.assurance?.axes_with_verified_claims || []);
  const signatureVerified = (actual.signatures || []).some(
    (signature) =>
      signature.status === "verified" &&
      signature.alg === "ed25519" &&
      signature.signer_role === "mediator" &&
      typeof trust.trusted_keys?.[signature.key_id] === "string" &&
      trust.trust_entries?.[signature.key_id]?.role === "mediator",
  );
  if (
    actual.profile !== "aarp/v0.1" ||
    actual.assertion_signed !== true ||
    !signatureVerified ||
    !verifiedClaims.has("mediator_key_pinned") ||
    !verifiedClaims.has("receipt_signature_valid") ||
    !identityClaims.has("mediator_key_pinned") ||
    !integrityClaims.has("receipt_signature_valid") ||
    !verifiedAxes.has("identity") ||
    !verifiedAxes.has("integrity")
  ) {
    throw new Error(`${id}: verifier exited successfully without validating the required signatures and trust binding`);
  }

  const expected = JSON.parse(readFileSync(appraisalPath, "utf8"));
  if (!isDeepStrictEqual(actual, expected)) {
    throw new Error(`${id}: verifier appraisal differs from committed appraisal.json`);
  }
}

// The playground's replay download and the run inside each verify kit. A
// release can start refusing a recording whose bytes never changed.
const replayDownloads = [
  ["replay-bundle.tar.gz", "pipelock-session"],
  ["kits/pipelock-verify-linux.zip", "pipelock-live-verify-linux/app/run"],
  ["kits/pipelock-verify-macos.zip", "pipelock-live-verify-macos/app/run"],
  ["kits/pipelock-verify-windows.zip", "pipelock-live-verify-windows/app/run"],
];

// Archive member names are not output paths. extractall rewrites ".." and
// absolute names into the destination instead of refusing them.
const unpackReplay = `import os, stat, sys, tarfile, zipfile
archive, dest = sys.argv[1:]
limit = 80 << 20
total = 0
seen = set()

def refuse(why):
    raise ValueError(why)

def parts_of(name):
    if (not name or name.startswith(("/", "\\\\")) or "\\\\" in name or ":" in name
            or any(ord(c) < 32 for c in name)):
        refuse("unsafe archive entry")
    parts = [part for part in name.split("/") if part != ""]
    if any(part in (".", "..") for part in parts):
        refuse("unsafe archive entry")
    return parts

def place(parts, data):
    global total
    total += len(data)
    if len(data) > limit or total > limit:
        refuse("archive exceeds extracted size limit")
    root = os.path.realpath(dest)
    target = root
    for part in parts:
        target = os.path.join(target, part)
    if os.path.commonpath((root, target)) != root:
        refuse("unsafe archive entry")
    os.makedirs(os.path.dirname(target), exist_ok=True)
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as out:
        out.write(data)

def claim(name):
    if name in seen:
        refuse("duplicate archive entry")
    seen.add(name)

if archive.endswith(".zip"):
    with zipfile.ZipFile(archive) as source:
        for info in source.infolist():
            name = info.filename.rstrip("/")
            mode = info.external_attr >> 16
            kind = stat.S_IFMT(mode)
            if not name or info.flag_bits & 0x1 or kind not in (0, stat.S_IFREG, stat.S_IFDIR):
                refuse("unsafe archive entry")
            parts = parts_of(name)
            claim(name)
            if info.is_dir() or kind == stat.S_IFDIR:
                continue
            place(parts, source.read(info))
else:
    with tarfile.open(archive) as source:
        for info in source:
            name = info.name.rstrip("/")
            parts = parts_of(name)
            claim(name)
            if info.isdir():
                continue
            if not info.isreg() or info.issym() or info.islnk():
                refuse("unsafe archive entry")
            place(parts, source.extractfile(info).read())
`;

function verifyReplayDownloads() {
  const page = readFileSync(path.join(repoRoot, "themes", "pipelab", "layouts", "playground", "list.html"), "utf8");
  const key = page.match(/--orchestrator-key ([0-9a-f]{64})\b/)?.[1];
  if (!key) throw new Error("playground page prints no replay signing key");
  if (!page.includes("verify-run app/run --archive")) {
    throw new Error("playground page command does not select archive verification");
  }
  const viewer = readFileSync(path.join(repoRoot, "static", "playground", "demo", "viewer.js"), "utf8");
  if (!viewer.includes("tar xzf replay-bundle.tar.gz && ./pipelock-verifier verify-run pipelock-session --archive")
    || !viewer.includes("https://github.com/pipelab-org/pipelock/releases/tag/v3.9.0")) {
    throw new Error("playground replay command does not select the v3.9.0 archive verification");
  }
  const instructions = new Map([
    ["replay-bundle.tar.gz", "pipelock-session/VERIFY.txt"],
    ["kits/pipelock-verify-linux.zip", "pipelock-live-verify-linux/verify.sh"],
    ["kits/pipelock-verify-macos.zip", "pipelock-live-verify-macos/Verify.command"],
    ["kits/pipelock-verify-windows.zip", "pipelock-live-verify-windows/Verify.bat"],
  ]);
  for (const [name, run] of replayDownloads) {
    const directory = mkdtempSync(path.join(tmpdir(), "playground-replay-"));
    try {
      const unpacked = spawnSync("python3", ["-I", "-c", unpackReplay,
        path.join(repoRoot, "static", "playground", "demo", name), directory], { encoding: "utf8", timeout: 30_000 });
      if (unpacked.error || unpacked.status !== 0) {
        throw new Error(`${name}: cannot unpack: ${unpacked.error?.message || unpacked.stderr.trim().split("\n").pop()}`);
      }
      const command = readFileSync(path.join(directory, instructions.get(name)), "utf8");
      if (!command.includes("--archive") || !command.includes(key)) {
        throw new Error(`${name}: visitor command does not select archive verification with the published key`);
      }
      if (name.endsWith(".tar.gz") && (command.includes("pipelock-session.tar.gz") || !command.includes("replay-bundle.tar.gz"))) {
        throw new Error(`${name}: visitor extract command does not name replay-bundle.tar.gz`);
      }
      const result = spawnSync(verifierBin, ["verify-run", path.join(directory, run), "--orchestrator-key", key, "--archive"], {
        encoding: "utf8", timeout: 30_000, maxBuffer: 1024 * 1024,
      });
      if (result.error) throw new Error(`${name}: verifier failed to start: ${result.error.message}`);
      const verdict = `${result.stdout || ""}`;
      if (result.status !== 0 || !verdict.includes("result: VALID") || !verdict.includes("archive mode: root-authorized permanent replay")) {
        throw new Error(`${name}: replay refused (exit ${result.status}): ${(result.stderr || result.stdout).trim()}`);
      }
      // Strict mode still returns VALID until the delegation expires, so exit 0
      // alone does not prove archive authorization was required.
      const authorization = path.join(directory, run, "replay-archive-authorization.json");
      if (!existsSync(authorization)) throw new Error(`${name}: archive authorization is missing`);
      rmSync(authorization);
      const denied = spawnSync(verifierBin, ["verify-run", path.join(directory, run), "--orchestrator-key", key, "--archive"], {
        encoding: "utf8", timeout: 30_000, maxBuffer: 1024 * 1024,
      });
      if (denied.error) throw new Error(`${name}: verifier failed to start: ${denied.error.message}`);
      if (denied.status === 0) {
        throw new Error(`${name}: archive mode accepted a run with no authorization`);
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }
}

function main() {
  const pin = readPin();
  const version = pin.PIPELAB_VERIFIER_VERSION;
  if (!version) throw new Error("verifier pin does not define PIPELAB_VERIFIER_VERSION");
  requirePinnedVerifier(version);

  const trustPath = path.join(replayRoot, "appraiser-trust.json");
  if (!existsSync(trustPath) || !lstatSync(trustPath).isFile()) {
    throw new Error("playground appraiser trust file is missing or not a regular file");
  }
  const trust = JSON.parse(readFileSync(trustPath, "utf8"));
  if (!trust.trusted_keys || !trust.trust_entries) {
    throw new Error("playground appraiser trust file does not define trusted keys and trust entries");
  }
  const gallery = JSON.parse(readFileSync(path.join(replayRoot, "gallery.json"), "utf8"));
  const scenarios = gallery.scenarios || [];
  if (scenarios.length === 0) throw new Error("playground gallery contains no scenarios");
  const scenarioIds = scenarios.map((scenario) => scenario.id);
  if (new Set(scenarioIds).size !== scenarioIds.length) {
    throw new Error("playground gallery contains a duplicate scenario id");
  }
  const artifactIds = readdirSync(replayRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .filter((entry) => {
      const directory = path.join(replayRoot, entry.name);
      return existsSync(path.join(directory, "assurance.json")) || existsSync(path.join(directory, "appraisal.json"));
    })
    .map((entry) => entry.name);
  const listed = new Set(scenarioIds);
  const stored = new Set(artifactIds);
  const omitted = artifactIds.filter((id) => !listed.has(id));
  const missing = scenarioIds.filter((id) => !stored.has(id));
  if (omitted.length > 0 || missing.length > 0) {
    throw new Error(
      `playground gallery and signed artifact directories differ: omitted=${omitted.join(",") || "none"} missing=${missing.join(",") || "none"}`,
    );
  }
  if (!/^[0-9a-f]{64}$/.test(gallery.signer_key || "")) throw new Error("playground gallery has no signer key");
  for (const scenario of scenarios) verifyScenario(scenario.id, trust, gallery.signer_key);
  verifyEpisodes(scenarioIds, gallery.signer_key);
  verifyReplayDownloads();
  console.log(`playground assurances: ${scenarios.length} audit packets and signed appraisals verified, with ${replayDownloads.length} replay downloads, with pipelock-verifier ${version}`);
}

try {
  main();
} catch (error) {
  console.error(`playground assurances: ${error.message}`);
  process.exit(1);
}
