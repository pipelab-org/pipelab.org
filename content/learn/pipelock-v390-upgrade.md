---
title: "Pipelock v3.9 Upgrade Guide"
linkTitle: "Pipelock v3.9 Upgrade"
description: "Upgrade to Pipelock v3.9: review removed wording patterns, outbound wording and taint defaults, SNI pairs, symlink manifests, Helm memory, and receipt v3."
date: 2026-12-21
learn_cat: operator
level: intermediate
---

Install the new binary before you load a config that uses new fields. Then work through the sections below. The [v3.9 release post](/blog/pipelock-v390-release/) covers what's new, and the [source upgrade guide](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/guides/upgrading-to-3.9.md) is the full compatibility contract. Coming from an earlier line? Read the [v3.8 upgrade guide](/learn/pipelock-v380-upgrade/) first.

## Removed built-in wording patterns

`Instruction Downgrade`, `Memory Persistence Directive` and `Memory Persistence Clause` are no longer built-in response patterns. They're gone from the defaults, the presets and the quickstart example. YAML files that list them by name keep them until you edit the file.

The canonical policy hash changes for any policy whose effective patterns change. Removing them during a live reload logs a warning and is accepted on `balanced`. Under `strict`, or a config that requires receipts, the reload is rejected and the previous policy stays in effect until you restart with the reviewed config.

To keep a removed check, copy its full `name` and `regex` entry from the [3.8 balanced preset](https://github.com/pipelab-org/pipelock/blob/v3.8.0/configs/balanced.yaml) into `response_scanning.patterns`, then run `pipelock check --config path/to/config.yaml` before restarting.

## Outbound wording and taint

Prompt-injection wording found in a request body or WebSocket client frame now follows `request_body_scanning.action` on every destination. Built-in defaults, configs that omit the action, and the `balanced`, `generic-agent` and `audit` presets resolve to `warn`, so that wording is logged and forwarded. Presets that ship `block` don't change. To keep refusing it, keep `enforce: true` and set `request_body_scanning.action: block`. For A2A traffic, enable `a2a_scanning` with `action: block`.

A wording match alone no longer makes a session hostile, adds adaptive score or tightens later calls. Tool integrity findings can still make a session hostile, and so can DLP findings, except where `balanced` records them as warnings. If you relied on the old follow-up block, set the effective response scan action to `block` where matched responses should be refused.

`prompt_injection_detection.enabled` and `action` now also govern MCP parameter-name rules, rule-bundle tool-name rules and Browser Shield's hidden-trap word pass. `Dangerous Capability` is no longer a first-seen tool finding, so a shell tool's description no longer refuses `tools/list`. Use `mcp_tool_policy` to decide whether that tool can be called.

## Session taint defaults

`pipelock run` without a config, and hand-written configs that leave taint on and profiling off, now keep session taint the way the presets already did. After a client receives a response from a domain outside the taint allowlist, `balanced` and `strict` can refuse later write requests to non-allowlisted domains unless an approver or an exact task grant allows them. Run `pipelock doctor` to see, per surface, whether an approval ask can reach a person.

Under `balanced`, a request held only because it carries a body is no longer held after untrusted exposure. `PUT`, `PATCH`, `DELETE`, bodyless `POST`, protected and elevated paths, `taint.mcp_http_endpoints` and automatic redirects keep the hold, and `strict` keeps every hold. Under `balanced`, DLP, URL and entropy findings in content the agent reads are recorded as warnings and don't make the session hostile on their own. Explicit request and tool policy rules, outbound DLP, destination limits and the kill switch still apply.

Taint `protected_paths` and `elevated_paths` globs that start with `*/` now match at any depth, so defaults like `*/.github/workflows/*` cover nested and absolute paths.

## Forward proxy SNI pair

A config with `forward_proxy.sni_require_tls: true` and `forward_proxy.sni_verification: false` is now refused at load and reload, even with the forward proxy off. Turn on `sni_verification` or remove `sni_require_tls` before you upgrade.

## Workspace integrity manifests

`pipelock integrity` now records symbolic links. With a manifest made before the upgrade, `pipelock integrity check` reports existing links as added until you accept them with `pipelock integrity update` (add `--sign` for signed manifests). A manifest that records links is written as version 2, and older releases refuse to load it. Link-free manifests stay at version 1.

Keep a trusted copy of the manifest and its signature first, and run one writer at a time. An older `update` that loaded the manifest before migration can overwrite it and drop the link records.

## Helm chart resources

The chart's default proxy memory is now a 160Mi request and a 256Mi limit, up from 32Mi and 128Mi. Concurrent large responses can still hit the limit and interrupt receipt recording. Namespaces with tight quotas need room for the larger request. Explicit `resources` values don't change.

## Receipt v3 is opt-in

New evidence directories keep the legacy format unless you set `flight_recorder.receipt_format: v3`. An existing v3 directory keeps using v3. Verify v3 evidence with `pipelock verify-receipt`, `pipelock-verifier chain` or the browser verifier.

Several readers refuse v3 rather than misread it, including Conductor audit ingest, the fleet audit sink, fleet reports, dashboard evidence views, coverage certificates, `pipelock evidence`, `pipelock report` and `pipelock logs`. Keep the legacy format anywhere you depend on them. The full list is in [`docs/security/receipt-readers.json`](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/security/receipt-readers.json).

## Other notes

- If your config copied the old Together AI Key regex, take the new one from `configs/`.
- If you use `pipelock contain`, re-run `pipelock contain install` on existing hosts.

For earlier versions, see the [Pipelock release notes](/learn/pipelock-release-notes/), which list every release post with its upgrade guide.
