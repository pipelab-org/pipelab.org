---
title: "AI Agent Security Tools Compared by Use Case and Cost"
linkTitle: "AI Agent Security Tools Compared"
seoTitle: "AI Agent Security Tools Compared for 2027"
description: "Compare 31 AI agent security tools for 2027 by price, self-hosting, network access and tool permissions. See what happens when checks fail."
summary: "Choose between a sandbox, an egress proxy, a credential broker and an MCP gateway. Compare costs and ask for evidence before buying."
date: 2026-04-12
author: Josh Waldrep
tags:
- ai-security
- agent-security
- mcp-security
- pipelock
blog_cat: comparisons
disable_cta: true
lastmod: '2026-12-28'
---

Your support agent needs to look up an order. Should it also be able to upload a customer list to the same service? A site allowlist alone can't tell those requests apart. A tool policy can refuse the upload. An egress proxy that can read the outgoing data can block sensitive fields it recognizes.

Start with the action you need to stop. This guide covers **31 AI agent security tools**. If the agent runs code, check what the process can reach. Already have a shortlist? Compare [self-hosting and failure behavior](#self-hosting-and-failure-behavior) and [prices](#ai-agent-security-tool-pricing), then [run a small trial](#run-a-small-trial).

I build Pipelock, one of the products here. Nobody paid to be listed. I compared public docs and code. I didn't run the other products.

Only want tools you can run yourself for free? The [free and open-source guide](/learn/ai-agent-security-tools/) covers more of them, including small projects.

An agent can use the Model Context Protocol (MCP) to call a tool on a server, for example to look up an order.

Sources checked in December 2026. Pipelock examples use the released [v3.9.0](https://github.com/pipelab-org/pipelock/releases/tag/v3.9.0).

## Which AI agent security tool fits your use case?

| Your situation | Where to start | What to check |
|---|---|---|
| Confine a coding agent on both Mac and Linux | Docker Sandboxes, nono or OpenShell | Check shared project files and which sites the agent can reach. Linux has more options below. |
| Limit sites without moving the agent | iron-proxy, nono or Pipelock | nono has a [standalone proxy](https://github.com/nolabs-ai/nono/blob/d51bd46bab3f1970b79caa21f3563ba2ec71da08/docs/cli/features/networking.mdx). For all of these, block direct connections too. |
| Check outgoing data for leaks | NeMo Guardrails, Obot or Pipelock | Compare model inputs, MCP messages and network traffic. Test the kind of data you handle. |
| Review what happened after a run | nono, Obot or Pipelock | [Compare the records](#what-can-you-verify-after-a-run) for a session, a filter check and an individual decision. |
| Restrict an MCP tool by name or arguments | [iron-proxy](https://github.com/paradigmxyz/iron-proxy/blob/423f9477d24eb7adb5222681644e5a6115daa033/README.md#L730-L732) or [Pipelock](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/guides/tool-policy.md) | Allow a lookup and deny an upload on the same server. Both calls must go through the proxy. |
| Decide who can call an MCP tool | agentgateway, Obot, Runlayer or ToolHive | Check that one person can read a record while another can edit it. |
| Run untrusted code in the cloud | Cloudflare Sandbox, Daytona, E2B or Modal Sandboxes | Compare outbound access and the cost of an idle session. |
| Give an agent access to infrastructure | Infisical Agent Vault or Teleport | Check which servers, databases and protocols each supports before choosing. |
| Use an outside app without sharing its token | Aembit, Composio, OneCLI or Pomerium | Match the app and login method. With Auth0 your own backend still makes the call. |
| Run the controls on your own servers | iron-proxy, OpenShell, Pipelock or ToolHive | Compare who hosts the policy service, who can change the rules and where logs go. |
| Use a provider you already pay | AWS AgentCore, Cloudflare MCP server portals, Microsoft Agent 365 or Okta for AI Agents | Check which clients and tools your plan covers. A provider account alone might be insufficient. |

Each row gives up to four examples in alphabetical order. See [who else fits](#who-else-fits) for alternatives. A product can cover several jobs.

## Agent isolation, network access and tool permissions

**Yes** means the product has a built-in control for the job. You may have to turn it on. **Partial** names a narrower use, a separate service or code you supply. **No** means the maker rules it out or the implementation for this edition puts it outside the product. **Not verified** means I couldn't establish either answer from public sources. A routing rule alone doesn't count as a content check.

**Isolation** confines an agent, its code or a tool server. An in-app policy alone doesn't isolate the process. **Destinations** covers the hosts it can reach. A gateway that restricts only its own routes can't stop an agent from connecting directly. **Tool or command rules** decide which actions can run.

| Product | Isolation | Destinations | Tool or command rules |
|---|---|---|---|
| [Aembit](https://docs.aembit.io/user-guide/deploy-install/mcp-identity-gateway/concepts-mcp-gateway/) | No | [Partial (MCP servers)](https://docs.aembit.io/user-guide/deploy-install/mcp-identity-gateway/concepts-mcp-gateway/) | [Yes](https://docs.aembit.io/user-guide/access-policies/mcp-identity-gateway/content-security-mcp-gateway/) |
| [agentgateway](https://github.com/agentgateway/agentgateway) | No | Partial (gateway routes) | Yes |
| [Auth0 for AI Agents](https://auth0.com/ai/docs/overview) | No | No | [Partial (app approval)](https://auth0.com/ai/docs/overview) |
| [AWS AgentCore](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/what-is-bedrock-agentcore.html) | [Yes](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/what-is-bedrock-agentcore.html) | [Partial (Strands Box in a private network)](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/agentcore-vpc.html) | [Yes](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy.html) |
| [BeyondTrust AI Agent Security](https://docs.beyondtrust.com/bt-docs/docs/ai-agent-security) | No | [Partial (supported agents)](https://docs.beyondtrust.com/bt-docs/docs/policies) | [Partial (agent and OS)](https://docs.beyondtrust.com/bt-docs/docs/ai-agent-security) |
| [Cloudflare MCP server portals](https://developers.cloudflare.com/cloudflare-one/access-controls/ai-controls/mcp-portals/) | [Partial (Code Mode scripts)](https://developers.cloudflare.com/cloudflare-one/access-controls/ai-controls/mcp-portals/) | [Partial (registered servers)](https://developers.cloudflare.com/cloudflare-one/access-controls/ai-controls/mcp-portals/) | [Yes](https://developers.cloudflare.com/cloudflare-one/access-controls/ai-controls/mcp-portals/) |
| [Cloudflare Sandbox](https://developers.cloudflare.com/sandbox/concepts/security/) | [Yes](https://developers.cloudflare.com/sandbox/concepts/security/) | [Partial (Worker code)](https://developers.cloudflare.com/sandbox/concepts/security/) | No |
| [Composio](https://docs.composio.dev/docs/governance/action-permissions) | [Partial (remote sandbox)](https://docs.composio.dev/docs/sandbox/remote) | [Partial (toolkit domains)](https://docs.composio.dev/docs/governance/action-permissions) | [Partial (sessions only)](https://docs.composio.dev/docs/governance/action-permissions) |
| [Daytona](https://www.daytona.com/docs/sandboxes) | [Yes](https://www.daytona.com/docs/sandboxes) | [Yes](https://www.daytona.com/docs/network-limits) | No |
| [DefenseClaw](https://github.com/cisco-ai-defense/defenseclaw) (Cisco) | Partial (sandbox backend) | Partial (managed runs) | Yes |
| [Docker Sandboxes](https://docs.docker.com/sandboxes/architecture/) | [Yes](https://docs.docker.com/sandboxes/architecture/) | [Yes](https://docs.docker.com/sandboxes/security/) | [Partial (managed MCP)](https://docs.docker.com/ai-governance/organization/policies/mcp/) |
| [E2B](https://docs.e2b.dev/network/internet-access) | Yes | Yes | Not verified |
| [GitHub Copilot agent firewall](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-the-firewall) | No | [Partial (selected processes)](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-the-firewall) | No |
| [Infisical Agent Vault](https://infisical.com/docs/documentation/platform/agent-vault/overview) | No | [Partial (service routes)](https://infisical.com/docs/documentation/platform/agent-vault/overview) | [Partial (your hook)](https://infisical.com/docs/documentation/platform/agent-vault/hooks) |
| [iron-proxy](https://github.com/paradigmxyz/iron-proxy) | No | Yes | Yes |
| [Kong AI Gateway](https://developer.konghq.com/ai-gateway/) | No | [Partial (gateway routes)](https://developer.konghq.com/ai-gateway/) | [Partial (MCP plugin)](https://developer.konghq.com/plugins/ai-mcp-proxy/) |
| [Kubernetes Agent Sandbox](https://github.com/kubernetes-sigs/agent-sandbox) | Partial (add a runtime) | Partial (cluster policy) | No |
| [Microsoft Agent 365](https://learn.microsoft.com/en-us/microsoft-agent-365/overview) | No | [Partial (Copilot Studio)](https://learn.microsoft.com/en-us/entra/global-secure-access/how-to-secure-web-ai-gateway-agents) | [Partial (Defender)](https://learn.microsoft.com/en-us/office365/servicedescriptions/microsoft-agent-365/microsoft-agent-365) |
| [Modal Sandboxes](https://modal.com/docs/guide/outbound-policies) | [Yes](https://modal.com/docs/guide/sandboxes) | [Yes](https://modal.com/docs/guide/outbound-policies) | No |
| [NeMo Guardrails](https://github.com/NVIDIA-NeMo/Guardrails) (NVIDIA) | No | No | Partial (app integration) |
| [nono](https://github.com/nolabs-ai/nono) | Yes | Yes | Yes |
| [Obot](https://github.com/obot-platform/obot) | Partial (MCP servers) | Partial (pod policies) | Yes |
| [Okta for AI Agents](https://developer.okta.com/docs/concepts/agent-gateway/) | No | [Partial (remote MCP)](https://developer.okta.com/docs/concepts/agent-gateway/) | [Yes](https://developer.okta.com/docs/concepts/agent-gateway/) |
| [OneCLI](https://onecli.sh) | No | Partial (proxied hosts) | Yes |
| [OpenShell](https://github.com/ai-openshell/openshell) | Yes | Yes | Partial (which programs can connect) |
| [Pipelock](/pipelock/) | [Partial (Linux agent, local Mac MCP servers)](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/configuration.md#L4054-L4062) | Yes | Yes |
| [Pomerium](https://www.pomerium.com/docs/capabilities/mcp) | No | Partial (proxy routes) | Yes |
| [Prisma AIRS](https://docs.paloaltonetworks.com/prisma-airs/ai-gateway/ai-gateway-overview) (Palo Alto Networks) | Not verified | [Partial (AI endpoints)](https://docs.paloaltonetworks.com/prisma-airs/ai-gateway/ai-gateway-policies-profiles) | [Partial (registered tools)](https://docs.paloaltonetworks.com/prisma-airs/ai-gateway/ai-gateway-overview) |
| [Runlayer](https://docs.runlayer.com/deployment/overview) | [Partial (AWS runtime)](https://docs.runlayer.com/deployment/egress-requirements) | [Partial (managed MCP)](https://docs.runlayer.com/shadow-ai/enforce/policy) | [Yes](https://docs.runlayer.com/platform-policies) |
| [Teleport](https://goteleport.com/docs/enroll-resources/mcp-access/) | [Partial (hosted Beams)](https://www.beams.run/pricing/) | [Partial (proxy routes)](https://goteleport.com/docs/agentic-identity-framework/) | [Yes](https://goteleport.com/docs/enroll-resources/mcp-access/getting-started/) |
| [ToolHive](https://github.com/stacklok/toolhive) (Stacklok) | Partial (MCP servers) | Partial (server network) | Yes |

## Leak filters and credential brokers

A **credential broker** uses the real key or token for the agent. A **leak filter** can block or remove sensitive data the agent already has. You may need both. A broker can still make an unwanted call, and a filter for personal information (PII) can miss an API key.

Look for the direction and type of traffic each filter covers. I counted blocking or removal on outgoing requests. A warning or a redacted log alone doesn't qualify.

| Product | Leak filter | Credential broker |
|---|---|---|
| Aembit | Not verified | [Yes](https://docs.aembit.io/user-guide/deploy-install/mcp-identity-gateway/concepts-mcp-gateway/) |
| agentgateway | Partial (custom filters) | Yes |
| Auth0 for AI Agents | No | [Partial (your backend calls)](https://auth0.com/ai/docs/intro/call-third-party-apis-on-users-behalf) |
| AWS AgentCore | [Partial (guardrail service)](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy-guardrails-in-policies.html) | [Yes](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/gateway-outbound-auth.html) |
| BeyondTrust AI Agent Security | Not verified | No |
| Cloudflare MCP server portals | [Partial (Gateway data loss prevention)](https://developers.cloudflare.com/cloudflare-one/access-controls/ai-controls/mcp-portals/) | [Yes](https://developers.cloudflare.com/cloudflare-one/access-controls/ai-controls/mcp-portals/) |
| Cloudflare Sandbox | Not verified | [Partial (Worker or federation)](https://developers.cloudflare.com/sandbox/network/call-an-authenticated-api/) |
| Composio | [Partial (paid experimental rules)](https://docs.composio.dev/docs/firewall) | [Yes](https://docs.composio.dev/docs/authentication/managed-auth-for-custom-tools) |
| Daytona | No | [Partial (matching HTTPS)](https://www.daytona.com/docs/secrets) |
| DefenseClaw | Partial (egress checks) | Partial (Substrate proxy) |
| Docker Sandboxes | No | [Yes](https://docs.docker.com/sandboxes/architecture/) |
| E2B | Not verified | [Partial (cloud HTTPS)](https://docs.e2b.dev/secrets/inject) |
| GitHub Copilot agent firewall | No | No |
| Infisical Agent Vault | No | [Yes](https://infisical.com/docs/documentation/platform/agent-vault/overview) |
| iron-proxy | Partial (custom judge policy) | Yes |
| Kong AI Gateway | [Partial (external PII service)](https://developer.konghq.com/ai-gateway/policies/ai-sanitizer/) | [Partial (provider plugins)](https://developer.konghq.com/ai-gateway/) |
| Kubernetes Agent Sandbox | No | No |
| Microsoft Agent 365 | [Partial (Purview channels)](https://learn.microsoft.com/en-us/purview/ai-agent-365) | Not verified |
| Modal Sandboxes | No | [Partial (matching HTTPS)](https://modal.com/docs/guide/outbound-policies) |
| NeMo Guardrails | [Yes](https://github.com/NVIDIA-NeMo/Guardrails/blob/7b101d48becbc26fcd3c43a886200bc418e8a09c/docs/configure-rails/guardrail-catalog/community/presidio.mdx#setup) | No |
| nono | Not verified | Yes |
| Obot | [Yes](https://github.com/obot-platform/obot/blob/145ca3fe11dfe355f015b54177a54c5957e7e3f8/docs/docs/functionality/filters.md#guardrail-filters) | Yes |
| Okta for AI Agents | No | [Partial (OAuth only)](https://developer.okta.com/docs/concepts/agent-gateway/) |
| OneCLI | Not verified | Yes |
| OpenShell | Partial (inspection add-on) | Yes |
| Pipelock | [Yes](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/configuration.md) | [No](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/compliance/owasp-mcp-top10.md#L51) |
| Pomerium | Not verified | Yes |
| Prisma AIRS | [Partial (AI traffic)](https://docs.paloaltonetworks.com/prisma-airs/ai-gateway/ai-gateway-policies-profiles) | [Partial (model providers)](https://docs.paloaltonetworks.com/prisma-airs/ai-gateway/ai-gateway-security-keys) |
| Runlayer | [Partial (MCP arguments)](https://docs.runlayer.com/runlayer-toolguard) | [Partial (select providers)](https://docs.runlayer.com/oauth-broker) |
| Teleport | Not verified | [Yes](https://www.beams.run/) |
| ToolHive | Not verified | Yes |

[E2B Cloud](https://docs.e2b.dev/secrets/inject) can add a key to matching HTTPS requests. The [self-hosted runtime](https://github.com/e2b-dev/runtime/blob/b05a2361bf1c1a86dad952badb7c6d638fc0b767/packages/orchestrator/main.go#L54-L68) uses a [TCP firewall](https://github.com/e2b-dev/runtime/blob/b05a2361bf1c1a86dad952badb7c6d638fc0b767/packages/orchestrator/pkg/tcpfirewall/handlers.go) that checks destinations without adding keys.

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

Which messages reach the scanner? Can your app or gateway stop the action? I included products that use a model or classification service to flag injected instructions or jailbreaks and let the app or gateway block them. I left out checks being phased out, alerts alone and tools that rely only on matching patterns. I didn't measure accuracy.

| Product | What to check before relying on it |
|---|---|
| [agentgateway](https://github.com/agentgateway/agentgateway/blob/86fef7a4034564027111ff532c3616bde0888550/schema/config.md#L8376) | The Azure Content Safety jailbreak check covers requests. It requires a configured service. |
| [AWS AgentCore](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy-guardrails-in-policies.html) | Configure a guardrail service on the gateway and use enforcement mode. |
| [Composio](https://docs.composio.dev/docs/hooks/prompt-injection-detection) | The experimental scan covers session tool results and costs extra. |
| [DefenseClaw](https://github.com/cisco-ai-defense/defenseclaw/blob/a08f8240c8a02772ce6b6f24e669af241f1ac546/CHANGELOG.md#L315) | On Copilot, Hermes, Amp and Kiro 2.x, hooks can log a flagged tool result but can't block it. |
| [Kong AI Gateway](https://developer.konghq.com/ai-gateway/policies/ai-semantic-prompt-guard/) | Configure an embedding service and the messages the guard should read. |
| [NeMo Guardrails](https://github.com/NVIDIA-NeMo/Guardrails/blob/7b101d48becbc26fcd3c43a886200bc418e8a09c/docs/about/overview.mdx) | Choose which messages your app sends through a model check and how it handles a refusal. |
| [Obot](https://github.com/obot-platform/obot/blob/145ca3fe11dfe355f015b54177a54c5957e7e3f8/docs/docs/functionality/guardrails.md#L40) | Connect a scanner such as Azure Prompt Shields. Decide what to do if the service fails. |
| [Prisma AIRS](https://docs.paloaltonetworks.com/prisma-airs/ai-gateway/ai-gateway-policies-profiles) | Check whether the gateway sees the relevant request or response. |
| [Runlayer](https://docs.runlayer.com/runlayer-toolguard) | Check supported hooks and MCP coverage. Switch alerts to blocking when needed. |

Try a routine message that quotes an instruction. Check for false alarms as well as missed cases. Keep limits on destinations and tool calls in place even if a message passes.

## Self-hosting and failure behavior

**Yes** means you can run the core product and its controls yourself. **Partial** means a local component still needs a vendor service or account. **No** means the service is hosted. A self-hosted option can still require a license or lack a cloud feature.

Each failure example covers the named check only. If a row only covers startup or a policy decision, I couldn't verify what happens in a wider outage. **Not verified** means I couldn't confirm what happens.

| Product | Self-hosted controls? | What happens if a check fails | A limit to plan for |
|---|---|---|---|
| Aembit | [Partial. Local gateway, cloud controls](https://docs.aembit.io/get-started/security-posture/architecture/) | [Inspection errors and timeouts pass by default. You can block instead](https://docs.aembit.io/user-guide/access-policies/content-security/crowdstrike-aidr/) | Check which credential types the upstream server accepts |
| agentgateway | Yes | A filter rule error blocks the call. External filters block on error by default | You set tool rules and content filters separately |
| Auth0 for AI Agents | No | Not verified | Your app exchanges the token and calls the outside service |
| AWS AgentCore | No. AWS only | [Guardrail evaluation errors deny](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy-guardrails-in-policies.html) in enforcement mode | Tool rules cover only calls that use its gateway |
| BeyondTrust AI Agent Security | [Partial. Local enforcement, cloud console](https://docs.beyondtrust.com/bt-docs/docs/ai-agent-security) | Not verified for outages | Which actions it can block depends on the agent and operating system |
| Cloudflare MCP server portals | No | [After 60 seconds without a tool response, the portal returns an error](https://developers.cloudflare.com/cloudflare-one/access-controls/ai-controls/mcp-portals/) | Remote servers only, and a direct address can bypass it |
| Cloudflare Sandbox | No | Not verified for outages | Containers start offline. You write the code that decides what gets out |
| Composio | [Partial. Composio runs it in your cloud account on Enterprise](https://docs.composio.dev/docs/deployment/byoc) | Not verified | Direct execution can skip session rules. Firewall checks are experimental and paid |
| Daytona | [Partial. Enterprise can run compute, Daytona runs the controls](https://www.daytona.com/pricing) | [Unsupported response encoding during secret removal returns HTTP 502](https://www.daytona.com/docs/secrets) | [Outbound access starts open. Configure a site or address list to restrict it](https://www.daytona.com/docs/network-limits) |
| DefenseClaw | Yes | Default per-user hooks warn and allow when the gateway is stopped. Strict hooks block | Check which hooks your client supports. Sandbox and proxy features need separate setup |
| Docker Sandboxes | [Partial. Runs locally, needs a Docker account](https://docs.docker.com/sandboxes/) | [Managed MCP approval errors deny](https://docs.docker.com/ai-governance/organization/policies/mcp/) | Project files are shared with your computer, so a changed git hook can run there later |
| E2B | Yes, Embed on Linux. Cloud key injection excluded | Not verified for outages | Internet access starts enabled. Check which edition supplies each feature |
| GitHub Copilot agent firewall | No | Not verified | Core GitHub hosts stay allowed. Covers agent Bash processes and built-in Playwright in cloud sandboxes |
| Infisical Agent Vault | Yes. Audit logs need a license | [A failed hook stops the call. HTTP clients get 503](https://infisical.com/docs/documentation/platform/agent-vault/hooks) | Keep the agent-to-proxy connection inside a trusted network |
| iron-proxy | Yes | The AI judge denies by default if unavailable | Checks up to the first 1 MiB of a request by default. The rest still goes through |
| Kong AI Gateway | Yes, with an Enterprise license | [At the scan limit, Semantic Prompt Guard stops only with stop_on_error. Otherwise the rest goes unchecked](https://developer.konghq.com/ai-gateway/policies/ai-semantic-prompt-guard/) | Its MCP plugin can't share a route with its other AI plugins |
| Kubernetes Agent Sandbox | Yes | Not verified. Check your isolation runtime | It does no isolation itself. You add gVisor or Kata |
| Microsoft Agent 365 | No | Not verified for outages | [Network controls](https://learn.microsoft.com/en-us/entra/global-secure-access/how-to-secure-web-ai-gateway-agents) cover supported Copilot Studio tools |
| Modal Sandboxes | No | Not verified | Internet starts on |
| NeMo Guardrails | Yes | Claude Code and Codex let the tool run on hook error by default | Configure blocking and decide which messages and tool calls to check |
| nono | Yes | An unanswered network approval is refused | Internet starts on. On Windows (WSL2), limiting sites needs a weaker mode |
| Obot | Yes. Free for up to 100 users and 100 devices | [If one check errors, Obot allows by default or can block. If it can't load guardrails at all, it blocks](https://github.com/obot-platform/obot/blob/145ca3fe11dfe355f015b54177a54c5957e7e3f8/docs/docs/functionality/filters.md#guardrail-filters) | Use Kubernetes for a team. The quick Docker setup is for testing |
| Okta for AI Agents | No | Not verified for outages | Remote MCP servers only |
| OneCLI | Yes, for one person | An unanswered approval expires without sending the call | Self-hosting is for one person. Review session permissions before connecting an app |
| OpenShell | Yes | Freezes if it loses its supervisor. Stops if recovery times out | Macs need Apple silicon. Windows support through WSL2 is experimental |
| Pipelock | Yes | [Request body scanning blocks over its size limit](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/configuration.md#L715). Linux refuses launch if a required layer fails | Only routed traffic. Ordinary web page bodies get no secret scan |
| Pomerium | Yes. The managed control plane is optional | Not verified | Tool rules match names, not what's in the call |
| Prisma AIRS | [Partial. Managed from Palo Alto's cloud](https://docs.paloaltonetworks.com/prisma-airs/ai-gateway/ai-gateway-overview/ai-gateway-deployment-models) | Not verified for outages | Coding-agent hooks and the inline gateway cover different traffic |
| Runlayer | [Partial. Runs in your cloud but needs external services](https://docs.runlayer.com/deployment/egress-requirements) | [Prompt Guard allows on error or timeout. Tool scoring has separate settings](https://docs.runlayer.com/runlayer-toolguard) | The [OAuth broker](https://docs.runlayer.com/oauth-broker) supports selected vendors |
| Teleport | Yes for the cluster. Beams runs in the cloud | Not verified | Beams, the part that isolates agents, runs in Teleport's cloud |
| ToolHive | Yes | An error evaluating a rule denies the request | Can't see what a server does during an allowed call |

Running it yourself doesn't always mean nothing is sent home. OpenShell, E2B and NeMo Guardrails report anonymous usage until you turn it off.

If the agent can reach a site directly, a proxy rule alone won't stop it. Check the network rules on the machine that runs the agent.

## AI agent security tool pricing

These are US prices in dollars from the public pages I could check in December 2026. **Not verified** means I couldn't confirm that price or plan. Trials and one-time credits run out. Check the linked terms before you budget.

| Product | Free use, trial or credit | Paid plans and usage |
|---|---|---|
| [Aembit](https://aembit.io/pricing/) | Starter covers 3 agents, 1 MCP gateway and 5 policies | Teams $20 per agent per month. Enterprise by quote |
| [agentgateway](https://www.solo.io/products/agentgateway) | Open source, self-hosted | Solo Enterprise. Ask for pricing |
| [Auth0 for AI Agents](https://auth0.com/pricing) | Hosted, up to 25,000 monthly users | Depends on user count |
| [AWS AgentCore](https://aws.amazon.com/bedrock/agentcore/pricing/) | New customer credits may apply. Registry has free quotas | $0.005 per 1,000 gateway tool calls and $0.000025 per policy request. Guardrails cost extra |
| [BeyondTrust AI Agent Security](https://www.beyondtrust.com/pricing-request) | Not verified | Request a quote |
| [Cloudflare MCP server portals](https://www.cloudflare.com/plans/zero-trust-services/) | [All customers](https://developers.cloudflare.com/changelog/post/2026-09-24-mcp-portals-ga/). Free plan covers up to 50 users | [Logpush export](https://developers.cloudflare.com/cloudflare-one/access-controls/ai-controls/mcp-portals/#export-logs-with-logpush) requires Enterprise. Portal rate not verified |
| [Cloudflare Sandbox](https://developers.cloudflare.com/containers/platform/pricing/) | No free production Containers plan | Workers Paid starts at $5/month plus usage above allowances |
| [Composio](https://composio.dev/pricing/platform) | Hosted. 100,000 calls a month, up to 20,000 on managed apps | $29 a month with $29 in usage credit |
| [Daytona](https://www.daytona.com/pricing) | Personal accounts get $100 for email verification and $100 for adding a card | Metered CPU, memory and storage |
| DefenseClaw | Open source, self-hosted | Paid pricing not verified |
| [Docker Sandboxes](https://www.docker.com/pricing/) | Local use with an account. Cloud includes $50 in starting credit | Cloud CPU from $0.07 per vCPU-hour |
| [E2B](https://e2b.dev/pricing) | Open source, self-hosted. Cloud has $100 in one-time credit and may require a $5 card check | Hobby charges for use after credits. Pro costs $150/month plus usage |
| [GitHub Copilot agent firewall](https://github.com/features/copilot/plans) | Not verified | Eligible Copilot plans not verified |
| [Infisical Agent Vault](https://infisical.com/pricing) | Self-hosted or 5,000 hosted requests a month | $1 per 10,000 credentialed requests above the allowance |
| iron-proxy | Open source, self-hosted | Paid pricing not verified |
| [Kong AI Gateway](https://konghq.com/pricing) | Hosted trial | Managed from $25/month plus usage. Self-hosted Enterprise by quote |
| Kubernetes Agent Sandbox | Open source, self-hosted | Paid pricing not verified |
| [Microsoft Agent 365](https://www.microsoft.com/en-us/microsoft-agent-365) | No free tier listed | $15 per user a month, billed yearly |
| [Modal Sandboxes](https://modal.com/pricing) | $30 in compute credit every month | By use. Team plan is $250 a month with $100 in compute credit |
| NeMo Guardrails | Open source, self-hosted | Paid pricing not verified |
| nono | Open source, self-hosted | Paid pricing not verified |
| [Obot](https://docs.obot.ai/enterprise/overview/) | Open source, self-hosted, up to 100 users and 100 devices. Hosted trial for 30 days | [Cloud from $199/month for 10 users](https://obot.ai/pricing/). Enterprise by quote |
| [Okta for AI Agents](https://www.okta.com/pricing/) | Not verified | Not verified for Agent Gateway |
| [OneCLI](https://onecli.sh/pricing) | Self-hosted for one person, or 5,000 cloud credits a month | $20 a month, including 50,000 credits |
| OpenShell | Open source, self-hosted | Paid pricing not verified |
| [Pipelock](https://pipelab.org/pricing/) | Open source, self-hosted, one policy profile | Pro $99/month standard for multiple named profiles. [Limited promotional pricing of $49/month](https://pipelab.org/pricing/) |
| [Pomerium](https://www.pomerium.com/pricing) | Open source, self-hosted | $9 per user a month with a managed control plane. Custom Enterprise pricing |
| [Prisma AIRS](https://docs.paloaltonetworks.com/prisma-airs/activation-and-onboarding/license-ai-gateway) | Not verified | AI Gateway bills by token volume using credits. Ask for a quote |
| [Runlayer](https://www.runlayer.com/legal/trial-terms) | Evaluation by agreement. Check fees and duration in the order | Not verified |
| [Teleport](https://goteleport.com/pricing/) | Community for companies below 100 staff and $10 million annual revenue | Core price not verified. [Beams](https://www.beams.run/pricing/) costs $150/month for 150 hours |
| ToolHive | Open source, self-hosted | Stacklok Enterprise price not verified |

Ask each supplier to price the same month. For example, ten agents making 200 calls each per workday make 40,000 calls in 20 days. A bill based on users, tokens or sandbox hours needs those counts too. Include idle time, log storage and staff time for a self-hosted deployment.

## Who else fits

For a whole agent on Linux, also consider [Pipelock](https://github.com/pipelab-org/pipelock/blob/v3.9.0/docs/guides/sandbox.md). Its best-effort network setting can let traffic go direct. On a Mac, Pipelock restricts only the local MCP servers it launches in a sandbox. It [doesn't automatically route their traffic through the proxy](https://github.com/pipelab-org/pipelock/blob/v3.9.0/internal/cli/runtime/mcp_sandbox_bridge.go#L98-L103). Obot and ToolHive can isolate the servers they run while the agent stays on your computer.

**Self-hosted controls.** Look for Yes in the [deployment table](#self-hosting-and-failure-behavior) if your team needs to run the controls itself. A gateway in your network can still rely on a vendor to make a decision.

**Matching the deployment.** GitHub's firewall covers selected Copilot processes. If you already run code on AWS, check AgentCore. For your own cluster, Kubernetes Agent Sandbox needs an isolation runtime such as Kata or gVisor. For MCP access, compare Aembit, AWS AgentCore, Cloudflare MCP server portals, Kong, Okta, Pomerium and Teleport against the user and tool rules you need.

## Products I left out

- **Docs need a login:** Backslash Security, Nightfall AI, Obsidian Security, Silverfort and Zenity. They may do the job well. Ask for access to the docs before a sales call.
- **Not enough public technical detail:** CrowdStrike Falcon Guardian, Enkrypt AI, ForceEquals, Reco, SentinelOne's Prompt Security and Wald.
- **Worth a look if they match your setup:** LiteLLM is mostly a model router and also has an MCP gateway. Mintive is a hosted MCP gateway. Lakera Guard is a screening service your own code has to call.
- **Ending:** Docker archived its open-source MCP Gateway on December 17, 2026. Coder is phasing out its Agent Firewall.
- Promptfoo tests agents before you ship. This guide compares controls used while an agent runs.

## Questions to ask on a sales call

If you're buying an agent firewall, bring this [evaluation checklist](/agent-firewall-checklist/) and ask for a demonstration on your deployment.

1. Can you show me what happens when your service is down and the agent keeps working?
2. Can the agent go around you? What setup prevents that?
3. Which of my agents can you block, and which can you only watch?
4. What leaves my network, and how long do you keep it?
5. What will I pay with ten agents, and with a hundred?

## Run a small trial

Give two vendors the same test ticket and a fake customer record. Allow an order lookup and refuse a bulk upload. Use the same approved destination for both. Check what arrived there and what each product recorded. Ask someone who missed the demo to explain the refusal from that record.

If the product needs a policy service, repeat the test with that service unavailable. Record whether ordinary work continues, whether the upload gets through and who receives an alert. If you need a signed decision, ask for a file you can verify outside the dashboard. For a self-hosted example, [record and verify a Pipelock receipt on Ubuntu](/learn/record-verify-receipts/). The walkthrough includes installation.

Compare false alarms, the time to review a refusal and the cost of keeping each setup running.

The [free guide's trial checklist](/learn/ai-agent-security-tools/#try-it-before-you-trust-it) has more checks for a local setup.

## How I picked

A product had to have a release, commit or dated doc in the last six months. Agent or MCP security had to be something the maker says it's for. I also had to be able to read its technical docs without an account.

If I got something wrong, or your docs are public now, use the [contact form](/contact/).
