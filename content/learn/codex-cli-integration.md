---
title: "Codex CLI Security: Wrap MCP Servers and Route Egress"
linkTitle: "Codex CLI Security"
seoTitle: "Codex CLI Proxy and MCP Security Guide"
subtitle: "Put Pipelock in front of Codex's MCP servers and proxy-aware commands. One installer wraps the servers it can rewrite safely."
description: "Set up a proxy for Codex CLI. Wrap MCP servers with pipelock codex install, route commands through HTTPS_PROXY, and see what each layer covers."
date: 2026-10-28
lastmod: 2026-12-24
learn_cat: operator
level: intro
howto_steps:
  - name: Install Pipelock
    text: Install the pipelock CLI with Go or Homebrew so pipelock mcp proxy and pipelock codex install are on PATH.
  - name: Generate a config
    text: Run pipelock generate config with a preset, keep the file at an absolute path, and set forward_proxy.enabled to true if you will route commands through pipelock run.
  - name: Preview the wrap
    text: Run pipelock codex install with the config and --dry-run. Read every skip line, because a server skipped for its settings stays unwrapped.
  - name: Wrap the servers
    text: Run pipelock codex install with the same config, restart Codex, and confirm each server you wrapped shows pipelock as its command in codex mcp list.
  - name: Check the wrapper
    text: Confirm that codex mcp list shows pipelock as the command for each server you wrapped. To see a block, use a throwaway test server and never one connected to a real account.
faq:
  - q: "Is this the same as OpenAI's Codex Security?"
    a: "No. OpenAI's Codex Security scans connected GitHub repositories for vulnerabilities. This guide covers the Codex CLI at runtime: what its MCP servers send back into the session and what its commands send out over the network."
  - q: "Does Pipelock ship a Codex installer?"
    a: "Yes. pipelock codex install reads the servers that codex mcp list reports and rewrites the ones it can preserve to launch through pipelock mcp proxy. It skips disabled servers, servers that are already wrapped, and servers whose settings codex mcp add can't carry over, such as custom timeouts, a working directory, an env_vars entry that isn't a plain name or a local source, or a URL server with auth headers. A skipped server keeps its existing configuration, so an enabled server skipped for its settings keeps talking to Codex directly. Run it with --dry-run first and read every skip line."
  - q: "Codex already has a sandbox. What does Pipelock add?"
    a: "OpenAI documents that Codex runs with network access off by default and limits writes to the workspace. Its optional network proxy for sandboxed commands filters destinations and does not filter web search, apps, MCP or other hosted tools. Pipelock adds content inspection on the paths routed through it: secrets in MCP tool arguments, injection and poisoned descriptions in MCP responses, and DLP on requests the forward proxy can read. Inspecting HTTPS contents requires TLS interception."
  - q: "Does wrapping change remote MCP servers registered by URL?"
    a: "Yes. pipelock codex install converts a Streamable HTTP server to a stdio wrapper that reaches the original URL through --upstream. Test each converted server with a harmless call after the install, especially one that signs in with OAuth."
tags:
  - codex
  - setup
  - mcp
related:
  - mcp-proxy
  - grok
  - known-limitations
---
Codex is OpenAI's coding agent. The `codex` CLI reads a real repository, runs commands, and calls tools from MCP servers you register with `codex mcp add`. Pipelock covers two of those paths. It can wrap MCP servers with `pipelock mcp proxy`, and it checks outbound requests from commands that honor proxy settings. For HTTPS, that's the destination until TLS interception is on.

This page is about the Codex CLI at runtime. OpenAI's separate [Codex Security](https://learn.chatgpt.com/docs/security) product scans connected GitHub repositories. The full command reference for this integration lives in the [Codex integration guide](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/guides/codex.md) on GitHub.

## What Codex already enforces

Codex ships real controls, and they're worth knowing before adding anything. On its [approvals and security page](https://learn.chatgpt.com/docs/agent-approvals-security) (read 2026-12-24), OpenAI says:

- "By default, the agent runs with network access turned off."
- By default, writes are limited to the active workspace, and edits outside it need approval. Don't read that as a limit on what it can read.
- Codex's automatic approval reviewer "checks for data exfiltration, credential probing, persistent security weakening, and destructive actions."

When you turn on network access for sandboxed commands, Codex offers an optional network proxy with domain rules. Its [configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference) (read 2026-10-28) lists `features.network_proxy` as "experimental; off by default" and says it "Does not filter web search, apps, MCP, or other hosted tools." The same page says "App and connector traffic is not controlled by the sandboxed-command network proxy or its domain allowlist."

## What Pipelock adds

Codex's controls decide where a command may go and when you get asked. Pipelock looks at what the traffic carries, on the paths you route through it.

| Path | What Pipelock checks | How it's wired |
|---|---|---|
| Codex to an MCP server | Tool call arguments for secrets, credentials and injection patterns | `pipelock codex install`, or a manual `codex mcp add` wrap |
| MCP server back to Codex | Tool results for prompt injection, using six normalization passes | Same wrapper |
| Tool discovery (`tools/list`) | Poisoned descriptions, schema injection, and definitions that change mid-session | Same wrapper |
| Proxy-aware commands (curl, package managers, scripts) | Destination policy on HTTPS; DLP, SSRF and URL exfiltration checks, plus injection in responses, on plain HTTP or with TLS interception on | `pipelock run` with `HTTPS_PROXY` set |
| Hosted tools, web search, apps | Not covered | These don't pass through a local MCP wrapper or proxy |

A sandboxed agent can still carry a credential through a connection it's allowed to make. That's the case content inspection exists for. See [MCP tool poisoning](/learn/mcp-tool-poisoning/) for what discovery scanning catches.

## Set it up

### 1. Install Pipelock and generate a config

```bash
{{< install-cmd go >}}
# Homebrew alternative on macOS/Linux: {{< install-cmd homebrew >}}
pipelock generate config --preset balanced -o "$PWD/pipelock.yaml"
```

`balanced` isn't a warn-only mode on the MCP path. When `pipelock mcp proxy` starts with it, the wrapper logs `response=block`, `input=block`, `tools=warn` and `policy=warn` for an untrusted server. Secrets in tool arguments and injection in tool results are blocked from the first call, while tool-description findings and tool policy are logged as warnings. `pipelock generate config --list` shows every preset.

### 2. Wrap the registered MCP servers

```bash
pipelock codex install --config "$PWD/pipelock.yaml" --dry-run
pipelock codex install --config "$PWD/pipelock.yaml"
```

The installer reads the servers that `codex mcp list` reports and rewrites each one it can preserve to launch through `pipelock mcp proxy`. It embeds the absolute config path, so the wrapped servers don't depend on the directory Codex starts in. It skips servers that are already wrapped, so you can run it again after `codex mcp add` registers a new one. A server registered by URL becomes a stdio wrapper that reaches the original address through `--upstream`.

For stdio servers, the installer records each environment variable by name in the server's `env_vars` list in `config.toml` and forwards it with Pipelock's `--env`. Export those variables in the shell that runs the installer and Codex. If a server has a literal `env` value, the exported value has to match it, or the install stops with an error naming the server and variable before it changes anything.

It also skips any server whose settings `codex mcp add` can't carry over: a disabled server, custom timeouts, a custom working directory, an `env_vars` entry that isn't a plain variable name or a local source, or a URL server with auth or header settings. The dry run prints `skip <name> (<reason>)` for each one and ends with a `Plan:` line counting the servers it wraps and skips. The install still succeeds when it skips servers. A disabled server stays disabled, and an enabled one skipped for its settings keeps talking to Codex without Pipelock in between. Wrap those by hand (step 3) once you've moved the setting the installer can't keep, or accept that they're unprotected.

Restart Codex, then check:

```bash
codex mcp list
```

Confirm that `pipelock` is the command for each server you wrapped.

Don't test this by sending a fake key to your real servers. If a server isn't wrapped, or your config only warns, the tool runs for real with whatever access it has. To see a block safely, use a throwaway server. [This walkthrough](/learn/block-poisoned-mcp-tool/) sets one up with a small script and shows a blocked tool list. An ordinary tool call works the same with or without Pipelock, so it proves nothing.

### 3. Or wrap one server by hand

```bash
codex mcp add filesystem \
  -- pipelock mcp proxy --config "$PWD/pipelock.yaml" \
  -- npx -y @modelcontextprotocol/server-filesystem ~/projects
```

Codex stores MCP servers in `~/.codex/config.toml`, or in a trusted project's `.codex/config.toml`. A wrapped entry looks like this:

```toml
[mcp_servers.filesystem]
command = "pipelock"
args = [
  "mcp", "proxy",
  "--config", "/home/you/pipelock.yaml",
  "--",
  "npx", "-y", "@modelcontextprotocol/server-filesystem", "/home/you/projects"
]
```

### 4. Route proxy-aware commands through Pipelock

`pipelock run` refuses CONNECT requests when the forward proxy is off. The presets that ship with v3.9.0 turn it on, so check that your config has it:

```yaml
forward_proxy:
  enabled: true
```

Then start the proxy and point commands at it:

```bash
pipelock run --config "$PWD/pipelock.yaml" &
export HTTPS_PROXY=http://127.0.0.1:8888
export HTTP_PROXY=http://127.0.0.1:8888
export http_proxy=http://127.0.0.1:8888   # curl reads only the lowercase name for plain HTTP
export NO_PROXY=127.0.0.1,localhost
```

This only reaches commands that honor proxy variables, and only matters once you've given sandboxed commands network access. A tool that ignores `HTTPS_PROXY` or opens a raw socket goes around it. Use [`pipelock contain`](/learn/pipelock-contain-guide/) or another network boundary when you need that path closed.

Plain HTTPS through the proxy shows Pipelock the destination host, not the request body. Turn on TLS interception when you need headers and bodies scanned. See [known limitations](/learn/known-limitations/) for the CONNECT tunnel limit.

## Pass credentials to MCP servers

Codex's `codex mcp add --env` takes `KEY=VALUE`, which puts the value on the process command line where other local processes can read it. Use the `env_vars` list in `~/.codex/config.toml` instead and export the variable before you start Codex. The wrapper inherits `API_KEY` and Pipelock's `--env` forwards it by name to the MCP server:

```toml
[mcp_servers.my-server]
command = "pipelock"
args = ["mcp", "proxy", "--config", "/home/you/pipelock.yaml", "--env", "API_KEY", "--", "my-mcp-server"]
env_vars = ["API_KEY"]
```

`pipelock codex install` writes this list for you when it wraps an existing stdio server.

Pipelock refuses to pass code-loading variables and other blocked names into the server at startup.

## Undo it

```bash
pipelock codex remove --dry-run
pipelock codex remove
```

`remove` restores only the servers Pipelock wrapped. Registrations it doesn't recognize as Pipelock wrappers stay as they are.

## Check your controls

```bash
pipelock check --config "$PWD/pipelock.yaml"
pipelock verify-install --config "$PWD/pipelock.yaml"
```

`check` validates the config. `verify-install` runs synthetic scanner checks against it with a temporary proxy, so a passed check shows that one control works with that config. A core control that's off fails its check. An optional feature that's off shows as `OFF`, and the run can still exit `0`, so read each line. Inside a container or pod, it also tries direct connections to public addresses to see whether they get out. It reads the file as written. With the balanced preset on v3.9.0, the MCP secret check passes and the injection check shows `OFF`, because the file sets that scanner to warn. `pipelock mcp proxy` raises it to block when it starts. Neither command proves Codex is using your running proxy or your wrapped servers. `codex mcp list` shows which servers are wrapped. It says nothing about the forward proxy. For that, look in Pipelock's log for requests your Codex commands already made. One entry shows that request was routed. No entry proves nothing, because logging of allowed requests can be turned off.

## Honest limits

- **Routed paths only.** Pipelock sees MCP servers you wrapped and commands that use the proxy. Servers the installer skipped, hosted tools, web search and apps don't pass through either.
- **Pattern-based detection.** Injection and poisoning checks match known patterns after normalization. A novel phrasing can pass.
- **No proxy, no coverage.** A command that skips the proxy is outside Pipelock's view unless containment forces the path.

The full register is on [known limitations](/learn/known-limitations/).

## Where to go next

- [MCP proxy](/learn/mcp-proxy/): how the wrapper scans both directions
- [MCP tool poisoning](/learn/mcp-tool-poisoning/): what discovery scanning and drift detection catch
- [Grok Build security](/learn/grok/): the same manual MCP wrap for a client without an installer
- [Claude Code security](/learn/claude-code-security/): hooks, egress inspection and containment for Claude Code
- [Pipelock contain](/learn/pipelock-contain-guide/): close the direct-egress path on Linux

Sources read 2026-10-28: OpenAI's [Codex security page](https://learn.chatgpt.com/docs/security), [approvals and security page](https://learn.chatgpt.com/docs/agent-approvals-security), [configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference) and [MCP page](https://learn.chatgpt.com/docs/extend/mcp?surface=cli). OpenAI changes these pages; check them before relying on a quoted default. Pipelock integration checked 2026-12-24 against the v3.9.0 [Codex guide](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/guides/codex.md), with the installer and the blocked-credential check run on Linux using the v3.9.0 release and Codex CLI 0.158.0.
