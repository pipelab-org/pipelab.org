---
title: "Agent Evidence Your Auditor Can Check"
linkTitle: "Verifiable AI Agent Evidence"
seoTitle: "Verifiable Runtime Evidence for AI Agents"
description: "Signed, offline-verifiable runtime evidence for AI agent traffic. Verify a real capture in your browser, no account, and read what it proves and does not."
headline: "Evidence an auditor can check."
headline_accent: "Not a dashboard you have to trust."
lead: "Pipelock records what an AI agent's traffic did as signed, hash-linked receipts, from a boundary outside the agent process. Verify a real capture in your browser below. No account, no vendor service, and the verifier prints its own limits with the verdict."
proves: "With the recorder on and a signing key set, Pipelock signs receipts for its decisions on routed HTTP, WebSocket, MCP, and agent-to-agent traffic, in a hash-linked chain with signed checkpoints. Anyone with the operator's public key verifies the signature, integrity, and ordering offline. The deployer holds the signing key. We never see it."
limits: "A valid chain covers the records supplied. Receipts are best effort by default, so a decision can go unrecorded. You can require one before traffic is allowed through; receipts for blocked actions stay best effort. An operator who holds the key could omit records before signing. Receipt scope ends at the mediation boundary, and without the containment step the verifier reports containment as UNKNOWN rather than implying it. Pipelock emits evidence a SIEM consumes; it does not run the alerting or incident process."
lastmod: 2026-12-25
disable_cta: true
type: agent-evidence
draft: false
---
