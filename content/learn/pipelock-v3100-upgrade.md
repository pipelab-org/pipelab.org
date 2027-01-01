---
title: "Upgrade Pipelock from 3.9 to 3.10"
linkTitle: "Pipelock 3.10 upgrade guide"
description: "Back up your Pipelock config and evidence, check the new defaults for web and MCP traffic, and plan a clean rollback to 3.9 before restarting."
date: 2026-12-31
learn_cat: operator
level: intermediate
---

You can keep the request limit you already use and choose which tool rules take effect when you upgrade. Save the working 3.9 program and config together so you can go back to them.

Upgrading from an older version? Start with the [3.9 upgrade guide](/learn/pipelock-v390-upgrade/). See [how to look up a request in 3.10](/blog/pipelock-v3100-release/) and the [tagged changelog](https://github.com/pipelab-org/pipelock/blob/v3.10.0/CHANGELOG.md).

## Before you replace the binary

1. Back up your config, integrity manifest, and signature. Keep the 3.9 binary with them.
2. Stop every proxy that shares the recording directory and back up the recordings before you install the new version. If an MCP proxy writes legacy receipts and its policy can hold calls, give it its own `flight_recorder.dir`.
3. [Install 3.10](/install/). Replace `path/to/config.yaml` below with the file your proxy uses. Run this with 3.10 and fix any errors before you restart.

```sh
pipelock check --config path/to/config.yaml
```

## Settings to check before you restart

### Requests to one site

To choose a limit, look at a typical page your agent opens. When Pipelock inspects HTTPS traffic, requests for pictures on that page count toward the limit for each site.

Your current file keeps its `fetch_proxy.monitoring.max_requests_per_minute` setting. Leave it out and the limit is 60 requests per site per minute, including in Helm. New `balanced`, `audit`, `claude-code`, `cursor`, and `generic-agent` configs set it to `unlimited`. Keep a number if you need to slow down an agent that keeps trying the same site. Strict mode requires a number. The strict preset uses 30.

### Publishing after reading an untrusted page

If an agent reads an untrusted page, the `balanced` policy can let a routine publish go through. Protected targets still require approval. Under `strict`, every publish after that read still needs approval. Keep any explicit request and tool rules you rely on. Check the [policy settings](https://github.com/pipelab-org/pipelock/blob/v3.10.0/docs/configuration.md) for exceptions, including redirects.

### Approval prompts

For response scanning, `ask` blocks immediately without a terminal prompt. You can remove `response_scanning.ask_timeout_seconds` because Pipelock ignores it.

### Agent hooks

Rerun your hook setup with the original arguments. With Claude Code 2.1.295 or later, the updated hook blocks a tool call if the hook itself fails. Older versions can still let the call through. Cursor requires a version that supports `failClosed`.

### Wording rules

Built-in phrase checks are off by default. Leave `prompt_injection_detection.enabled` unset to keep custom response phrases active while `response_scanning.enabled` is on. Setting it to `false` disables custom rules too. Set it to `true` only if you need the built-ins temporarily. [Move the phrases you need into custom rules](https://github.com/pipelab-org/pipelock/blob/v3.10.0/docs/guides/upgrading-wording-rules.md) before the next feature release. A phrase match alone is unreliable.

### Images

The default allows more image formats, including checked SVG, and preserves image metadata. If you need the earlier behavior, set the formats and metadata option before upgrading. Set the SVG option after installing 3.10 and before starting it. Review [media settings](https://github.com/pipelab-org/pipelock/blob/v3.10.0/docs/guides/media-policy.md) before you upgrade. In a Conductor fleet, update each follower's own config because a policy bundle can't set this.

### MCP sections

Choose which rules you want to run before restarting. If you use the Model Context Protocol (MCP), check these sections.

- In `mcp_input_scanning` and `mcp_tool_scanning`, an action turns the section on if you left out `enabled`.
- In `mcp_tool_policy`, either rules or an action turn the section on if you left out `enabled`.

Set `enabled: false` on any section you want to keep off. With an action and no custom rules, the MCP proxy uses the built-in rules. Check profile policies too, because a mistake in a section that's now active stops the config from loading. Review [listener restrictions and configuration](https://github.com/pipelab-org/pipelock/blob/v3.10.0/docs/configuration.md) before restarting.

## Verify the restart

Run `pipelock status --live --config path/to/config.yaml` with the same config you checked above. Check that the local proxy answers. Send a small test through your usual client. If you depend on receipts, find the recording for that test. If the client gets a refusal with a reference, pass it to `pipelock explain event` using the same config and saved audit log.

To investigate an HTTP 503 or a WebSocket close code of 1011 from Pipelock, look for `request body scan ran out of time` in the log. That message identifies an inspection timeout, which can happen even in warn or audit mode. In block mode, allow for a short delay on server-sent events.

## Roll back to 3.9

If you use Conductor and an active bundle names `deliver_checked_svg`, replace it with a bundle that leaves it out. Confirm the followers have activated the replacement before you downgrade.

Stop every proxy sharing the recording directory. Keep the new evidence for verification. Restore the 3.9 binary and the saved 3.9 config, manifest and signature together.

If you have to reuse a 3.10 config, change an explicit `unlimited` to a number and remove `deliver_checked_svg`. Validate the config with 3.9 and check proxy health before sending traffic again.
