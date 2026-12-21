---
title: "Pipelock v3.9: More Control Over Where Agent Traffic Goes"
linkTitle: "Pipelock v3.9: Control Where Agent Traffic Goes"
date: 2026-12-21
author: "Josh Waldrep"
blog_cat: releases
summary: "Send the traffic Pipelock forwards through a proxy you approve, limit CONNECT tunnels to the ports you list, and decide which MCP clients can call which tools."
description: "Send the traffic Pipelock forwards through a proxy you approve, limit CONNECT tunnels to listed ports, and restrict MCP tool calls by verified caller."
canonical_url: "https://pipelab.org/blog/pipelock-v390-release/"
tags: ["pipelock", "agent-security", "release"]
---

Your agents need to talk to tools and services. That doesn't mean they need to connect to everything. Pipelock 3.9 gives you more control over where their traffic goes and which tools each client can call.

Pipelock scans agent traffic routed through it for secret leaks, malicious instructions and unsafe tool use. Linux containment adds host restrictions when configured.

A few defaults change in this release, so read the [upgrade notes](/learn/pipelock-v390-upgrade/) before you roll it out.

## Send traffic out through a proxy you approve

If your network only allows one way out, Pipelock can use it now. Set `egress_proxy` and Pipelock sends the traffic it forwards through that HTTP proxy. It still checks every destination itself first, and if the parent proxy refuses or isn't there, the request fails. It doesn't fall back to a direct connection.

That route covers fetch, HTTP forwarding, CONNECT, intercepted HTTPS, `/ws`, the reverse-proxy submit profile, the Linux MCP sandbox bridge and the new MCP child proxy. Configured `mcp proxy --upstream` connections, the generic reverse proxy, webhook and OTLP exporters and Conductor clients still dial directly, so plan your network rules around that.

## Keep CONNECT tunnels to the ports you expect

`forward_proxy.connect_ports` is opt-in. List the ports a CONNECT tunnel may open, and a tunnel to any other port gets a 403 before DNS or a dial, so the upstream never sees the attempt. It limits where a tunnel can go. It doesn't make the tunnel's contents visible, and a TLS tunnel to an allowed port is still relayed unscanned unless TLS interception is on.

## Decide which client can call which tool

Tool policy rules can now select on the verified MCP door caller with `callers` and `except_callers`, matched against the enrolled subject and client ID pairs. A denied call gets a 403 before it reaches the upstream.

## Writes after outside content wait for a yes

`pipelock run` without a config, and hand-written configs that leave taint on, now keep session taint the way the presets already did. After an agent reads a response from a domain outside the taint allowlist, `balanced` and `strict` can refuse later writes to domains outside the allowlist until an approver or an exact task grant allows them. `pipelock doctor` tells you, per surface, whether an approval ask can reach a person, and a refused agent gets a hint saying a retry will be refused too. The upgrade notes cover what `balanced` still lets through.

## Agent file tools can't edit the agent's own controls

An agent's settings file, its MCP config and the repo's Git hooks decide what it's allowed to do next time. Built-in tool-policy rules now block recognized file tools from writing, editing, patching, moving, copying over, deleting or linking those files, or changing their mode or owner. That covers Claude settings and hooks, `.mcp.json`, Cursor, Gemini, Codex and OpenCode config, `.envrc` and Git hooks, through the Pipelock hook for Claude Code and behind the Pipelock MCP proxy.

Shell commands, scripts and interpreters aren't checked by these rules. If you're worried about a hostile model, run it under `pipelock contain`.

## Also in 3.9

- `pipelock mcp proxy --child-proxy` gives an MCP server that isn't sandboxed a password-protected local proxy that shares the session's scanning, taint, receipts and kill switch. It's cooperative, so a server that ignores its proxy settings isn't contained.
- `taint.trust_overrides` can allow a narrow `POST`, like an OAuth token refresh, by GraphQL operation type or by JSON or form fields, without dropping to `permissive`.
- Receipt v3 is available as an opt-in format (`flight_recorder.receipt_format: v3`). Legacy receipts stay the default, and some readers refuse v3. The upgrade notes list them.
- New built-in DLP patterns for Doppler, 1Password, age, AWS Bedrock, Heroku, OpenAI admin and Slack tokens.

## Before you upgrade

Defaults change for session taint, balanced taint, the Helm chart's resources, workspace integrity manifests and some built-in detection patterns. The [upgrade notes](/learn/pipelock-v390-upgrade/) list each one and what to do. If you can, run 3.9 in staging first and check the logs for new taint refusals.

The full changelog is on [GitHub](https://github.com/pipelab-org/pipelock/blob/v3.9.0/CHANGELOG.md). If the upgrade breaks something for you, open an issue.
