---
title: "Free and Open-Source AI Agent Security Tools (2027)"
linkTitle: "Free and Open-Source Agent Security Tools"
seoTitle: "Free & Open-Source AI Agent Security Tools 2027"
subtitle: "Pick a control you can run yourself, check the license and try it on a normal build."
description: "Compare 25 free AI agent security tools you can run yourself. Check licenses, operating systems and which features need a hosted service."
date: 2026-04-11
tags:
- tools
- comparison
learn_cat: concepts
level: ref
disable_cta: true
lastmod: '2026-12-28'
---

A coding agent needs to download a dependency. It doesn't need your whole home directory, the production key or permission to publish a package. A sandbox limits file access. An egress proxy controls outgoing traffic. A credential broker can keep a key outside the agent.

These **25 free AI agent security tools** have a version you can run yourself. Start with [code licenses and controls](#open-source-licenses-and-agent-controls), [operating systems and setup](#where-the-tools-run-and-how-they-fail) or [a local trial](#try-it-before-you-trust-it). [Hosted plans and credits](#free-plans-credits-and-restricted-editions) have separate limits.

I build Pipelock, one of the tools listed here. Nobody paid to be listed. I compared public docs and code. I didn't run the other tools.

Buying for a team, or need a hosted product? Use the [2027 buyer's guide](/blog/best-ai-agent-security-tools-2026/), which has the paid options and prices.

An agent can use the Model Context Protocol (MCP) to call a tool on a server, for example to read a project file.

Sources checked in December 2026. Pipelock examples use the released [v3.9.0](https://github.com/pipelab-org/pipelock/releases/tag/v3.9.0).

## Start with what you need

| Your situation | Where to start | What to check |
|---|---|---|
| Confine a coding agent on both Mac and Linux | nono, OpenShell or sandbox-runtime | Check shared project files and which sites the agent can reach. Linux has more options below. |
| Run untrusted code in a virtual machine | E2B self-hosted, microsandbox or OpenSandbox | OpenSandbox also supports ordinary containers. Select a virtual machine runtime. |
| Limit sites without moving the agent | CrabTrap, iron-proxy, nono or Pipelock | nono has a [standalone proxy](https://github.com/nolabs-ai/nono/blob/d51bd46bab3f1970b79caa21f3563ba2ec71da08/docs/cli/features/networking.mdx). For all of these, block direct connections too. |
| Check outgoing data for leaks | NeMo Guardrails, Obot or Pipelock | Compare model inputs, MCP messages and network traffic. Test the kind of data you handle. |
| Review what happened after a run | nono, Obot or Pipelock | [Compare the records](#what-can-you-verify-after-a-run) for a session, a filter check and an individual decision. |
| Restrict an MCP tool by name or arguments | [iron-proxy](https://github.com/paradigmxyz/iron-proxy/blob/423f9477d24eb7adb5222681644e5a6115daa033/README.md#L730-L732) or [Pipelock](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/guides/tool-policy.md) | Allow a lookup and deny an export on the same server. Both calls must go through the proxy. |
| Decide who can call an MCP tool | agentgateway, ContextForge, Obot or ToolHive | Check that one person can read a record while another can edit it. |
| Keep a real API key out of the agent | iron-proxy, nono, OneCLI or OpenShell | Choose a proxy for an existing agent or a sandbox for a new one. Check the allowed hosts. |
| Approve commands from a coding agent | DefenseClaw, HOL Guard or Sondera | Hooks cover only the events the agent reports. |
| Restrict jobs in GitHub Actions | gh-aw-firewall | It runs commands in Docker. |
| Check an MCP server before installation | Cisco MCP Scanner or DevLab MCP Scanner | A clean scan tells you little about the next live call. |

Each row gives up to four examples in alphabetical order. See [who else fits](#who-else-fits) for alternatives. A product can cover several jobs.

## Open-source licenses and agent controls

The license links cover the code I compared. Models, hosted features and support can have separate terms. For example, LlamaFirewall has its own MIT license inside the PurpleLlama repository. Check the terms for the component you install.

**Yes** means the product has a built-in control for the job. You may have to turn it on. **Partial** names a narrower use, a separate service or code you supply. **No** means the maker rules it out or the implementation for this edition puts it outside the product. **Not verified** means I couldn't establish either answer from public sources. A routing rule alone doesn't count as a content check.

**Isolation** confines an agent, its code or a tool server. An in-app policy alone doesn't isolate the process. **Destinations** covers the hosts it can reach. A gateway that restricts only its own routes can't stop an agent from connecting directly. **Tool or command rules** decide which actions can run.

| Tool and code license | Isolation | Destinations | Tool or command rules |
|---|---|---|---|
| [agentgateway](https://github.com/agentgateway/agentgateway) ([Apache 2.0](https://github.com/agentgateway/agentgateway/blob/86fef7a4034564027111ff532c3616bde0888550/LICENSE)) | No | Partial (gateway routes) | Yes |
| [agentsh](https://github.com/canyonroad/agentsh) ([Apache 2.0 text with edits](https://github.com/canyonroad/agentsh/blob/d8b609a9aadc8612de405891ec0496c4bdc0610d/LICENSE)) | Partial (Linux) | Yes | Yes |
| [ContextForge](https://github.com/IBM/mcp-context-forge) (IBM) ([Apache 2.0](https://github.com/IBM/mcp-context-forge/blob/336b7f350acc61550cbad85779355df455d55fa8/LICENSE)) | Not verified | Partial (gateway routes) | Yes |
| [CrabTrap](https://github.com/brexhq/CrabTrap) (Brex) ([MIT](https://github.com/brexhq/CrabTrap/blob/93492ae2b2417950a15cc9923d0538e102ff1b24/LICENSE)) | No | Yes | No |
| [DefenseClaw](https://github.com/cisco-ai-defense/defenseclaw) (Cisco) ([Apache 2.0](https://github.com/cisco-ai-defense/defenseclaw/blob/a08f8240c8a02772ce6b6f24e669af241f1ac546/LICENSE)) | Partial (sandbox backend) | Partial (managed runs) | Yes |
| [E2B self-hosted](https://github.com/e2b-dev/runtime) ([Apache 2.0](https://github.com/e2b-dev/runtime/blob/b05a2361bf1c1a86dad952badb7c6d638fc0b767/LICENSE)) | Yes | Yes | No |
| [gh-aw-firewall](https://github.com/github/gh-aw-firewall) (GitHub) ([MIT](https://github.com/github/gh-aw-firewall/blob/e739f05fb8b145f6bbf207610f25d2d704527ad6/LICENSE)) | Yes | Yes | Not verified |
| [HOL Guard](https://github.com/hashgraph-online/hol-guard) ([Apache 2.0](https://github.com/hashgraph-online/hol-guard/blob/a1588c02a42f11713b5de6965eca35485e1bb4d8/LICENSE)) | No | Not verified | Yes |
| [iron-proxy](https://github.com/paradigmxyz/iron-proxy) ([Apache 2.0](https://github.com/paradigmxyz/iron-proxy/blob/423f9477d24eb7adb5222681644e5a6115daa033/LICENSE)) | No | Yes | Yes |
| [Kubernetes Agent Sandbox](https://github.com/kubernetes-sigs/agent-sandbox) ([Apache 2.0](https://github.com/kubernetes-sigs/agent-sandbox/blob/8aa38cbe4561a1358fa2e085eb572d3f937077af/LICENSE)) | Partial (add a runtime) | Partial (cluster policy) | No |
| [LlamaFirewall](https://github.com/meta-llama/PurpleLlama/tree/main/LlamaFirewall) (Meta) ([MIT](https://github.com/meta-llama/PurpleLlama/blob/d382f68bf10eb474add33186024edb07732df045/LlamaFirewall/LICENSE)) | No | No | No |
| [microsandbox](https://github.com/superradcompany/microsandbox) ([Apache 2.0](https://github.com/superradcompany/microsandbox/blob/181904cde7ac3a9565adb33e9b909470b4c773b2/LICENSE)) | Yes | Yes | Not verified |
| [Microsoft Agent Governance Toolkit](https://github.com/microsoft/agent-governance-toolkit) ([MIT](https://github.com/microsoft/agent-governance-toolkit/blob/fff735d1c5ca1b9e8d6b954ff909466e76980f53/LICENSE)) | No | Not verified | Yes |
| [Microsoft MCP Gateway](https://github.com/microsoft/mcp-gateway) ([MIT](https://github.com/microsoft/mcp-gateway/blob/45fd4046b2d0fa9931098015f0abf47c55d3be16/LICENSE)) | No | Partial (registered servers) | Partial (role rules) |
| [NeMo Guardrails](https://github.com/NVIDIA-NeMo/Guardrails) (NVIDIA) ([Apache 2.0](https://github.com/NVIDIA-NeMo/Guardrails/blob/7b101d48becbc26fcd3c43a886200bc418e8a09c/LICENSE.md)) | No | No | Partial (app integration) |
| [nono](https://github.com/nolabs-ai/nono) ([Apache 2.0](https://github.com/nolabs-ai/nono/blob/d51bd46bab3f1970b79caa21f3563ba2ec71da08/LICENSE)) | Yes | Yes | Yes |
| [Obot](https://github.com/obot-platform/obot) ([MIT](https://github.com/obot-platform/obot/blob/145ca3fe11dfe355f015b54177a54c5957e7e3f8/LICENSE)) | Partial (MCP servers) | Partial (pod policies) | Yes |
| [OneCLI](https://github.com/onecli/onecli) ([Apache 2.0](https://github.com/onecli/onecli/blob/dfe3aa844b6a9381786280e206a6e096806a4c2d/LICENSE)) | No | Partial (proxied hosts) | Yes |
| [OpenSandbox](https://github.com/opensandbox-group/OpenSandbox) ([Apache 2.0](https://github.com/opensandbox-group/OpenSandbox/blob/3f24b0c0b9026379aa3eb4c8bec98cf1087f3cd7/LICENSE)) | Yes | Yes | Not verified |
| [OpenShell](https://github.com/ai-openshell/openshell) ([Apache 2.0](https://github.com/ai-openshell/openshell/blob/36f79396a74589c0a97eb562542cc0c44261d287/LICENSE)) | Yes | Yes | Partial (which programs can connect) |
| [Pipelock](https://github.com/pipelab-org/pipelock) ([Apache 2.0](https://github.com/pipelab-org/pipelock/blob/v3.9.0/LICENSE)) | [Partial (Linux agent, local Mac MCP servers)](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/configuration.md#L4054-L4062) | Yes | Yes |
| [Pomerium](https://github.com/pomerium/pomerium) ([Apache 2.0](https://github.com/pomerium/pomerium/blob/694ee784310f7d0ca1c20298c88b399b87b7a7f1/LICENSE)) | No | Partial (proxy routes) | Yes |
| [sandbox-runtime](https://github.com/anthropics/sandbox-runtime) (Anthropic) ([Apache 2.0](https://github.com/anthropics/sandbox-runtime/blob/47408b1994099a3c42dbb849e95d225dbfabaf2b/LICENSE)) | Yes | Yes | No |
| [Sondera](https://github.com/sondera-ai/sondera-coding-agent-hooks) ([MIT](https://github.com/sondera-ai/sondera-coding-agent-hooks/blob/4cd358afa7f3eb2611f7f4b6b18b5005997325f2/LICENSE)) | No | Not verified | Yes |
| [ToolHive](https://github.com/stacklok/toolhive) (Stacklok) ([Apache 2.0](https://github.com/stacklok/toolhive/blob/a44f47c37db1b9d6f08044bcf7a588129ea4c968/LICENSE)) | Partial (MCP servers) | Partial (server network) | Yes |

## Leak filters and credential brokers

A **credential broker** uses the real key or token for the agent. A **leak filter** can block or remove sensitive data the agent already has. You may need both. A broker can still make an unwanted call, and a filter for personal information (PII) can miss an API key.

Look for the direction and type of traffic each filter covers. I counted blocking or removal on outgoing requests. A warning or a redacted log alone doesn't qualify.

| Tool | Leak filter | Credential broker |
|---|---|---|
| agentgateway | Partial (custom filters) | Yes |
| agentsh | Partial (model requests) | [Yes](https://github.com/canyonroad/agentsh/blob/d8b609a9aadc8612de405891ec0496c4bdc0610d/docs/llm-proxy.md#L326-L375) |
| ContextForge | Partial (PII plugin) | Partial (configured upstreams) |
| CrabTrap | Partial (custom request policy) | Not verified |
| DefenseClaw | Partial (egress checks) | Partial (Substrate proxy) |
| E2B self-hosted | No | [No](https://github.com/e2b-dev/runtime/blob/b05a2361bf1c1a86dad952badb7c6d638fc0b767/packages/orchestrator/main.go#L54-L68) |
| gh-aw-firewall | Partial (optional data loss prevention) | Partial (supported providers) |
| HOL Guard | Partial (supported events) | Not verified |
| iron-proxy | Partial (custom judge policy) | Yes |
| Kubernetes Agent Sandbox | No | No |
| LlamaFirewall | Partial (experimental PII verdict) | No |
| microsandbox | Not verified | [Yes](https://github.com/superradcompany/microsandbox/blob/181904cde7ac3a9565adb33e9b909470b4c773b2/docs/cli/configuration.mdx#L419) |
| Microsoft Agent Governance Toolkit | Partial (app policy) | Not verified |
| Microsoft MCP Gateway | Not verified | Not verified |
| NeMo Guardrails | [Yes](https://github.com/NVIDIA-NeMo/Guardrails/blob/7b101d48becbc26fcd3c43a886200bc418e8a09c/docs/configure-rails/guardrail-catalog/community/presidio.mdx#setup) | No |
| nono | Not verified | Yes |
| Obot | [Yes](https://github.com/obot-platform/obot/blob/145ca3fe11dfe355f015b54177a54c5957e7e3f8/docs/docs/functionality/filters.md#guardrail-filters) | Yes |
| OneCLI | Not verified | Yes |
| OpenSandbox | Not verified | [Partial (TLS vault)](https://github.com/opensandbox-group/OpenSandbox/blob/3f24b0c0b9026379aa3eb4c8bec98cf1087f3cd7/docs/guides/credential-vault.md) |
| OpenShell | Partial (inspection add-on) | Yes |
| Pipelock | [Yes](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/configuration.md) | [No](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/compliance/owasp-mcp-top10.md#L51) |
| Pomerium | Not verified | Yes |
| sandbox-runtime | Not verified | Partial (TLS proxy) |
| Sondera | Partial (hook events) | Not verified |
| ToolHive | Not verified | Yes |

[E2B Cloud](https://docs.e2b.dev/secrets/inject) can add a key to matching HTTPS requests. The [self-hosted runtime](https://github.com/e2b-dev/runtime/blob/b05a2361bf1c1a86dad952badb7c6d638fc0b767/packages/orchestrator/main.go#L54-L68) uses a [TCP firewall](https://github.com/e2b-dev/runtime/blob/b05a2361bf1c1a86dad952badb7c6d638fc0b767/packages/orchestrator/pkg/tcpfirewall/handlers.go) that checks destinations without adding keys. [agentsh](https://github.com/canyonroad/agentsh/blob/d8b609a9aadc8612de405891ec0496c4bdc0610d/docs/llm-proxy.md#L326-L375) can add credentials for a configured service.

For example, NeMo Guardrails can mask personal data in a prompt with Presidio and a local spaCy model. Obot can check MCP messages for secrets. Pipelock can block a matching key sent to an approved site. Reading an HTTPS request body requires TLS interception.

## What can you verify after a run?

Keep one allowed call and one refusal from your trial. Ask another person to check what happened. These three examples show why the kind of record matters.

| Product | What you can check | What to confirm |
|---|---|---|
| [nono](https://github.com/nolabs-ai/nono/blob/d51bd46bab3f1970b79caa21f3563ba2ec71da08/docs/cli/features/audit.mdx#L134) | A signed summary of the session's audit events | Set up audit signing. The signature comes at the end of a session. |
| [Obot](https://github.com/obot-platform/obot/blob/145ca3fe11dfe355f015b54177a54c5957e7e3f8/docs/docs/functionality/filters.md#L88) | The filter outcome and reason in the MCP audit log | Check the reason. A failed check that allowed the message can appear as ok. |
| [Pipelock](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/guides/receipt-transports.md) | A signed receipt for a covered policy decision | The MCP proxy needs storage and a signing key. Standalone [`pipelock sandbox`](https://github.com/pipelab-org/pipelock/blob/v3.9.0/internal/cli/runtime/sandbox.go#L246) records no receipts. |

A signature lets you check a record against a trusted key. It can't tell you about missing events or prove what a remote service did.

## If you need to screen prompts or tool results

Which messages reach the scanner? Can your app or gateway stop the action? I included products that use a model or classification service to flag injected instructions or jailbreaks and let the app or gateway block them. I left out checks being phased out, alerts alone and tools that rely only on matching patterns. I didn't measure accuracy. External services can cost extra.

| Product | What to check before relying on it |
|---|---|
| [agentgateway](https://github.com/agentgateway/agentgateway/blob/86fef7a4034564027111ff532c3616bde0888550/schema/config.md#L8376) | The Azure Content Safety jailbreak check covers requests. It requires a configured service. |
| [ContextForge](https://github.com/IBM/mcp-context-forge/blob/336b7f350acc61550cbad85779355df455d55fa8/plugins/external/llmguard/README.md#L545) | Enable the LLM Guard plugin and its PromptInjection input filter. |
| [DefenseClaw](https://github.com/cisco-ai-defense/defenseclaw/blob/a08f8240c8a02772ce6b6f24e669af241f1ac546/CHANGELOG.md#L315) | On Copilot, Hermes, Amp and Kiro 2.x, hooks can log a flagged tool result but can't block it. |
| [LlamaFirewall](https://github.com/meta-llama/PurpleLlama/tree/main/LlamaFirewall) | Your application has to enforce the scanner's decision. |
| [NeMo Guardrails](https://github.com/NVIDIA-NeMo/Guardrails/blob/7b101d48becbc26fcd3c43a886200bc418e8a09c/docs/about/overview.mdx) | Choose which messages your app sends through a model check and how it handles a refusal. |
| [Obot](https://github.com/obot-platform/obot/blob/145ca3fe11dfe355f015b54177a54c5957e7e3f8/docs/docs/functionality/guardrails.md#L40) | Connect a scanner such as Azure Prompt Shields. Decide what to do if the service fails. |

Try a routine message that quotes an instruction. Check for false alarms as well as missed cases. Keep limits on destinations and tool calls in place even if a message passes.

## Where the tools run and how they fail

Each example covers the named check only. If a row only covers startup or a policy decision, I couldn't verify what happens in a wider outage. **Not verified** means I couldn't confirm what happens. The groups below describe common setups. A tool can do several jobs.

**Sandboxes**

| Tool | Runs on | What happens if a check fails | A limit to plan for |
|---|---|---|---|
| agentsh | Linux, or Windows through WSL2 | A policy check that times out is refused. Some setup failures let the command run | Mac support is in alpha. Key injection needs a configured service |
| E2B self-hosted | One Linux machine | Not verified for outages | Internet starts on. Embed serves plain HTTP. Keep it on a private network |
| gh-aw-firewall | Docker on Linux | Startup waits for a healthy proxy. Later outages not verified | Goes by hostname on HTTPS by default |
| Kubernetes Agent Sandbox | Your Kubernetes cluster | Not verified. Check your isolation runtime | It does no isolation itself. You add gVisor or Kata |
| microsandbox | Linux, macOS, Windows | Not verified | Beta. The public internet is reachable by default |
| nono | Linux, macOS, WSL2 | An unanswered network approval is refused | Internet starts on. On Windows (WSL2), limiting sites needs a weaker mode |
| OpenSandbox | Docker or Kubernetes | Outbound rules stop traffic if they can't load | How strong the wall is depends on the runtime you pick |
| OpenShell | Linux, Apple silicon Macs, WSL2 | Freezes if it loses its supervisor. Stops if recovery times out | Macs need Apple silicon. Windows support through WSL2 is experimental |
| sandbox-runtime | Linux, macOS, Windows | Invalid settings stop launch. Some Linux checks only warn | Windows network limits assume cooperative code. File secret masking is Linux only |

**Proxies and credential brokers**

| Tool | Runs on | What happens if a check fails | A limit to plan for |
|---|---|---|---|
| CrabTrap | Your server, with PostgreSQL | Denies if its AI judge is down, by default | Doesn't check responses or WebSocket messages |
| iron-proxy | Your server or container | The AI judge denies by default if unavailable | Checks up to the first 1 MiB of a request by default. The rest still goes through |
| OneCLI | Docker or Kubernetes | An unanswered approval expires without sending the call | Self-hosting is for one person. Review session permissions before connecting an app |
| Pipelock | Linux, macOS, Windows | [Request body scanning blocks over its size limit](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/configuration.md#L715). Linux refuses launch if a required layer fails | Only routed traffic. Ordinary web page bodies get no secret scan |

**MCP gateways**

| Tool | Runs on | What happens if a check fails | A limit to plan for |
|---|---|---|---|
| agentgateway | Your server or Kubernetes | A filter rule error blocks the call. External filters block on error by default | You set tool rules and content filters separately |
| ContextForge | Python, Docker or Kubernetes | [Plugin errors can pass by default](https://github.com/IBM/mcp-context-forge/blob/336b7f350acc61550cbad85779355df455d55fa8/plugins/config.yaml#L13). An empty federation list denies cross-gateway routing | Local development settings relax outbound checks |
| Microsoft MCP Gateway | Kubernetes | Not verified | Roles govern registered resources. Check the required MCP protocol version |
| Obot | Docker or Kubernetes | [If one check errors, Obot allows by default or can block. If it can't load guardrails at all, it blocks](https://github.com/obot-platform/obot/blob/145ca3fe11dfe355f015b54177a54c5957e7e3f8/docs/docs/functionality/filters.md#guardrail-filters) | Free up to 100 users and 100 devices. Its quick Docker setup is for testing |
| Pomerium | Your server or Kubernetes | Not verified | Tool rules match names, not what's in the call |
| ToolHive | Desktop, command line, Kubernetes | An error evaluating a rule denies the request | Can't see what a server does during an allowed call |

**Hooks and libraries**

| Tool | Runs on | What happens if a check fails | A limit to plan for |
|---|---|---|---|
| DefenseClaw | Linux, macOS, Windows | Default per-user hooks warn and allow when the gateway is stopped. Strict hooks block | Check which hooks your client supports. Sandbox and proxy features need separate setup |
| HOL Guard | Your machine | Not verified across clients. Check the specific hook | Can't see shell commands on Antigravity |
| LlamaFirewall | A Python app | Not verified | One check needs a hosted service. Last package release was May 2025 |
| Microsoft Agent Governance Toolkit | An app you write | The policy engine is designed to deny on errors | Use a separate operating system sandbox for arbitrary code |
| NeMo Guardrails | A Python app or server | Claude Code and Codex let the tool run on hook error by default | Configure blocking and decide which messages and tool calls to check |
| Sondera | Your machine | Hooks block if the policy service is down. [Optional classifiers allow on error or timeout](https://github.com/sondera-ai/sondera-coding-agent-hooks/blob/4cd358afa7f3eb2611f7f4b6b18b5005997325f2/docs/configuration.md#L88-L91) | A tool name it doesn't know can pass |

OpenShell, E2B and NeMo Guardrails report anonymous usage until you turn it off.

If the agent can reach a site directly, a proxy rule alone won't stop it. Check the network rules on the machine that runs the agent.

## Scanners to use before you install

For server discovery and checks before deployment, see the [MCP security tools comparison](/learn/mcp-security-tools/).

These rows cover pre-install checks. Some products also have live hooks. A hook timeout and an unfinished scan are different events.

| Tool | Checks | If a scan can't finish | A limit to plan for |
|---|---|---|---|
| [Cisco MCP Scanner](https://github.com/cisco-ai-defense/mcp-scanner) | Tools, prompts, source and packages | Not verified | Some threats only show up in live traffic |
| [DevLab MCP Scanner](https://github.com/devlab-group/mcp-scanner) | Source, npm and PyPI packages, live servers | Says UNKNOWN | The public version trails the private one |
| [Snyk Agent Scan](https://github.com/snyk/agent-scan) | Agents, MCP servers and skills | Scan failure not verified. Live hooks allow on request error or 60-second timeout | Needs a Snyk token and sends configs to Snyk with secrets removed |

Scanning can run the commands in your MCP config. Read the config first, or scan inside a sandbox.

## Early and small projects

I used this section for projects that had under 100 GitHub stars, lacked a release or called themselves experimental when I checked. None of those signals measures security.

Watch the names. I found three projects called Gatehouse and three called SecretGate.

| Project | What it does | What happens if a check fails | A limit to plan for |
|---|---|---|---|
| [AgentCage](https://github.com/agentcage/agentcage) | Isolates an agent, filters its traffic and swaps in real keys | A failed upstream request returns an error | Calls itself experimental and not yet audited |
| [agent-egress](https://github.com/bugyal/agent-egress) (bugyal) | Allows only listed sites, per project | Not verified for a policy error | Doesn't read HTTPS. No release yet |
| [agent-egress-proxy](https://github.com/mc493/agent-egress-proxy) (mc493) | Allows only listed sites and swaps in real keys | A bad config stops it | Very new, with no outside use I could find |
| [Bollard](https://github.com/tsushanth/bollard) | Uses data sources and secret checks to restrict Docker traffic | Not verified | Can inspect plain HTTP. Encrypted content stays hidden. No release yet |
| [Dockade](https://github.com/larsvikb/dockade) | Runs Claude Code in Docker with network rules | Proxy outage not verified. Standalone mode uses container rules | No published release |
| [Gatehouse](https://github.com/bshandley/gatehouse) (bshandley) | Makes approved requests with stored credentials and can redact leaked keys | Not verified | One server only, built for a homelab |
| [Gatehouse](https://github.com/danielguillaumont/gatehouse) (danielguillaumont) | Applies rules and approvals to local MCP servers | Blocks, except when telemetry is lost | Unusual encodings can get past it |
| [Gatehouse](https://github.com/trmlabs/trm-gatehouse) (TRM Labs) | Makes approved API and database requests with keys the agent can't see | Blocks if its catalog is bad | Pre-release. Needs Vault and your own network isolation |
| [Secure Agent](https://github.com/cavi-ai/secure-agent) (Cavi) | Guards files and checks routed traffic, mostly on macOS | Its proxy allows what it can't inspect | Rules start in monitor mode, so nothing is blocked |
| [SecretGate](https://github.com/jvlabsai/secretgate) (jvlabsai) | Replaces secrets with placeholders before a model sees them | Not verified | Check client support. Hiding text alone won't authorize an API call |
| [SecretGate](https://github.com/maxgfr/secretgate) (maxgfr) | Hides secrets before the model sees them, through hooks | Continues if the agent kills or times out the hook | Can't see images or the clipboard |

I couldn't verify recent activity for the third SecretGate, from the secretgate organization.

## Free plans, credits and restricted editions

These offers include hosted plans, one-time credits and restricted local editions.

| Product | What's free | The catch |
|---|---|---|
| [Aembit](https://aembit.io/pricing/) | Starter covers 3 agents and 1 MCP gateway | Cloud controls. 5 authorization policies and 24 hours of event logs |
| [Auth0 for AI Agents](https://auth0.com/pricing) | Up to 25,000 monthly users | Hosted. Your app exchanges the token and calls the outside service |
| [Cloudflare MCP server portals](https://www.cloudflare.com/plans/zero-trust-services/) | [All customers](https://developers.cloudflare.com/changelog/post/2026-09-24-mcp-portals-ga/). Free plan covers up to 50 users | Hosted. [Logpush export](https://developers.cloudflare.com/cloudflare-one/access-controls/ai-controls/mcp-portals/#export-logs-with-logpush) requires Enterprise |
| [Composio](https://composio.dev/pricing/platform) | 100,000 calls a month | Hosted. Up to 20,000 calls on managed apps. Firewall costs extra |
| [Daytona](https://www.daytona.com/pricing) | $100 for email verification and $100 for adding a card | One-time hosted credits for personal accounts |
| [Docker Sandboxes](https://docs.docker.com/sandboxes/faq/) | Local use, including at work | Closed source, and needs a Docker account |
| [E2B cloud](https://e2b.dev/pricing) | $100 in one-time credit | Hosted. A $5 card check may apply. Usage costs extra after credits. Check eligibility for [secret injection](https://docs.e2b.dev/secrets/inject) |
| [Harden AIF](https://aif.harden.run/trust.md) | Local blocking of some secret leaks | Closed source. Calls can continue if its local service stops |
| [Infisical Agent Vault](https://infisical.com/pricing) | 5,000 requests a month, or self-hosted | Audit logs need a license when you host it yourself |
| [Modal Sandboxes](https://modal.com/pricing) | $30 in compute credit every month | Hosted. Usage above the credit is billed. Internet starts on |
| [OneCLI Cloud](https://onecli.sh/pricing) | 5,000 credits a month | Hosted. The self-hosted version is for one person |
| [Teleport Community](https://goteleport.com/docs/get-started/deploy-community/) | Self-hosted access to servers and databases | Only for companies with under 100 staff and under $10 million in revenue |

Some projects in the main tables also have paid editions or hosted services. Examples include agentgateway, E2B, HOL Guard, Obot, OneCLI, Pipelock, Pomerium and ToolHive. The [buyer's guide](/blog/best-ai-agent-security-tools-2026/) compares paid plans and usage costs.

## Who else fits

For a whole agent on Linux, also consider agentsh and [Pipelock](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/guides/sandbox.md). Pipelock's best-effort setting can allow direct network access. On Mac and Linux, microsandbox can run a coding agent in a virtual machine. On a Mac, Pipelock restricts only the local MCP servers it launches in a sandbox. It [doesn't automatically route their traffic through the proxy](https://github.com/pipelab-org/pipelock/blob/v3.9.0/internal/cli/runtime/mcp_sandbox_bridge.go#L98-L103). Obot and ToolHive can isolate the servers they run while the agent stays on your computer.

**Running your own proxy.** Check what the free edition covers. OneCLI's self-hosted edition is for one person. Pipelock Community has [one default security profile](/pricing/). Compare [which traffic each open-source firewall sees](/learn/open-source-ai-firewall/).

**Approving actions.** For local commands, also check agentsh and nono. Microsoft's Agent Governance Toolkit checks actions in an app you write. For shared MCP access, Microsoft MCP Gateway and Pomerium can limit who gets access to a resource. Check whether you need a rule for the tool itself or its arguments.

## Try it before you trust it

Start with [iron-proxy](https://github.com/paradigmxyz/iron-proxy#readme) if the proxy should supply a key, [nono](https://github.com/nolabs-ai/nono#readme) for a local sandbox or [Pipelock](/install/) to check outgoing requests for exposed secrets.

1. Try two tools on the same disposable project. Download a dependency from a test server you control. Check that the build succeeds.
2. For a leak filter, use a fake key that matches a rule. For a broker, put the test key only in the broker and check what your test server receives.
3. For a sandbox, put a harmless file outside the allowed project and check that the agent can't read it.
4. For an [egress proxy](/learn/ai-egress-proxy/), confirm your network rules also cover direct connections. If you need to inspect HTTPS bodies, check how the client trusts the proxy.
5. In the test setup, check whether a failed inspection stops the action or lets it through.
6. Keep the record of one allowed action and one refusal. Try a day of normal work and count false alarms before you keep the settings.

For an outside opinion, Kudelski Security [tried four sandboxes hands-on](https://kudelskisecurity.com/research/sandboxing-coding-agents) in November 2026: nono, Docker Sandboxes, microsandbox and OpenShell. They say it wasn't a security audit and they didn't attempt escapes.

## How I picked

A tool in the main comparison had to be free to run yourself, made for agent or MCP security, and documented in public. It also needed a release or commit in the last six months.

Skip these for a new setup. Docker archived its open-source MCP Gateway on December 17, 2026. The standalone Infisical agent-vault repo now points new users to the version inside Infisical.

If I got your project wrong or missed it, use the [contact form](/contact/). Include a link to the docs.
