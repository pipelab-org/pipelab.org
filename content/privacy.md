---
title: "Privacy Policy"
subtitle: "What we collect, what we don't, and why."
description: "Privacy policy for Pipelock, pipelab.org and the PipeLab Hub. Covers product data, website analytics, billing, submissions and reports."
lastmod: 2026-12-13
suppress_published: true
disable_cta: true
---

*Last updated: December 13, 2026*

This policy covers pipelab.org (the website), including the PipeLab Hub, and Pipelock (the software). The Waldrep Family LLC ("we", "us") operates both.

The short version: Pipelock has no telemetry or product analytics, and license verification is offline. User-requested downloads contact our website. The website uses analytics, billing uses payment information, and the Hub processes public submissions and private reports as described below.

## What Pipelock (the Product) Collects

Pipelock has no telemetry, product analytics, usage tracking or crash reporting. License verification is fully offline using Ed25519 signature checks against a public key embedded in the binary. When you use Pipelock to download rule packs from our website, that request can appear in the hosting and CDN logs described under "What We Collect on This Website." That download is not product telemetry, and it does not by itself run the browser analytics described there.

Pipelock processes mediated traffic on your infrastructure and forwards permitted requests to their destinations. It does not send us copies of that traffic for telemetry.

### What Pipelock Generates Locally

Pipelock runs on your infrastructure and may generate the following data locally on your machine, depending on your configuration:

- **Structured logs.** Request metadata (URLs, hostnames, scan results, actions taken) written to local log files or stdout. You control the log level and destination.
- **Audit events.** Security events (blocked requests, policy decisions, scan findings) that can optionally be forwarded to webhook or syslog destinations you configure. These events may contain request metadata including URLs, client identifiers, and scan results.
- **Reports.** HTML, JSON, or SARIF reports generated on demand via CLI commands. These contain scan findings and request metadata from your environment.
- **Integrity manifests.** SHA256 hashes of workspace files, stored locally for tamper detection. These are cryptographic hashes, not file contents.
- **Session profiling data.** Behavioral scores for agent sessions (request patterns, scan hit rates) used for anomaly detection. Processed in memory per session. Persisted only if you enable logging.
- **Prometheus metrics.** Aggregate counters and histograms exposed on a local endpoint for monitoring. No personally identifiable information.

Locally generated logs and reports remain in your environment unless you configure an external destination (webhook, syslog) or share them, including with us for support.

You are responsible for the security and retention of locally generated data and for any data you forward to external systems.

## What We Collect When You Buy a License

When you purchase a paid subscription, we collect:

- **Email address.** Used to deliver your license token, send subscription-related emails (renewal notices, receipts) and sign you in to your account page.
- **Payment information.** Processed entirely by [Polar.sh](https://polar.sh), which acts as the merchant of record. We do not receive or store your credit card number. Polar handles card processing, tax calculation, and invoicing.
- **Subscription metadata.** We retain your email, subscription status, plan type, and license issuance dates for customer support purposes.

### Signing In to Your Account Page

Customers can sign in at [pipelab.org/account](/account/) to see their plan, license status and invoices. Signing in works like this:

- You enter your email address. A Cloudflare Turnstile bot check runs first and receives your IP address.
- We look up that address in Polar, our payment provider, to find your customer record.
- We send at most one email through Resend, our email delivery provider. It's either a sign-in link that works for 15 minutes or a note saying why no link was sent, for example that no customer record matched that address. If the lookup or the email fails, nothing is sent. Once the bot check passes, the page shows the same message in every case.
- Opening the link shows a Continue button. Choosing it sets a signed cookie that keeps you signed in for one hour. The cookie holds your Polar customer ID and email address. Each time the page loads your account, opens billing or fetches an invoice, it checks with Polar that the customer still exists and still has that email address, and it shows only that customer's plans and invoices.

Sign-in doesn't write anything to a database, and we don't keep a list of who asked for a link. Our server error logs leave out email addresses and sign-in links. Polar, Resend and Cloudflare keep their own records of the requests they handle under their own policies. The account page loads no analytics. Card and plan changes happen in Polar's customer portal.

## What We Collect on This Website

This website uses Google Analytics, PostHog, and Ahrefs Web Analytics to understand how visitors find and use the site. We measure page views, referral sources, device and browser trends, selected call-to-action clicks, outbound link clicks, and 404 page visits. Google Analytics sets cookies in your browser. We use session replay and heatmaps to understand how visitors move through the page layout. Session replay is configured to mask form inputs and disable network-request capture. We capture page interactions, scrolling, and clicks.

The interactive Pipelock Playground uses a separate, first-party session cookie to keep one anonymous visit together as a funnel. The demo itself sends only counts, booleans, bounded numbers, and short predefined categories to the playground broker. The broker rejects unknown fields, disables geolocation and person profiles, and then forwards accepted events to PostHog. On that path we do not send prompt text, agent output, verification artifacts, receipt contents, tokens, IP addresses, browser details, or arbitrary strings, and the events arrive from the broker rather than from your browser, so your address is not attached to them. The cookie expires when the browser session ends.

Buttons on the surrounding playground page, such as the one that jumps to the demo and the verify-kit download links, are ordinary website analytics and behave like every other call-to-action click described above. Those go straight from your browser to PostHog and carry what any web request carries, including your IP address.

Some things leave our systems when you run a live playground session. The agent you talk to is a real language model, so what you type is sent to a third-party model provider over the network. We do not control that provider's retention period, whether it uses input to train models, who its own subprocessors are, or what deletion controls it offers, and we are not in a position to promise any of those on its behalf. Treat the playground as a public sandbox: do not type a real credential, a real customer name, or anything else you would not post publicly. Separately, the bot check at the entrance is Cloudflare Turnstile, and it receives your IP address on every attempt to start a session.

A live session runs on a temporary virtual machine that we destroy when the session ends. Our own playground code does not write what you typed to a file or a database, and it does not keep it after the machine is gone. The signed evidence bundle is held in memory for ten minutes so you can download it, rather than being written to disk.

That covers our application and not the infrastructure underneath it. Our hosting provider and our CDN keep ordinary server and edge request logs, which include IP addresses, on retention windows they set rather than we do. If you want something removed, email us at luckypipe@pipelab.org and we will remove what is ours to remove and tell you plainly what is not.

If you email us, we keep the email conversation for support purposes.

### PipeLab Hub

Hub pages use the website analytics described above. Requests for Hub pages and files can appear in ordinary hosting and CDN request logs. Publishers' sites have their own privacy policies.

Listings, removal notices, and submissions and issues in the public repository can be read by anyone. Public Git history can include contributor account names, commit names or emails and anything you put in the submission. Copies may persist in public history, forks and other archives.

When you send a report, we use what you send to respond, apply the Hub policies and comply with legal obligations. A copyright notice or counter-notice can contain contact details, a signature and other identifying information. When we remove material because of a copyright notice, we send the publisher a copy of the notice with the sender's private contact details removed. As part of the copyright process, we send a copy of a qualifying counter-notice, including its contact details, to the person who sent the original notice. We may disclose records as required by law. We keep private records of reports, copyright notices and their outcomes without a fixed deletion date, because the repeat-infringer policy and our legal obligations depend on them. A deletion request does not automatically remove those records. We review requests under applicable law and explain any records we retain.

## How We Use Your Data

Your email and subscription metadata are used to:

1. Deliver and renew your license token.
2. Send subscription-related emails (receipts, renewal reminders).
3. Sign you in to your account page and show your plans and invoices.
4. Respond to support requests.

We do not send marketing emails unless you explicitly opt in. We do not sell or rent your personal data. Data is shared with or received by the payment, email delivery, analytics, hosting, CDN, bot-check and playground model providers described in this policy. Hub listings, submissions, and public-repository issues are public, as described above. We also share information through the copyright notice process described above and when required by law.

## Blockchain Address Data

When enabled, Pipelock may temporarily process blockchain address strings or truncated address fingerprints observed in proxied traffic for the purpose of detecting suspicious address changes, enforcing configured security policies, and generating security events. By default, this information is processed in memory for the active session and is not written to disk by the software itself, except to the extent a customer enables logging, reporting, or other persistence features. Where such identifiers can reasonably be linked to an individual, we treat them as personal data or pseudonymised identifiers and process them solely for security and fraud-prevention purposes.

## Data Retention

We keep your personal data (email address, subscription details) for as long as your subscription is active. After cancellation, we retain your email and subscription metadata for up to 7 years to comply with tax and accounting obligations and to support chargeback resolution.

If you request deletion, we will review your request and respond without undue delay within the period required by applicable law. We will delete directly identifying information that we are not retaining under this policy or applicable law, and keep anonymized transaction records (subscription dates, plan type, license issuance dates) that can no longer identify you, for accounting and legal compliance. We keep private Hub report, copyright notice and outcome records indefinitely to apply the repeat-infringer policy, subject to applicable law. We will explain what we deleted, what we retained and why. We cannot remove copies held in public Git history, forks or archives outside our control.

Payment records (invoices, receipts, card details) are held by our payment processor, [Polar.sh](https://polar.sh/legal/privacy-policy), not by us. To delete payment data, contact Polar directly through their customer portal.

## Your Rights (GDPR and Otherwise)

Depending on applicable law and the processing involved, you may have rights to access, correct, delete or receive a portable copy of personal data, restrict or object to processing, withdraw consent where processing relies on consent, and complain to a competent data protection authority. In particular, you may:

- Access the personal data we hold about you.
- Correct inaccurate data.
- Request deletion of your personal data, subject to applicable law. See Data Retention and the PipeLab Hub section for the records we retain and the limits on removing public copies.
- Export your data in a portable format.
- Object to processing of your data.

Email [luckypipe@pipelab.org](mailto:luckypipe@pipelab.org) to make a request. We may need information to verify your identity. We respond without undue delay within the period required by applicable law, and explain any permitted extension or refusal.

## Children

Pipelock and the Hub are intended for developers and professional users, and are not directed to children under 16. If you believe a child has provided personal information, contact us. We will investigate and delete information where required by applicable law, explain any lawful retention, and identify copies outside our control.

## Changes

If we change this policy, we will update the date at the top. Material changes will be noted on the website.

## Contact

Privacy questions: [luckypipe@pipelab.org](mailto:luckypipe@pipelab.org)
