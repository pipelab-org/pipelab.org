---
title: "AI Agent Security Guides, Standards, and MCP Security"
linkTitle: "AI Security Guides"
subtitle: "Agent security concepts explained."
description: "Practical guides and open standards for AI-agent security, including MCP defense, evidence verification, compliance, and secure agent setup."
lastmod: 2026-04-26
hide_list: true
og_image: "https://pipelab.org/images/og/og-learn.png"
---

AI agents introduce security problems traditional tools were not built for. These guides explain the threats, the defenses, and where the gaps are. Each article maps to a category (IDE setup, MCP security, prompt injection, compliance, operator features, concepts) and a depth level (intro, deep dive, reference).

Use the filter and search at the top of the page to narrow the list, or jump straight in:

- [Start with Claude Code](/learn/claude-code-hooks/)
- [Agent Firewall Guide](/agent-firewall/)

## All guides

### Tested recipes

These free recipes start on Ubuntu 24.04 with curl and tar. Each uses Pipelock v3.7.1 and includes commands, observed results and evidence limits.

- [Block a secret with signed community rules](/learn/block-community-secret/)
- [Block synthetic patient data](/learn/block-synthetic-patient-data/)
- [Block a poisoned MCP tool description](/learn/block-poisoned-mcp-tool/)
- [Record signed receipts and verify them offline](/learn/record-verify-receipts/)

### IDE Setup

- [Claude Code Security](/learn/claude-code-security/)
- [Claude Code Hooks](/learn/claude-code-hooks/)
- [Cursor AI Security](/learn/cursor-integration/)
- [VS Code MCP Security](/learn/vscode-integration/)
- [JetBrains MCP Security](/learn/jetbrains-integration/)
- [Continue.dev MCP Security](/learn/continue/)
- [Zed MCP Security](/learn/zed-integration/)

### MCP Security

- [MCP Security](/learn/mcp-security/)
- [MCP Vulnerabilities](/learn/mcp-vulnerabilities/)
- [MCP Tool Poisoning Defense](/learn/mcp-tool-poisoning/)
- [MCP Proxy](/learn/mcp-proxy/)
- [MCP Gateway: Open Source Security Comparison](/learn/mcp-gateway/)
- [MCP Authorization](/learn/mcp-authorization/)
- [MCP Security Tools](/learn/mcp-security-tools/)
- [What Is MCP?](/learn/what-is-mcp/)
- [Shadow MCP](/learn/shadow-mcp/)

### Prompt Injection

- [Prompt Injection Prevention](/learn/prompt-injection-network-defense/)
- [LLM Prompt Injection](/learn/llm-prompt-injection/)
- [Prompt Injection Detection](/learn/prompt-injection-detection/)
- [Chatbot Security](/learn/chatbot-security/)

### Compliance

- [AI Agent Compliance](/learn/ai-agent-compliance/)
- [AI Compliance Evidence](/learn/compliance-evidence/)
- [EU AI Act Compliance](/learn/eu-ai-act-compliance/)
- [MITRE ATLAS Coverage](/learn/mitre-atlas/)
- [NIST AI RMF Coverage](/learn/nist-ai-rmf/)
- [HIPAA Security Rule Coverage](/learn/hipaa-security-rule/)
- [SOC 2 Criteria Mapping](/learn/soc2-trust-services-criteria/)
- [Agent Evidence Integration](/learn/agent-evidence-detection-integration/)
- [Coverage Certificates](/learn/coverage-certificates/)
- [OWASP MCP Top 10](/learn/owasp-mcp-top10/)
- [OWASP Agentic Top 10: Coverage](/learn/owasp-agentic-top10/)
- [OWASP AIVSS Scoring Context](/learn/owasp-aivss-coverage/)
- [OWASP LLM Top 10: Coverage](/learn/owasp-llm-top10/)
- [OWASP Agentic AI Threats: Coverage](/learn/owasp-agentic-threats/)
- [SlowMist Coverage](/learn/slowmist-mcp-security-coverage/)
- [Mythos-Ready Playbook](/learn/mythos-ready-playbook/)

### Evidence Standards

- [Agent Evidence Level (AEL)](/learn/agent-evidence-levels/)

### Operator

- [Hermes Integration](/learn/hermes-integration/)
- [Codex CLI Security](/learn/codex-cli-integration/)
- [Grok Build Security](/learn/grok/)
- [Pi Security](/learn/pi/)
- [Contain an AI Agent on Linux](/learn/pipelock-contain-guide/)
- [License Setup](/learn/license-setup/)
- [Pipelock Kill Switch](/learn/kill-switch/)
- [Pipelock Release Notes](/learn/pipelock-release-notes/)
- [Pipelock v3.10 Upgrade Guide](/learn/pipelock-v3100-upgrade/)
- [Pipelock v3.9 Upgrade Guide](/learn/pipelock-v390-upgrade/)
- [Pipelock v3.8 Upgrade Guide](/learn/pipelock-v380-upgrade/)
- [Pipelock v3.7 Upgrade Guide](/learn/pipelock-v370-upgrade/)
- [Launch a Command Through Pipelock](/learn/pipelock-exec/)
- [Parallel Signed Receipt Chains](/learn/parallel-receipt-chains/)
- [Verified Local MCP Services](/learn/verified-local-mcp-services/)
- [Exact Destination Grants](/learn/destination-grants/)
- [Pipelock v3.6 Upgrade Guide](/learn/pipelock-v360-upgrade/)
- [Pipelock v3.3 Upgrade Guide](/learn/pipelock-v330-upgrade/)
- [Pipelock v2.5 Upgrade](/learn/pipelock-v250-upgrade/)
- [Pipelock v2.4 Upgrade](/learn/pipelock-v240-upgrade/)
- [Progressive Enforcement](/learn/progressive-enforcement/)
- [Learn-and-Lock Agent Contracts](/learn/learn-and-lock/)
- [Pro Reference Deployment](/learn/pipelock-pro-reference-deployment/)
- [Block Reason Headers](/learn/block-reason-headers/)
- [Browser Shield](/learn/browser-shield/)
- [Health Watchdog](/learn/health-watchdog/)
- [Pipelock v2.3 Upgrade](/learn/pipelock-v230-upgrade/)
- [AI Agent Data Redaction](/learn/ai-agent-data-redaction/)
- [SSE Streaming Response Scanning](/learn/sse-streaming-response-scanning/)
- [Pipelock v2.2 Upgrade](/learn/pipelock-v220-upgrade/)
- [Pipelock K8s Companion Proxy](/learn/pipelock-kubernetes-companion-proxy/)
- [Self-Hosted Sure + Pipelock](/learn/sure-pipelock/)
- [Pipelock Session Recovery](/learn/pipelock-session-recovery/)
- [Pipelock Posture Verify](/learn/pipelock-posture-verify/)
- [Agent SIEM Logging](/learn/ai-agent-siem-logging/)
- [Mediation Envelope Signing](/learn/mediation-envelope-signing/)
- [Action Receipt Spec](/learn/action-receipt-spec/)
- [AARP v0.1 Spec](/learn/aarp-spec/)
- [AARP: Proves / Does Not](/learn/aarp-what-it-proves/)
- [AARP Claims Dictionary](/learn/aarp-claims-dictionary/)
- [Flight Recorder: AI Agent Audit Log](/learn/flight-recorder/)
- [Pipelock Detection Rules](/learn/community-rules/)
- [Canary Tokens: Synthetic Secret Detection](/learn/canary-tokens/)

### Concepts

- [Agent Security Tool Profiles](/learn/agent-security-tool-profiles/)
- [AI Agent Security Categories](/learn/ai-agent-security-categories/)
- [Agent Firewall vs Guardrails vs Sandbox](/learn/agent-security-model/)
- [What Pipelock Claims and Doesn't](/learn/non-bypass-doctrine/)
- [Known Limitations](/learn/known-limitations/)
- [AI Agent Security](/learn/ai-agent-security/)
- [Agent Security Tools](/learn/ai-agent-security-tools/)
- [AI Egress Proxy](/learn/ai-egress-proxy/)
- [Denial of Wallet](/learn/denial-of-wallet/)
- [Pipelock Performance](/learn/performance/)
- [Open Source AI Firewall](/learn/open-source-ai-firewall/)
- [Secure AI Agents](/learn/agent-egress-security/)
- [Cloudflare Sandboxes + Pipelock](/learn/cloudflare-sandboxes-pipelock/)
- [Generative AI Firewall](/learn/generative-ai-firewall/)
- [AI Runtime Security](/learn/ai-runtime-security/)
- [LLM Security](/learn/llm-security/)
- [Secure Agent Deployment](/learn/secure-ai-agent-deployment/)
- [AI Agent Data Loss Prevention](/learn/ai-agent-data-loss-prevention/)
