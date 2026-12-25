---
title: "Agent Evidence Your Auditor Can Check"
linkTitle: "Verifiable AI Agent Evidence"
seoTitle: "Verifiable Runtime Evidence for AI Agents"
description: "Signed, offline-verifiable runtime evidence for AI agent traffic. Verify a real capture in your browser, no account, and read what it proves and does not."
headline: "Evidence an auditor can check."
headline_accent: "Not a dashboard you have to trust."
lead: "Pipelock can record decisions about an AI agent's routed traffic in signed, hash-linked receipts from outside the agent process. Verify a real capture in your browser. No account, no vendor service, and the verifier prints its own limits with the verdict."
proves: "Signed receipts require an enabled flight recorder, a recorder directory, and a signing key. Pipelock can emit them for mediated HTTP, WebSocket, MCP, and supported agent-to-agent actions. Checkpoints are signed by default when signing is configured. Anyone with the operator's public key verifies the signature, integrity, and ordering offline. The deployer holds the signing key. We never see it."
limits: "A valid chain covers the records supplied. Receipts are best effort by default, so a decision can go unrecorded. Set flight_recorder.require_receipts to require successful receipt emission before forwarding allowed traffic. Receipts for blocked actions stay best effort. An operator who holds the key could omit records before signing. Receipt scope ends at the mediation boundary, and without the containment step the verifier reports containment as UNKNOWN rather than implying it. Pipelock emits evidence a SIEM consumes; it does not run the alerting or incident process."
lastmod: 2026-12-25
disable_cta: true
type: agent-evidence
draft: false
---
