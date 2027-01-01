---
title: "Which sites did my coding agent ask to reach?"
linkTitle: "Look up a request in Pipelock 3.10"
date: 2026-12-31
author: "Josh Waldrep"
blog_cat: releases
summary: "Find a request by time or reference, read the decision and use it to write setup notes for the next person on your project."
description: "Use Pipelock 3.10 to look up a request from a coding agent by time or reference, read the decision and check a signed receipt offline."
canonical_url: "https://pipelab.org/blog/pipelock-v3100-release/"
tags: ["pipelock", "agent-security", "release"]
---

When I hand somebody a project, I'd like to be able to tell them which sites they'll need access to before they run the install.

My laptop might already have half the packages. Theirs might need to download every one of them.

Here's how I'd put that list together with Pipelock 3.10.

## Start with a fresh install

Give your coding agent a fresh copy of the project and an empty package cache. Keep the same lockfile and proxy rules. Run the install through Pipelock and note the time.

Say you started around 2:15 this afternoon. If Pipelock was saving the audit log to a file, you can narrow the list to ten minutes.

```sh
pipelock explain event --since 14:10 --until 14:20
```

Those times are local. Check the destinations against the package registries you expect. If you share the proxy, match the request to the job before adding a site to your notes. The list tells you about requests in that log. A different build might need other sites.

## Look up one decision

Say the installer asked for a file from a second site. You want to know why the proxy stopped that request. If you have the reference from the refusal, put it in place of `ID`.

```sh
pipelock explain event ID
```

If you just ran the install, you can jump straight to the last recorded block.

```sh
pipelock explain event --blocked --last
```

That last one could belong to somebody else. Check the time and the site.

One detail I'd look for is whether the installer hit a request limit. With HTTPS inspection on, one install can make a lot of requests to the same site. In 3.10, `pipelock report` groups those blocks under “Request Limit.” That gives you a specific setting to check before you change a rule.

## Show a teammate what happened

Suppose the agent ran overnight. In the morning someone asks which registry it tried to reach.

If you had signed receipts enabled, a receipt for an HTTPS request Pipelock inspected can show you the destination, the method and what the proxy decided. You can [verify the receipt offline](https://github.com/pipelab-org/pipelock/blob/v3.10.0/docs/guides/receipt-verification.md) with a public key you trust. Use the build output to check which packages ended up installed.

## Where to look

Pass the proxy's config file with `--config` if you use a custom path. If you collect JSON audit logs elsewhere, save them to a file and point `--log` at it. To save future blocks locally, set `logging.output: both`, choose a `logging.file` path and make sure `logging.include_blocked` is on. A missing entry leaves the outcome open.

The [3.10 upgrade guide](/learn/pipelock-v3100-upgrade/) covers request limits, tool rules and how to keep your current settings. The [release notes](https://github.com/pipelab-org/pipelock/releases/tag/v3.10.0) have the full list of changes.
