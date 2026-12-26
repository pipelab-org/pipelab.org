---
title: "Pipelock vs NemoClaw"
linkTitle: "Pipelock vs NemoClaw"
subtitle: "Content scanning next to a sandbox reference stack. NemoClaw decides where an agent may connect. Pipelock inspects what it sends."
description: "NemoClaw runs agents inside NVIDIA OpenShell sandboxes with network policy. Pipelock scans what they send. Compare sandbox vs agent firewall."
date: 2026-04-05
lastmod: 2026-12-26
reviewed: "September 2026"
compare_cat: "sandbox"
compare:
  subject: "NemoClaw"
  subject_job: "Runs supported agents in NVIDIA OpenShell sandboxes. Agent Configs manages deployment and network policy from YAML. Classic provides its own lifecycle commands."
  subject_boundary: "The sandbox around the agent process and its egress allowlist"
  subject_source: "Open source, Apache-2.0 (NVIDIA). The Classic branch is described as alpha."
  subject_pricing: "Free"
  subject_deploy: "CLI on a host with a supported container runtime; agents run inside OpenShell sandboxes"
  pick_subject: "You run OpenClaw or Hermes and want OpenShell sandboxing with network policy. Classic also documents LangChain Deep Agents Code and an interactive approval flow."
  pick_pipelock: "You need to inspect the content of traffic routed through Pipelock across MCP, HTTP, and WebSocket, and keep signed records where receipt signing is configured."
  pick_both: "NemoClaw draws the execution boundary. Pipelock inspects traffic routed through it. Running both covers both boundaries."
sources:
  - label: "NVIDIA/NemoClaw README"
    url: "https://github.com/NVIDIA/NemoClaw"
    checked: 2026-12-26
    note: "the default branch documents Agent Configs for OpenClaw and Hermes. Classic lives on the v0 branch."
  - label: "NemoClaw Agent Configs documentation"
    url: "https://docs.nvidia.com/nemoclaw/v1/overview"
    checked: 2026-12-26
    note: "YAML-based deployment and network policy"
  - label: "NemoClaw Classic docs: Network Policies reference"
    url: "https://docs.nvidia.com/nemoclaw/latest/user-guide/openclaw/reference/network-policies"
    checked: 2026-12-26
    note: "deny-by-default; baseline policy allows named endpoints per binary with method and path rules; Restricted, Balanced, Open, and Personal tiers; Personal is a hostless port 80 and 443 rule that the page says does not inspect protocol or payload and does not prompt; external inference goes through the OpenShell gateway; operator approval flow in the TUI"
  - label: "NemoClaw Agent Configs migration"
    url: "https://docs.nvidia.com/nemoclaw/v1/migration"
    checked: 2026-12-26
    note: "compares Classic and Agent Configs lifecycle and approval flows"
  - label: "NemoClaw Agent Configs network policy"
    url: "https://docs.nvidia.com/nemoclaw/v1/sandbox-network"
    checked: 2026-12-26
    note: "documents declared network policy and support for external OpenShell inspection middleware"
faq:
  - q: "What's the difference between Pipelock and NemoClaw?"
    a: "NemoClaw is NVIDIA's reference stack for running supported agents inside OpenShell sandboxes, with network policy, managed inference, and lifecycle tooling. Pipelock is a network proxy that scans the content of HTTP, MCP, and WebSocket traffic routed through it. NemoClaw controls where the agent can connect. Pipelock inspects what the agent sends through the paths routed to Pipelock."
  - q: "Does NemoClaw scan for credential leaks or prompt injection?"
    a: "Classic documents network policy and a Personal tier that passes traffic without inspecting payloads. Agent Configs can attach external inspection middleware through OpenShell. Built-in DLP and injection detection weren't found in the NemoClaw docs checked."
  - q: "Can I use Pipelock and NemoClaw together?"
    a: "Yes. NemoClaw provides the sandbox and allowlist. Pipelock can run as the proxy the sandboxed agent talks through and scan that content. The deployment can use both containment and content inspection."
---

## The short version

**[Pipelock](/pipelock/)** is an open-source agent firewall. It scans HTTP, MCP, and WebSocket traffic routed through it for credential leaks, prompt injection, SSRF, and tool poisoning. With a recorder directory and signing key configured, it can emit signed action receipts for mediated decisions. Single binary, works with any agent routed through it.

**[NemoClaw](https://github.com/NVIDIA/NemoClaw)** is NVIDIA's open-source reference stack for running supported AI agents more safely inside OpenShell sandboxes. The default Agent Configs branch documents YAML deployments for OpenClaw and Hermes, with model, tool, and network configuration. The Classic branch documents OpenClaw, Hermes, and LangChain Deep Agents Code and describes itself as alpha.

They operate at different layers. NemoClaw controls the execution environment and which destinations the agent may reach. Pipelock inspects traffic routed through it on the way to those destinations.

## Feature comparison

| Feature | Pipelock | NemoClaw |
|---------|----------|----------|
| **Architecture** | Network proxy, single binary | Sandbox orchestrator on top of OpenShell |
| **Agent support** | Any agent routed through the proxy | Agent Configs: OpenClaw and Hermes. Classic also documents LangChain Deep Agents Code. |
| **Credential scanning (DLP)** | {{< stat key="dlp_patterns" >}} patterns, encoding-aware, on mediated traffic | Not described in public materials |
| **Prompt injection detection** | Deterministic patterns with multi-pass normalization on mediated traffic | Not described in public materials |
| **SSRF protection** | Mediated private-IP, metadata, and DNS rebinding checks | Not described in public materials |
| **MCP scanning** | Mediated traffic, both directions: tool descriptions, arguments, responses | Not described in public materials |
| **WebSocket scanning** | Mediated frames, both directions | Not described in public materials |
| **Network policy** | Domain blocklist and allowlist plus content scanning on routed traffic | Agent Configs declares tiers, presets, grants, or explicit network policies. Classic documents an interactive approval flow for unlisted hosts. |
| **Broad-egress mode** | No broad egress policy; routed traffic still passes Pipelock's scanners | Classic Personal tier allows eligible addresses on ports 80 and 443 without payload inspection or an approval prompt |
| **Process sandbox** | Linux uses Landlock and network namespaces, with seccomp on amd64. macOS uses sandbox-exec. | OpenShell sandbox (container-grade) |
| **Managed inference** | Not in scope | Yes |
| **Snapshots and lifecycle** | Not in scope | Classic documents snapshots. Agent Configs uses a declared lifecycle and mounted storage. |
| **Signed receipts** | Ed25519 with a recorder directory and signing key, verifiable offline | Not described in public materials |
| **License** | Apache-2.0 core; Enterprise under ELv2 | Apache-2.0 |

## Where NemoClaw is stronger

**Container-grade isolation.** The agent runs inside an OpenShell sandbox. Pipelock's own sandbox is process-level, and Pipelock doesn't manage a container lifecycle.

**Operator approval for egress.** The Classic network-policy reference describes a deny-by-default baseline, rules that name the endpoint, the requesting binary, and the allowed methods and paths, and a TUI approval flow: an unlisted host is blocked and logged, shown with host, port, and binary, and added to the running policy if approved. Agent Configs leaves interactive approvals to OpenShell's policy advisor.

**Managed inference and onboarding.** Agent Configs documents onboarding and managed inference. Its current limits page says the older Model Router was retired. Pipelock doesn't route model calls or manage agents.

## Where Pipelock is stronger

**Content inspection.** An allowlist decides which hosts the agent may reach. It doesn't read what the agent sends to an allowed host. NVIDIA's Classic reference says so for the Personal tier: the rule "does not inspect the application protocol or payload," and "an agent can send workspace data or sandbox-visible credentials to an arbitrary reachable service on either port without an operator approval prompt." Pipelock scans routed request bodies for credentials, responses for injection, and MCP tool descriptions for poisoning. HTTPS bodies inside CONNECT tunnels require TLS interception.

**Transport coverage.** Pipelock mediates routed HTTP, HTTPS via CONNECT, WebSocket, and MCP over stdio and HTTP. It needs TLS interception to read HTTPS bodies inside CONNECT tunnels.

**Framework independence.** Pipelock works with any agent whose traffic goes through it, including agents NemoClaw doesn't support.

**Evidence.** With a recorder directory and signing key configured, Pipelock can emit signed receipts for mediated decisions. The shipped verifier checks them offline.

## The enforcement gap

```text
NemoClaw:  Agent -> [sandbox + egress allowlist] -> allowed hosts only
Pipelock:  Agent -> [content-scanning proxy]     -> scanned routed traffic
Both:      Agent -> [sandbox] -> [Pipelock]       -> scanned routed traffic to allowed hosts
```

The third line puts the controls in series. NemoClaw provides the execution boundary. Pipelock provides the content boundary for routed traffic. Different failure modes, one stack.

## A note on what this page could verify

The NemoClaw column uses the Agent Configs README, migration and network docs, and the Classic Network Policies reference.

## Further reading

- [What is an agent firewall?](/agent-firewall/): definition and evaluation checklist
- [Pipelock vs DefenseClaw](/compare/pipelock-vs-defenseclaw/): the framework-hook side of the same question
- [Pipelock vs Docker MCP Gateway](/compare/pipelock-vs-docker-mcp-gateway/): container isolation for MCP servers
- [MCP security](/learn/mcp-security/): MCP threats and content-level scanning
- [Pipelock on GitHub](https://github.com/pipelab-org/pipelock)
