// PipeLab account API: passwordless sign-in, plan and invoice view, and
// hand-off to Polar for billing changes.
//
// Polar owns billing, cards, tax and invoices. Its hosted customer portal signs
// customers in with an emailed code, but Polar documents no public API for that
// code flow. The supported way to give customers a page of our own is: the
// site verifies the customer, then its server creates a short-lived Polar
// customer session for that customer. This module does exactly that:
//
//   1. The visitor asks for a sign-in link. We look up the Polar customer by
//      exact email and mail a signed link to that address. The response never
//      says whether an account exists.
//   2. The link carries a signed, 15-minute token in the URL fragment. The page
//      posts it here and we set a one-hour signed session cookie. The cookie
//      holds the Polar customer ID and email, never a Polar token.
//   3. Reads use the organization token on the server. Billing changes and card
//      updates go to Polar's own portal through a customer session created on
//      the click and never stored or logged.
//
// PipeLab stores nothing: no database rows, no card data, no Polar tokens.
// Hub contributor identity is unrelated and never consulted.
//
// The feature is off unless POLAR_ACCESS_TOKEN and ACCOUNT_SESSION_SECRET are
// set. While it is off, every route answers 503 with the hosted portal address
// and the page offers that link instead.

import { normalizeHostname } from "../scripts/hub/staging-target.mjs";

export const ACCOUNT_PREFIX = "/api/account/";

const POLAR_VERSION = "2026-10";
const POLAR_PRODUCTION_API = "https://api.polar.sh";
const POLAR_SANDBOX_API = "https://sandbox-api.polar.sh";
const POLAR_PRODUCTION_PORTAL = "https://polar.sh/pipelock/portal";
const PORTAL_ORIGINS = new Set(["https://polar.sh", "https://sandbox.polar.sh"]);
const PRODUCTION_HOSTS = new Set(["pipelab.org", "www.pipelab.org"]);
const LOOPBACK_API_RE = /^http:\/\/(?:127\.0\.0\.1|localhost):\d{2,5}$/;

const LINK_TTL_SECONDS = 15 * 60;
const SESSION_TTL_SECONDS = 60 * 60;
const MIN_SECRET_LENGTH = 32;
const MAX_BODY_BYTES = 4096;
const POLAR_TIMEOUT_MS = 8000;
const EMAIL_RE = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[^\s@<>()",;:\\[\]]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

// Mirrors the license service's tier policy (enterprise/licenseservice in the
// Pipelock repository): tier names, the features a license carries, and how
// long a one-time license lasts. Subscriptions renew their license while the
// plan is active, so they carry no fixed lifetime here.
const TIERS = {
  trial: { label: "Pro trial", features: "Pipelock Pro features", oneTimeDays: 30 },
  founding_pro: { label: "Founding Pro", features: "Pipelock Pro features" },
  pro: { label: "Pro", features: "Pipelock Pro features" },
  enterprise: { label: "Enterprise", features: "Pipelock Pro and fleet features" },
  enterprise_eval: { label: "Enterprise evaluation", features: "Pipelock Pro and fleet features", oneTimeDays: 60 },
  enterprise_trial: { label: "Enterprise trial", features: "Pipelock Pro and fleet features", oneTimeDays: 60 },
  assess: { label: "Assess", features: "Pipelock Assess reports" },
};

const SIGN_IN_ACCEPTED =
  "If that address has a PipeLab purchase, a sign-in link is on its way. It works for 15 minutes.";
const LICENSE_ACCEPTED =
  "If your plan includes a license, we sent it to your account email again. Check your inbox and spam folder.";

// Preview mode keeps mail in memory so a sandbox preview can be walked through
// without sending anything. It refuses to run on the production hosts.
const previewOutbox = [];
const PREVIEW_OUTBOX_LIMIT = 25;

// ── Configuration ──────────────────────────────────────────────

export function accountConfig(env, url) {
  const preview = env.ACCOUNT_MODE === "preview";
  const host = normalizeHostname(url.hostname);
  const base = String(env.POLAR_API_BASE || POLAR_PRODUCTION_API).replace(/\/+$/, "");
  const sandbox = base === POLAR_SANDBOX_API;
  const loopback = LOOPBACK_API_RE.test(base);

  let problem = "";
  if (env.ACCOUNT_MODE && !preview) problem = "unknown ACCOUNT_MODE";
  else if (preview && PRODUCTION_HOSTS.has(host)) problem = "preview mode on a production host";
  else if (preview && !(sandbox || loopback)) problem = "preview mode needs the Polar sandbox";
  else if (!preview && base !== POLAR_PRODUCTION_API && !sandbox) problem = "unsupported Polar API base";
  else if (!preview && sandbox && PRODUCTION_HOSTS.has(host)) problem = "sandbox Polar on a production host";

  const secret = typeof env.ACCOUNT_SESSION_SECRET === "string" ? env.ACCOUNT_SESSION_SECRET : "";
  const token = typeof env.POLAR_ACCESS_TOKEN === "string" ? env.POLAR_ACCESS_TOKEN : "";
  const mailReady = preview || Boolean(env.RESEND_API_KEY);
  const turnstileReady = preview || Boolean(env.TURNSTILE_SECRET_KEY);

  let portalUrl = sandbox || loopback ? "" : POLAR_PRODUCTION_PORTAL;
  if (env.ACCOUNT_PORTAL_URL) {
    try {
      const candidate = new URL(env.ACCOUNT_PORTAL_URL);
      if (PORTAL_ORIGINS.has(candidate.origin)) portalUrl = candidate.href;
    } catch {
      // An unparseable override leaves the default in place.
    }
  }

  const enabled =
    !problem && token !== "" && secret.length >= MIN_SECRET_LENGTH && mailReady && turnstileReady;

  let licenseResendUrl = "";
  if (env.LICENSE_RESEND_URL) {
    try {
      const candidate = new URL(env.LICENSE_RESEND_URL);
      if (candidate.protocol === "https:" || (preview && LOOPBACK_API_RE.test(candidate.origin))) {
        licenseResendUrl = candidate.href;
      }
    } catch {
      // Unusable resend endpoints fall back to the support address.
    }
  }

  return {
    enabled,
    problem,
    preview,
    base,
    token,
    secret,
    portalUrl,
    licenseResendUrl,
    cookieName: preview ? "pl_account_preview" : "__Host-pl_account",
    fromEmail: env.ACCOUNT_FROM_EMAIL || "PipeLab Account <account@mail.pipelab.org>",
    supportEmail: "luckypipe@pipelab.org",
  };
}

// ── Responses ──────────────────────────────────────────────────

const NO_STORE = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

function json(body, status = 200, extra = {}) {
  return Response.json(body, { status, headers: { ...NO_STORE, ...extra } });
}

function fail(status, code, message, extra = {}) {
  return json({ error: code, message, ...extra }, status);
}

function unavailable(cfg) {
  return fail(503, "unavailable", "Account sign-in is not available right now.", {
    enabled: false,
    portal_url: cfg.portalUrl,
  });
}

// ── Encoding and signing ───────────────────────────────────────

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  try {
    const binary = atob(padded);
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function hmac(secret, purpose, payload) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  // The purpose prefix keeps a sign-in link from being replayed as a session
  // cookie and the reverse, even though both use the same secret.
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`${purpose}\n${payload}`));
  return new Uint8Array(mac);
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function signToken(secret, purpose, claims) {
  const payload = base64url(encoder.encode(JSON.stringify(claims)));
  const mac = await hmac(secret, purpose, payload);
  return `${payload}.${base64url(mac)}`;
}

// Returns { claims } for a valid unexpired token, { expired: true, claims } for
// a correctly signed but expired one, and null otherwise.
export async function verifyToken(secret, purpose, token, nowSeconds) {
  if (typeof token !== "string" || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const mac = fromBase64url(parts[1]);
  if (!mac) return null;
  const expected = await hmac(secret, purpose, parts[0]);
  if (!constantTimeEqual(mac, expected)) return null;
  const raw = fromBase64url(parts[0]);
  if (!raw) return null;
  let claims;
  try {
    claims = JSON.parse(decoder.decode(raw));
  } catch {
    return null;
  }
  if (!claims || claims.v !== 1 || typeof claims.exp !== "number") return null;
  if (typeof claims.cid !== "string" || !UUID_RE.test(claims.cid)) return null;
  if (typeof claims.email !== "string") return null;
  if (claims.exp <= nowSeconds) return { expired: true, claims };
  return { claims };
}

// ── Request helpers ────────────────────────────────────────────

export function normalizeEmail(value) {
  if (typeof value !== "string") return "";
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) return "";
  return email;
}

// Browsers send Origin on every POST fetch. Requiring it to match blocks
// cross-site form posts even if a browser ignores SameSite.
function sameOrigin(request, url) {
  return request.headers.get("Origin") === url.origin;
}

async function readJson(request) {
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return { error: fail(415, "unsupported_media_type", "Send JSON.") };
  const declared = Number(request.headers.get("Content-Length") || "0");
  if (declared > MAX_BODY_BYTES) return { error: fail(413, "too_large", "Request too large.") };
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return { error: fail(413, "too_large", "Request too large.") };
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not an object");
    return { body };
  } catch {
    return { error: fail(400, "bad_request", "Invalid request.") };
  }
}

function readCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return "";
}

function sessionCookie(cfg, value, maxAge) {
  const attributes = [`${cfg.cookieName}=${value}`, "Path=/", "HttpOnly", "SameSite=Strict", `Max-Age=${maxAge}`];
  // Preview runs on a private http address, where browsers drop Secure cookies.
  if (!cfg.preview) attributes.push("Secure");
  return attributes.join("; ");
}

function clearSessionCookie(cfg) {
  return sessionCookie(cfg, "", 0);
}

// ── Polar client ───────────────────────────────────────────────

export class PolarError extends Error {
  constructor(status, path) {
    // Only the status and path template: never the token or customer data.
    super(`Polar request failed: ${status} ${path}`);
    this.status = status;
  }
}

async function polar(cfg, method, path, { query, body, bearer } = {}) {
  const target = new URL(cfg.base + path);
  for (const [key, value] of Object.entries(query || {})) target.searchParams.set(key, String(value));
  const headers = {
    Authorization: `Bearer ${bearer || cfg.token}`,
    Accept: "application/json",
    "Polar-Version": POLAR_VERSION,
    "User-Agent": "pipelab-account",
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res;
  try {
    res = await fetch(target, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(POLAR_TIMEOUT_MS),
    });
  } catch {
    throw new PolarError(0, path.replace(UUID_PATH_RE, "/:id"));
  }
  if (!res.ok) throw new PolarError(res.status, path.replace(UUID_PATH_RE, "/:id"));
  if (res.status === 202 || res.status === 204) return null;
  return res.json();
}

const UUID_PATH_RE = /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

async function findCustomersByEmail(cfg, email) {
  const page = await polar(cfg, "GET", "/v1/customers/", { query: { email, limit: 10 } });
  const items = Array.isArray(page && page.items) ? page.items : [];
  // Polar's filter is the first check; an exact, case-insensitive comparison on
  // our side is the one we rely on.
  return items.filter(
    (c) => c && typeof c.id === "string" && !c.deleted_at && normalizeEmail(c.email) === email
  );
}

async function getCustomer(cfg, id) {
  try {
    return await polar(cfg, "GET", `/v1/customers/${id}`);
  } catch (err) {
    if (err instanceof PolarError && err.status === 404) return null;
    throw err;
  }
}

async function listAll(cfg, path, query) {
  const items = [];
  for (let page = 1; page <= 5; page++) {
    const result = await polar(cfg, "GET", path, { query: { ...query, page, limit: 100 } });
    const batch = Array.isArray(result && result.items) ? result.items : [];
    items.push(...batch);
    const maxPage = result && result.pagination && result.pagination.max_page;
    if (!maxPage || page >= maxPage) break;
  }
  return items;
}

// A session customer is still the same person only if Polar still has the
// customer and its email still matches the address the link was mailed to.
async function currentCustomer(cfg, claims) {
  const customer = await getCustomer(cfg, claims.cid);
  if (!customer || customer.deleted_at) return null;
  if (customer.id !== claims.cid) return null;
  if (normalizeEmail(customer.email) !== claims.email) return null;
  return customer;
}

// ── Mail ───────────────────────────────────────────────────────

async function sendMail(cfg, env, message) {
  if (cfg.preview) {
    previewOutbox.unshift({ ...message, sent_at: new Date().toISOString() });
    previewOutbox.length = Math.min(previewOutbox.length, PREVIEW_OUTBOX_LIMIT);
    return true;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: cfg.fromEmail, to: [message.to], subject: message.subject, text: message.text }),
  });
  return res.ok;
}

function signInMail(to, link) {
  return {
    to,
    subject: "Your PipeLab sign-in link",
    text: [
      "Use this link to open your PipeLab account. It works for 15 minutes.",
      "",
      link,
      "",
      "From your account you can see your plan, license and invoices, and manage billing with Polar, our payment provider.",
      "",
      "If you didn't ask for this, you can ignore this email.",
    ].join("\n"),
    link,
  };
}

function noAccountMail(to, origin, supportEmail) {
  return {
    to,
    subject: "PipeLab sign-in: no purchase found",
    text: [
      "Someone asked to sign in to a PipeLab account with this address, but we couldn't find a purchase for it.",
      "",
      "If you bought with a different address, request a link for that one.",
      `Plans and the free Pro trial: ${origin}/pricing/`,
      `Need help? Email ${supportEmail}.`,
      "",
      "If you didn't ask for this, you can ignore this email.",
    ].join("\n"),
  };
}

function ambiguousMail(to, supportEmail) {
  return {
    to,
    subject: "PipeLab sign-in needs a hand",
    text: [
      "This address matches more than one PipeLab billing record, so we can't sign you in automatically.",
      "",
      `Email ${supportEmail} and we'll sort it out. You can also manage billing directly in Polar's customer portal.`,
      "",
      "If you didn't ask for this, you can ignore this email.",
    ].join("\n"),
  };
}

// ── Turnstile ──────────────────────────────────────────────────

async function turnstileOk(cfg, env, token, remoteIp, verify) {
  // Preview mode has no Turnstile secret; the preview host is private.
  if (cfg.preview) return true;
  if (typeof token !== "string" || token === "" || token.length > 2048) return false;
  return verify(token, env.TURNSTILE_SECRET_KEY, remoteIp);
}

// ── Plan and invoice model ─────────────────────────────────────

function tierOf(product) {
  const tier = product && product.metadata && product.metadata.pipelock_tier;
  return typeof tier === "string" && Object.hasOwn(TIERS, tier) ? tier : "";
}

function isoOrNull(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function addDays(value, days) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : new Date(date.getTime() + days * DAY_MS).toISOString();
}

export function subscriptionPlan(sub, now) {
  const tier = tierOf(sub.product);
  const info = TIERS[tier];
  const periodEnd = isoOrNull(sub.current_period_end);
  const endedAt = isoOrNull(sub.ended_at);
  let status;
  let accessUntil = null;
  switch (sub.status) {
    case "trialing":
      status = "trial";
      accessUntil = isoOrNull(sub.trial_end) || periodEnd;
      break;
    case "active":
      status = sub.cancel_at_period_end ? "canceling" : "active";
      accessUntil = isoOrNull(sub.ends_at) || periodEnd;
      break;
    case "past_due":
      status = "attention";
      accessUntil = periodEnd;
      break;
    case "incomplete":
      // The first payment has not gone through, so Polar has granted nothing
      // yet. The license state below says pending, never that it keeps working.
      status = "attention";
      break;
    case "unpaid":
      // Polar sets unpaid when payment retries are exhausted and revokes the
      // subscription at once (subscription.revoked), so access has ended.
      status = "ended";
      accessUntil = endedAt;
      break;
    case "paused":
      status = "paused";
      break;
    default:
      // canceled, incomplete_expired, trial_ended and anything Polar adds later.
      status = "ended";
      accessUntil = endedAt || isoOrNull(sub.ends_at) || periodEnd;
  }
  // The card-free trial is a 30-day license with no renewal, however Polar
  // models a granted plan (TIERS.trial.oneTimeDays). Payment trouble and a
  // pause keep their own label while those 30 days are still running, then
  // end on the same day as an active trial. An unfinished checkout is not a
  // grant, so it never picks up this term.
  if (tier === "trial" && sub.status !== "incomplete" && status !== "ended") {
    const trialEnd = addDays(sub.started_at || sub.created_at, TIERS.trial.oneTimeDays);
    if (trialEnd && Date.parse(trialEnd) <= now) {
      status = "ended";
      accessUntil = trialEnd;
    } else if (status === "active" || status === "trial" || status === "canceling") {
      status = "trial";
      accessUntil = trialEnd;
    } else {
      accessUntil = trialEnd;
    }
  }
  return {
    id: sub.id,
    kind: "subscription",
    name: (sub.product && sub.product.name) || "Subscription",
    tier,
    tier_label: info ? info.label : "",
    features: info ? info.features : "",
    status,
    interval: sub.recurring_interval || null,
    amount: Number.isInteger(sub.amount) ? sub.amount : null,
    currency: sub.currency || "usd",
    started_at: isoOrNull(sub.started_at || sub.created_at),
    access_until: accessUntil,
    renews: status === "active",
    license: sub.status === "incomplete" ? (tier ? "pending" : "not_included") : licenseState(tier, status),
  };
}

export function oneTimePlan(order, now) {
  const tier = tierOf(order.product);
  const info = TIERS[tier];
  let accessUntil = info && info.oneTimeDays ? addDays(order.created_at, info.oneTimeDays) : null;
  let status = "active";
  if (order.status === "refunded" || order.status === "void") status = "ended";
  // A partial refund is still that purchase. Apply the term end before calling
  // it payment trouble, the same way a paid order ends. Other unpaid orders
  // are not licenses yet and do not get a term.
  else if (order.status !== "paid" && order.status !== "partially_refunded") status = "attention";
  else if (accessUntil && Date.parse(accessUntil) <= now) status = "ended";
  else if (order.status === "partially_refunded") status = "attention";
  if (tier === "trial" && status === "active") status = "trial";
  return {
    id: order.id,
    kind: "one_time",
    name: (order.product && order.product.name) || order.description || "Purchase",
    tier,
    tier_label: info ? info.label : "",
    features: info ? info.features : "",
    status,
    interval: null,
    amount: Number.isInteger(order.total_amount) ? order.total_amount : null,
    currency: order.currency || "usd",
    started_at: isoOrNull(order.created_at),
    access_until: accessUntil,
    renews: false,
    // Which kind of trouble an attention state is, for the page's sentence.
    payment: status === "attention" ? (order.status === "partially_refunded" ? "partly_refunded" : "unpaid") : null,
    // Unpaid one-time orders are not licenses yet. A partial refund still is.
    license: status === "attention" && order.status !== "partially_refunded"
      ? (tier ? "pending" : "not_included")
      : licenseState(tier, status),
  };
}

// What the page can truthfully say about the license. The license service
// mints and mails licenses; this site never sees the license itself.
function licenseState(tier, status) {
  if (!tier) return "not_included";
  if (status === "ended") return "expired";
  if (status === "attention") return "at_risk";
  if (status === "paused") return "paused";
  return "issued";
}

export function invoiceRow(order) {
  const amount = Number.isInteger(order.total_amount) ? order.total_amount : 0;
  let invoice = "unavailable";
  if (amount === 0) invoice = "not_needed";
  else if (order.status === "paid" || order.status === "refunded" || order.status === "partially_refunded") {
    invoice = order.is_invoice_generated ? "ready" : "on_request";
  }
  return {
    id: order.id,
    date: isoOrNull(order.created_at),
    description: (order.product && order.product.name) || order.description || "Order",
    amount,
    currency: order.currency || "usd",
    status: order.status,
    invoice_number: order.invoice_number || null,
    invoice,
  };
}

const STATUS_ORDER = { attention: 0, active: 1, trial: 2, canceling: 3, paused: 4, ended: 5 };
// "trial" is a paid plan still in its trial. The card-free trial is excluded
// separately by tier, so it cannot count as the plan that replaces itself.
const LIVE_STATUSES = new Set(["attention", "active", "trial", "canceling", "paused"]);
// A plan replaces the free trial only once Polar has granted its license.
const GRANTED_LICENSES = new Set(["issued", "at_risk", "paused"]);

export function accountModel(customer, subscriptions, orders, now) {
  const plans = subscriptions.map((s) => subscriptionPlan(s, now));
  for (const order of orders) {
    // Subscription orders appear as invoices under their plan, not as plans.
    // Drafts are unfinished checkouts, same as the invoice list.
    if (order.status === "draft" || order.subscription_id) continue;
    if (order.billing_reason && order.billing_reason !== "purchase") continue;
    plans.push(oneTimePlan(order, now));
  }
  // Once a paid Pipelock plan is live, the free trial is history: its license
  // is replaced and "upgrade" would ask a paying customer to buy again. The $0
  // order stays in the invoice list.
  // A pending purchase or a first payment still going through carries no
  // license yet, so it replaces nothing.
  const paidLive = plans.some(
    (p) => p.tier && p.tier !== "trial" && LIVE_STATUSES.has(p.status) && GRANTED_LICENSES.has(p.license)
  );
  if (paidLive) {
    for (let i = plans.length - 1; i >= 0; i--) if (plans[i].tier === "trial") plans.splice(i, 1);
  }
  plans.sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      String(b.started_at || "").localeCompare(String(a.started_at || ""))
  );
  const invoices = orders
    .filter((o) => o.status !== "draft")
    .map(invoiceRow)
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  return {
    email: normalizeEmail(customer.email),
    name: typeof customer.name === "string" ? customer.name.slice(0, 200) : "",
    plans,
    invoices,
  };
}

// ── Session ────────────────────────────────────────────────────

async function readSession(request, cfg, now) {
  const value = readCookie(request, cfg.cookieName);
  if (!value) return { state: "none" };
  const result = await verifyToken(cfg.secret, "session", value, Math.floor(now / 1000));
  if (!result) return { state: "invalid" };
  if (result.expired) return { state: "expired" };
  return { state: "ok", claims: result.claims };
}

// Actions answer 401. GET /me answers 200 with signed_in: false, because being
// signed out is an ordinary state of the page, not an error.
function signedOut(cfg, session, extra = {}, status = 401) {
  const reason = session.state === "expired" ? "expired" : "signed_out";
  const headers = session.state === "none" ? {} : { "Set-Cookie": clearSessionCookie(cfg) };
  const body = { signed_in: false, reason, enabled: true, portal_url: cfg.portalUrl, preview: cfg.preview, ...extra };
  if (status === 401) body.error = "signed_out";
  return json(body, status, headers);
}

// ── Handlers ───────────────────────────────────────────────────

async function handleSignIn(request, env, ctx, cfg, url, deps) {
  const { body, error } = await readJson(request);
  if (error) return error;
  const email = normalizeEmail(body.email);
  if (!email) return fail(400, "invalid_email", "Enter the email address you bought with.");
  const remoteIp = request.headers.get("cf-connecting-ip") || "";
  if (!(await turnstileOk(cfg, env, body.turnstile, remoteIp, deps.verifyTurnstile))) {
    return fail(403, "challenge_failed", "The human check didn't pass. Try again.");
  }

  // The lookup and mail run after the response so its timing says nothing
  // about whether the address has a purchase.
  const work = (async () => {
    try {
      const customers = await findCustomersByEmail(cfg, email);
      let message;
      if (customers.length === 1) {
        const token = await signToken(cfg.secret, "link", {
          v: 1,
          cid: customers[0].id,
          email,
          exp: Math.floor(deps.now() / 1000) + LINK_TTL_SECONDS,
        });
        message = signInMail(email, `${url.origin}/account/#signin=${token}`);
      } else if (customers.length === 0) {
        message = noAccountMail(email, url.origin, cfg.supportEmail);
      } else {
        message = ambiguousMail(email, cfg.supportEmail);
      }
      if (!(await sendMail(cfg, env, message))) console.error("account: sign-in mail was not accepted");
    } catch (err) {
      console.error("account: sign-in lookup failed:", err instanceof PolarError ? err.message : "error");
    }
  })();
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(work);
  else await work;

  return json({ ok: true, message: SIGN_IN_ACCEPTED }, 202);
}

async function handleSession(request, cfg, deps) {
  const { body, error } = await readJson(request);
  if (error) return error;
  const now = deps.now();
  const result = await verifyToken(cfg.secret, "link", body.token, Math.floor(now / 1000));
  if (!result) return fail(400, "invalid_link", "That sign-in link isn't valid. Request a new one.");
  if (result.expired) return fail(410, "expired_link", "That sign-in link has expired. Request a new one.");
  const customer = await currentCustomer(cfg, result.claims);
  if (!customer) {
    return fail(409, "account_changed", "That link no longer matches an account. Request a new link.");
  }
  const session = await signToken(cfg.secret, "session", {
    v: 1,
    cid: customer.id,
    email: result.claims.email,
    exp: Math.floor(now / 1000) + SESSION_TTL_SECONDS,
  });
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(cfg, session, SESSION_TTL_SECONDS) });
}

async function handleMe(request, cfg, deps) {
  const now = deps.now();
  const session = await readSession(request, cfg, now);
  if (session.state !== "ok") return signedOut(cfg, session, {}, 200);
  const customer = await currentCustomer(cfg, session.claims);
  if (!customer) return signedOut(cfg, { state: "invalid" }, { reason: "account_changed" }, 200);
  const model = await loadAccountModel(cfg, customer, now);
  return json({
    signed_in: true,
    preview: cfg.preview,
    session_expires_at: new Date(session.claims.exp * 1000).toISOString(),
    portal_url: cfg.portalUrl,
    license_resend: Boolean(cfg.licenseResendUrl),
    support_email: cfg.supportEmail,
    ...model,
  });
}

async function loadAccountModel(cfg, customer, now) {
  const [subscriptions, orders] = await Promise.all([
    listAll(cfg, "/v1/subscriptions/", { customer_id: customer.id }),
    listAll(cfg, "/v1/orders/", { customer_id: customer.id, sorting: "-created_at" }),
  ]);
  // Polar's 2026-10 Order and Subscription schemas require customer_id. The
  // organization token can read every customer, so a row for someone else is
  // dropped even if the list filter was ignored.
  const owned = (rows) => rows.filter((row) => row && row.customer_id === customer.id);
  return accountModel(customer, owned(subscriptions), owned(orders), now);
}

async function requireSession(request, cfg, deps) {
  const session = await readSession(request, cfg, deps.now());
  if (session.state !== "ok") return { response: signedOut(cfg, session) };
  const customer = await currentCustomer(cfg, session.claims);
  if (!customer) return { response: signedOut(cfg, { state: "invalid" }, { reason: "account_changed" }) };
  return { customer, claims: session.claims };
}

async function handlePortal(request, cfg, url, deps) {
  const auth = await requireSession(request, cfg, deps);
  if (auth.response) return auth.response;
  const session = await polar(cfg, "POST", "/v1/customer-sessions/", {
    body: { customer_id: auth.customer.id, return_url: `${url.origin}/account/` },
  });
  const target = session && session.customer_portal_url;
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    return fail(502, "portal_unavailable", "Polar didn't return a billing link.", { portal_url: cfg.portalUrl });
  }
  if (!PORTAL_ORIGINS.has(parsed.origin)) {
    return fail(502, "portal_unavailable", "Polar didn't return a billing link.", { portal_url: cfg.portalUrl });
  }
  // The URL signs the customer in to Polar for an hour: hand it to the browser
  // once and keep it out of logs.
  return json({ url: parsed.href });
}

// The name and address an invoice for this order would carry, as display
// lines, or null when Polar lacks what it needs to issue one.
export function billingDetails(order) {
  const clean = (value) => (typeof value === "string" ? value.trim().slice(0, 200) : "");
  const name = clean(order && order.billing_name);
  const address = (order && order.billing_address) || {};
  const country = clean(address.country);
  if (!name || !country) return null;
  const cityLine = [clean(address.city), [clean(address.state), clean(address.postal_code)].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  const lines = [clean(address.line1), clean(address.line2), cityLine, country].filter(Boolean);
  return { name, address: lines };
}

function sameBilling(approved, current) {
  if (!approved || typeof approved !== "object" || typeof approved.name !== "string" || !Array.isArray(approved.address)) {
    return false;
  }
  return (
    approved.name === current.name &&
    approved.address.length === current.address.length &&
    approved.address.every((line, i) => line === current.address[i])
  );
}

async function handleInvoice(request, cfg, deps) {
  const auth = await requireSession(request, cfg, deps);
  if (auth.response) return auth.response;
  const { body, error } = await readJson(request);
  if (error) return error;
  const orderId = typeof body.order_id === "string" ? body.order_id : "";
  if (!UUID_RE.test(orderId)) return fail(400, "bad_request", "Unknown invoice.");
  let order;
  try {
    order = await polar(cfg, "GET", `/v1/orders/${orderId}`);
  } catch (err) {
    if (err instanceof PolarError && err.status === 404) return fail(404, "not_found", "Unknown invoice.");
    throw err;
  }
  // The same answer for someone else's order as for a missing one.
  if (!order || order.customer_id !== auth.customer.id) return fail(404, "not_found", "Unknown invoice.");
  const row = invoiceRow(order);
  if (row.invoice === "not_needed") {
    return json({ state: "not_needed", message: "Free orders don't have an invoice." });
  }
  if (row.invoice === "unavailable") {
    return json({ state: "unavailable", message: "This order isn't paid, so there's no invoice yet." });
  }
  if (!order.is_invoice_generated) {
    // Polar can't change an invoice once it is issued, so the first issue is a
    // separate, confirmed step: without issue: true the customer sees the name
    // and address the invoice would carry, and nothing is created.
    const billing = billingDetails(order);
    if (!billing) {
      return json({
        state: "needs_details",
        message: "Polar needs your billing name and address before it can issue this invoice. Add them in billing, then try again.",
      });
    }
    // The issue request carries back the details the customer approved. If
    // the order's details changed since, show the new ones instead of issuing.
    // Polar's issue call takes no precondition, so this narrows the window
    // between the check and the issue but cannot close it.
    const approved = body.issue === true && sameBilling(body.billing, billing);
    if (!approved) {
      const changed = body.issue === true;
      return json({
        state: "confirm",
        billing,
        changed,
        message: changed
          ? "The billing details changed. Check them again before Polar issues this invoice."
          : "Check these details. Polar can't change an invoice after it is issued.",
      });
    }
    try {
      await polar(cfg, "POST", `/v1/orders/${orderId}/invoice`);
    } catch (err) {
      // Polar 2026-10: 422 means the billing name or address is missing.
      // 409 means the order is not eligible, which billing details will not fix.
      if (err instanceof PolarError && err.status === 422) {
        return json({
          state: "needs_details",
          message: "Polar needs your billing name and address before it can issue this invoice. Add them in billing, then try again.",
        });
      }
      if (err instanceof PolarError && err.status === 409) {
        return json({
          state: "unavailable",
          message: "Polar can't issue an invoice for this order. Use billing if you need a receipt.",
        });
      }
      throw err;
    }
    return json({ state: "generating", message: "Polar is preparing this invoice. Try again in a minute." });
  }
  let invoice;
  try {
    invoice = await polar(cfg, "GET", `/v1/orders/${orderId}/invoice`);
  } catch (err) {
    // 404 is the not-ready response. 422 is HTTPValidationError, a request
    // that will not succeed by waiting.
    if (err instanceof PolarError && err.status === 404) {
      return json({ state: "generating", message: "Polar is preparing this invoice. Try again in a minute." });
    }
    if (err instanceof PolarError && err.status === 422) {
      return json({
        state: "unavailable",
        message: "That invoice isn't available right now. Use billing if you need a receipt.",
      });
    }
    throw err;
  }
  // 404 above is the not-ready response. A 200 whose URL is missing or not
  // https will not become an invoice by waiting.
  let parsed;
  try {
    parsed = new URL(invoice && invoice.url);
  } catch {
    return json({
      state: "unavailable",
      message: "That invoice isn't available right now. Use billing if you need a receipt.",
    });
  }
  if (parsed.protocol !== "https:") {
    return json({
      state: "unavailable",
      message: "That invoice isn't available right now. Use billing if you need a receipt.",
    });
  }
  return json({ state: "ready", url: parsed.href });
}

async function handleLicense(request, env, cfg, deps) {
  const auth = await requireSession(request, cfg, deps);
  if (auth.response) return auth.response;
  if (!cfg.licenseResendUrl) {
    return fail(503, "license_resend_unavailable", "Email us and we'll resend your license.", {
      support_email: cfg.supportEmail,
    });
  }
  // Only a license that was issued can be sent again. A pending first payment
  // or an expired plan has nothing to resend.
  const model = await loadAccountModel(cfg, auth.customer, deps.now());
  if (!model.plans.some((plan) => GRANTED_LICENSES.has(plan.license))) {
    return fail(409, "no_license", "There's no current license on this account to send.");
  }
  let res;
  try {
    res = await fetch(cfg.licenseResendUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: auth.claims.email }),
      signal: AbortSignal.timeout(POLAR_TIMEOUT_MS),
    });
  } catch {
    res = null;
  }
  if (res && res.status === 429) {
    return fail(429, "rate_limited", "We just sent it. Wait a few minutes before asking again.");
  }
  if (!res || !res.ok) {
    return fail(502, "license_resend_failed", "We couldn't resend it right now. Email us and we'll send it.", {
      support_email: cfg.supportEmail,
    });
  }
  return json({ ok: true, message: LICENSE_ACCEPTED }, 202);
}

function handleSignOut(cfg) {
  return new Response(null, { status: 204, headers: { ...NO_STORE, "Set-Cookie": clearSessionCookie(cfg) } });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function handlePreviewOutbox() {
  const rows = previewOutbox
    .map(
      (m) => `<article><h2>${escapeHtml(m.subject)}</h2><p>To ${escapeHtml(m.to)} · ${escapeHtml(m.sent_at)}</p>` +
        `<pre>${escapeHtml(m.text)}</pre>` +
        (m.link ? `<p><a href="${escapeHtml(m.link)}">Open sign-in link</a></p>` : "") +
        "</article>"
    )
    .join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Preview inbox</title>` +
    `<style>body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;background:#0b0f14;color:#e6edf3}article{border:1px solid #30363d;border-radius:8px;padding:1rem;margin:1rem 0}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#7ee787}</style></head>` +
    `<body><h1>Preview inbox</h1><p>Mail the sandbox preview would have sent. Nothing here left this machine.</p>${rows || "<p>No mail yet.</p>"}</body></html>`;
  return new Response(html, {
    headers: { ...NO_STORE, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" },
  });
}

// ── Router ─────────────────────────────────────────────────────

const ROUTES = {
  "GET me": "me",
  "POST sign-in": "signIn",
  "POST session": "session",
  "POST portal": "portal",
  "POST invoice": "invoice",
  "POST license": "license",
  "POST sign-out": "signOut",
  "GET preview-outbox": "outbox",
};

export async function handleAccount(request, env, ctx, overrides = {}) {
  const url = new URL(request.url);
  const deps = { now: Date.now, verifyTurnstile: () => false, ...overrides };
  const route = ROUTES[`${request.method} ${url.pathname.slice(ACCOUNT_PREFIX.length)}`];
  if (!route) return fail(404, "not_found", "Not found.");
  const cfg = accountConfig(env, url);
  if (cfg.problem) console.error("account: disabled by configuration:", cfg.problem);
  if (route === "outbox") return cfg.preview && !cfg.problem ? handlePreviewOutbox() : fail(404, "not_found", "Not found.");
  if (!cfg.enabled) return unavailable(cfg);
  if (request.method === "POST" && !sameOrigin(request, url)) {
    return fail(403, "forbidden", "Cross-site request refused.");
  }
  try {
    switch (route) {
      case "me":
        return await handleMe(request, cfg, deps);
      case "signIn":
        return await handleSignIn(request, env, ctx, cfg, url, deps);
      case "session":
        return await handleSession(request, cfg, deps);
      case "portal":
        return await handlePortal(request, cfg, url, deps);
      case "invoice":
        return await handleInvoice(request, cfg, deps);
      case "license":
        return await handleLicense(request, env, cfg, deps);
      case "signOut":
        return handleSignOut(cfg);
    }
  } catch (err) {
    console.error("account: request failed:", err instanceof PolarError ? err.message : "error");
    return fail(502, "upstream_unavailable", "Polar didn't answer. Try again, or use the billing portal directly.", {
      portal_url: cfg.portalUrl,
    });
  }
  return fail(404, "not_found", "Not found.");
}

// Test hook: read and clear the preview outbox.
export function drainPreviewOutbox() {
  return previewOutbox.splice(0, previewOutbox.length);
}
