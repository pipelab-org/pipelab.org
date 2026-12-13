import assert from "node:assert/strict";
import test from "node:test";

import worker from "../src/worker.js";
import {
  accountConfig,
  accountModel,
  drainPreviewOutbox,
  handleAccount,
  signToken,
} from "../src/account.js";

const ORIGIN = "https://pipelab.org";
const SECRET = "s".repeat(48);
const POLAR_TOKEN = "polar_oat_test_token_value";
const CID = "11111111-1111-4111-8111-111111111111";
const OTHER_CID = "22222222-2222-4222-8222-222222222222";
const ORDER_ID = "33333333-3333-4333-8333-333333333333";
const NOW = Date.parse("2026-12-12T12:00:00Z");

const ENV = {
  POLAR_ACCESS_TOKEN: POLAR_TOKEN,
  ACCOUNT_SESSION_SECRET: SECRET,
  RESEND_API_KEY: "resend-test-key",
  TURNSTILE_SECRET_KEY: "turnstile-test-secret",
};

function customer(overrides = {}) {
  return { id: CID, email: "buyer@example.com", name: "Test Buyer", deleted_at: null, ...overrides };
}

// A minimal Polar and Resend stand-in. Every request is recorded so tests can
// assert what the Worker sent.
function fakeUpstream(state = {}) {
  const calls = [];
  const db = {
    customers: [customer()],
    subscriptions: [],
    orders: [],
    ...state,
  };
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, headers: init.headers || {}, body });
    if (url.hostname === "api.resend.com") return Response.json({ id: "email" });
    if (url.hostname === "license.example.test") {
      return new Response(null, { status: db.licenseStatus || 202 });
    }
    if (db.polarDown) throw new Error("network down");
    const path = url.pathname;
    if (method === "GET" && path === "/v1/customers/") {
      const email = url.searchParams.get("email");
      return Response.json({ items: db.customers.filter((c) => c.email.toLowerCase() === email), pagination: { max_page: 1 } });
    }
    let m = path.match(/^\/v1\/customers\/([^/]+)$/);
    if (method === "GET" && m) {
      const found = db.customers.find((c) => c.id === m[1]);
      if (!found) return new Response("{}", { status: 404 });
      return Response.json(db.rewriteCustomerId ? { ...found, id: db.rewriteCustomerId } : found);
    }
    if (method === "GET" && path === "/v1/subscriptions/") {
      const items = db.leakRows ? db.subscriptions : db.subscriptions.filter((s) => s.customer_id === url.searchParams.get("customer_id"));
      return Response.json({ items, pagination: { max_page: 1 } });
    }
    if (method === "GET" && path === "/v1/orders/") {
      const items = db.leakRows ? db.orders : db.orders.filter((o) => o.customer_id === url.searchParams.get("customer_id"));
      return Response.json({ items, pagination: { max_page: 1 } });
    }
    m = path.match(/^\/v1\/orders\/([^/]+)$/);
    if (method === "GET" && m) {
      const found = db.orders.find((o) => o.id === m[1]);
      return found ? Response.json(found) : new Response("{}", { status: 404 });
    }
    m = path.match(/^\/v1\/orders\/([^/]+)\/invoice$/);
    if (m && method === "POST") return new Response(null, { status: db.generateStatus || 202 });
    if (m && method === "GET") {
      if (db.invoiceGetStatus) return new Response("{}", { status: db.invoiceGetStatus });
      return Response.json({ url: db.invoiceUrl || "https://invoices.polar.sh/test.pdf" });
    }
    if (method === "POST" && path === "/v1/customer-sessions/") {
      return Response.json({
        token: "polar_mst_secret",
        customer_portal_url: db.portalUrl || "https://polar.sh/pipelock/portal?customer_session_token=polar_mst_secret",
      }, { status: db.sessionStatus || 200 });
    }
    return new Response("{}", { status: 500 });
  };
  return { calls, db, fetchImpl };
}

async function withFetch(fetchImpl, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

function post(path, body, { origin = ORIGIN, cookie, host = ORIGIN, contentType = "application/json" } = {}) {
  const headers = { "Content-Type": contentType };
  if (origin) headers.Origin = origin;
  if (cookie) headers.Cookie = cookie;
  return new Request(`${host}/api/account/${path}`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function get(path, { cookie, host = ORIGIN } = {}) {
  return new Request(`${host}/api/account/${path}`, { headers: cookie ? { Cookie: cookie } : {} });
}

const deps = (extra = {}) => ({ now: () => NOW, verifyTurnstile: async () => true, ...extra });

async function sessionCookie(claims = {}) {
  const value = await signToken(SECRET, "session", {
    v: 1, cid: CID, email: "buyer@example.com", exp: Math.floor(NOW / 1000) + 600, ...claims,
  });
  return `__Host-pl_account=${value}`;
}

async function linkToken(claims = {}) {
  return signToken(SECRET, "link", {
    v: 1, cid: CID, email: "buyer@example.com", exp: Math.floor(NOW / 1000) + 600, ...claims,
  });
}

// ── Configuration ──────────────────────────────────────────────

test("account routes answer 503 with the hosted portal while unconfigured", async () => {
  const res = await worker.fetch(get("me"), {}, undefined);
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.enabled, false);
  assert.equal(body.portal_url, "https://polar.sh/pipelock/portal");
  assert.equal(res.headers.get("Cache-Control"), "no-store");
});

test("preview mode refuses production hosts and the production Polar API", () => {
  const sandbox = { ...ENV, ACCOUNT_MODE: "preview", POLAR_API_BASE: "https://sandbox-api.polar.sh" };
  assert.equal(accountConfig(sandbox, new URL("https://pipelab.org/")).enabled, false);
  assert.equal(accountConfig(sandbox, new URL("http://192.0.2.10:8790/")).enabled, true);
  const live = { ...ENV, ACCOUNT_MODE: "preview" };
  assert.equal(accountConfig(live, new URL("http://192.0.2.10:8790/")).enabled, false);
  const typo = { ...ENV, ACCOUNT_MODE: "previwe", POLAR_API_BASE: "https://sandbox-api.polar.sh" };
  assert.equal(accountConfig(typo, new URL("http://192.0.2.10:8790/")).enabled, false);
});

test("production mode refuses loopback and sandbox APIs on pipelab.org, and short secrets", () => {
  const url = new URL("https://pipelab.org/");
  assert.equal(accountConfig({ ...ENV, POLAR_API_BASE: "http://127.0.0.1:9000" }, url).enabled, false);
  assert.equal(accountConfig({ ...ENV, POLAR_API_BASE: "https://sandbox-api.polar.sh" }, url).enabled, false);
  assert.equal(accountConfig({ ...ENV, ACCOUNT_SESSION_SECRET: "short" }, url).enabled, false);
  assert.equal(accountConfig({ ...ENV, RESEND_API_KEY: "" }, url).enabled, false);
  assert.equal(accountConfig(ENV, url).enabled, true);
});

test("account routes skip the open CORS preflight", async () => {
  const res = await worker.fetch(new Request(`${ORIGIN}/api/account/me`, { method: "OPTIONS" }), ENV);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal(res.status, 404);
});

// ── Sign-in ────────────────────────────────────────────────────

test("sign-in mails a fragment link to an exact single match and says nothing about existence", async () => {
  const up = fakeUpstream({ customers: [customer({ email: "Buyer@Example.com" })] });
  const res = await withFetch(up.fetchImpl, () =>
    handleAccount(post("sign-in", { email: "  BUYER@example.com ", turnstile: "t" }), ENV, undefined, deps()));
  assert.equal(res.status, 202);
  const body = await res.json();
  const mail = up.calls.find((c) => c.url.hostname === "api.resend.com");
  assert.deepEqual(mail.body.to, ["buyer@example.com"]);
  assert.match(mail.body.text, /https:\/\/pipelab\.org\/account\/#signin=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
  const lookup = up.calls.find((c) => c.url.pathname === "/v1/customers/");
  assert.equal(lookup.url.searchParams.get("email"), "buyer@example.com");
  assert.equal(lookup.headers["Polar-Version"], "2026-10");
  assert.equal(lookup.headers.Authorization, `Bearer ${POLAR_TOKEN}`);

  const none = fakeUpstream({ customers: [] });
  const res2 = await withFetch(none.fetchImpl, () =>
    handleAccount(post("sign-in", { email: "nobody@example.com", turnstile: "t" }), ENV, undefined, deps()));
  assert.equal(res2.status, 202);
  assert.deepEqual(await res2.json(), body, "same answer whether or not the address has a purchase");
  const noneMail = none.calls.find((c) => c.url.hostname === "api.resend.com");
  assert.match(noneMail.body.subject, /no purchase found/);
  assert.doesNotMatch(noneMail.body.text, /#signin=/);
});

test("sign-in refuses to pick between duplicate or deleted billing records", async () => {
  const up = fakeUpstream({
    customers: [customer(), customer({ id: OTHER_CID }), customer({ id: "44444444-4444-4444-8444-444444444444", deleted_at: "2026-01-01T00:00:00Z" })],
  });
  const res = await withFetch(up.fetchImpl, () =>
    handleAccount(post("sign-in", { email: "buyer@example.com", turnstile: "t" }), ENV, undefined, deps()));
  assert.equal(res.status, 202);
  const mail = up.calls.find((c) => c.url.hostname === "api.resend.com");
  assert.match(mail.body.subject, /needs a hand/);
  assert.doesNotMatch(mail.body.text, /#signin=/);

  const deletedOnly = fakeUpstream({ customers: [customer({ deleted_at: "2026-01-01T00:00:00Z" })] });
  await withFetch(deletedOnly.fetchImpl, () =>
    handleAccount(post("sign-in", { email: "buyer@example.com", turnstile: "t" }), ENV, undefined, deps()));
  const deletedMail = deletedOnly.calls.find((c) => c.url.hostname === "api.resend.com");
  assert.match(deletedMail.body.subject, /no purchase found/);
});

test("sign-in validates email, Turnstile, origin and content type before any lookup", async () => {
  const up = fakeUpstream();
  await withFetch(up.fetchImpl, async () => {
    let res = await handleAccount(post("sign-in", { email: "not-an-email", turnstile: "t" }), ENV, undefined, deps());
    assert.equal(res.status, 400);
    res = await handleAccount(post("sign-in", { email: "buyer@example.com", turnstile: "t" }), ENV, undefined,
      deps({ verifyTurnstile: async () => false }));
    assert.equal(res.status, 403);
    res = await handleAccount(post("sign-in", { email: "buyer@example.com" }), ENV, undefined, deps({ verifyTurnstile: async () => true }));
    assert.equal(res.status, 403, "a missing Turnstile token fails without calling the verifier");
    res = await handleAccount(post("sign-in", { email: "buyer@example.com", turnstile: "t" }, { origin: "https://evil.example" }), ENV, undefined, deps());
    assert.equal(res.status, 403);
    res = await handleAccount(post("sign-in", { email: "buyer@example.com", turnstile: "t" }, { origin: null }), ENV, undefined, deps());
    assert.equal(res.status, 403);
    res = await handleAccount(post("sign-in", "email=buyer%40example.com", { contentType: "application/x-www-form-urlencoded" }), ENV, undefined, deps());
    assert.equal(res.status, 415);
    res = await handleAccount(post("sign-in", "x".repeat(5000)), ENV, undefined, deps());
    assert.equal(res.status, 413);
  });
  assert.equal(up.calls.length, 0);
});

test("preview mode keeps sign-in mail in the local outbox", async () => {
  drainPreviewOutbox();
  const env = { POLAR_ACCESS_TOKEN: POLAR_TOKEN, ACCOUNT_SESSION_SECRET: SECRET, ACCOUNT_MODE: "preview", POLAR_API_BASE: "https://sandbox-api.polar.sh" };
  const up = fakeUpstream();
  const host = "http://192.0.2.10:8790";
  const res = await withFetch(up.fetchImpl, () =>
    handleAccount(post("sign-in", { email: "buyer@example.com" }, { origin: host, host }), env, undefined, deps({ verifyTurnstile: async () => false })));
  assert.equal(res.status, 202);
  assert.equal(up.calls.some((c) => c.url.hostname === "api.resend.com"), false);
  assert.ok(up.calls.every((c) => c.url.origin === "https://sandbox-api.polar.sh"));
  const [mail] = drainPreviewOutbox();
  assert.match(mail.link, /^http:\/\/192\.0\.2\.10:8790\/account\/#signin=/);

  const outbox = await handleAccount(get("preview-outbox", { host }), env, undefined, deps());
  assert.equal(outbox.status, 200);
  const prod = await handleAccount(get("preview-outbox"), { ...env }, undefined, deps());
  assert.equal(prod.status, 404, "no outbox on the production host");
  const live = await handleAccount(get("preview-outbox", { host }), ENV, undefined, deps());
  assert.equal(live.status, 404, "no outbox outside preview mode");
});

// ── Session ────────────────────────────────────────────────────

test("a valid link sets a host-only, HttpOnly, Secure, strict session cookie", async () => {
  const up = fakeUpstream();
  const res = await withFetch(up.fetchImpl, async () =>
    handleAccount(post("session", { token: await linkToken() }), ENV, undefined, deps()));
  assert.equal(res.status, 200);
  const cookie = res.headers.get("Set-Cookie");
  assert.match(cookie, /^__Host-pl_account=[^;]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=3600; Secure$/);
  assert.doesNotMatch(cookie, /polar_/);
});

test("expired, tampered and cross-purpose links are refused", async () => {
  const up = fakeUpstream();
  await withFetch(up.fetchImpl, async () => {
    let res = await handleAccount(post("session", { token: await linkToken({ exp: Math.floor(NOW / 1000) - 1 }) }), ENV, undefined, deps());
    assert.equal(res.status, 410);
    const good = await linkToken();
    const [payload, mac] = good.split(".");
    const forged = Buffer.from(JSON.stringify({ v: 1, cid: OTHER_CID, email: "buyer@example.com", exp: 9e9 })).toString("base64url");
    res = await handleAccount(post("session", { token: `${forged}.${mac}` }), ENV, undefined, deps());
    assert.equal(res.status, 400);
    res = await handleAccount(post("session", { token: `${payload}.${mac.slice(0, -2)}AA` }), ENV, undefined, deps());
    assert.equal(res.status, 400);
    const sessionValue = (await sessionCookie()).split("=")[1];
    res = await handleAccount(post("session", { token: sessionValue }), ENV, undefined, deps());
    assert.equal(res.status, 400, "a session cookie is not a sign-in link");
    res = await handleAccount(post("session", { token: 42 }), ENV, undefined, deps());
    assert.equal(res.status, 400);
  });
});

test("a link stops working when Polar returns a different customer id", async () => {
  const up = fakeUpstream({ rewriteCustomerId: OTHER_CID });
  const res = await withFetch(up.fetchImpl, async () =>
    handleAccount(post("session", { token: await linkToken() }), ENV, undefined, deps()));
  assert.equal(res.status, 409);
  assert.equal(res.headers.get("Set-Cookie"), null);
});

test("a link stops working when the billing email changes or the customer is deleted", async () => {
  const changed = fakeUpstream({ customers: [customer({ email: "new@example.com" })] });
  let res = await withFetch(changed.fetchImpl, async () =>
    handleAccount(post("session", { token: await linkToken() }), ENV, undefined, deps()));
  assert.equal(res.status, 409);
  const gone = fakeUpstream({ customers: [] });
  res = await withFetch(gone.fetchImpl, async () =>
    handleAccount(post("session", { token: await linkToken() }), ENV, undefined, deps()));
  assert.equal(res.status, 409);
});

test("me reports signed-out, expired and changed sessions distinctly", async () => {
  const up = fakeUpstream();
  await withFetch(up.fetchImpl, async () => {
    let res = await handleAccount(get("me"), ENV, undefined, deps());
    assert.equal(res.status, 200);
    let body = await res.json();
    assert.equal(body.signed_in, false);
    assert.equal(body.reason, "signed_out");
    assert.equal(res.headers.get("Set-Cookie"), null);

    res = await handleAccount(get("me", { cookie: await sessionCookie({ exp: Math.floor(NOW / 1000) - 5 }) }), ENV, undefined, deps());
    body = await res.json();
    assert.equal(body.signed_in, false);
    assert.equal(body.reason, "expired");
    assert.match(res.headers.get("Set-Cookie"), /Max-Age=0/);

    res = await handleAccount(get("me", { cookie: "__Host-pl_account=garbage.value" }), ENV, undefined, deps());
    assert.equal((await res.json()).signed_in, false);
    assert.match(res.headers.get("Set-Cookie"), /Max-Age=0/);

    const linkAsCookie = await linkToken();
    res = await handleAccount(get("me", { cookie: `__Host-pl_account=${linkAsCookie}` }), ENV, undefined, deps());
    assert.equal((await res.json()).signed_in, false, "a sign-in link is not a session");
    assert.equal(up.calls.length, 0, "no Polar call without a valid session");

    res = await handleAccount(post("invoice", { order_id: ORDER_ID }, { cookie: await sessionCookie({ exp: Math.floor(NOW / 1000) - 5 }) }), ENV, undefined, deps());
    assert.equal(res.status, 401, "actions refuse an expired session");
  });
  const changed = fakeUpstream({ customers: [customer({ email: "new@example.com" })] });
  const res = await withFetch(changed.fetchImpl, async () =>
    handleAccount(get("me", { cookie: await sessionCookie() }), ENV, undefined, deps()));
  const body = await res.json();
  assert.equal(body.signed_in, false);
  assert.equal(body.reason, "account_changed");
  assert.match(res.headers.get("Set-Cookie"), /Max-Age=0/);
});

test("me drops rows Polar returned for someone else or for nobody", async () => {
  const foreignOrder = "44444444-4444-4444-8444-444444444444";
  const up = fakeUpstream({
    leakRows: true,
    subscriptions: [
      { id: "s1", customer_id: CID, status: "active", product: { name: "Pro", metadata: { pipelock_tier: "pro" } } },
      { id: "s2", customer_id: OTHER_CID, status: "active", product: { name: "Other", metadata: {} } },
      { id: "s3", status: "active", product: { name: "No owner", metadata: {} } },
    ],
    orders: [
      { id: ORDER_ID, customer_id: CID, status: "paid", total_amount: 4900, currency: "usd", created_at: "2026-11-12T00:00:00Z", billing_reason: "purchase", product: { name: "Pro", metadata: { pipelock_tier: "pro" } } },
      { id: foreignOrder, customer_id: OTHER_CID, status: "paid", total_amount: 100, currency: "usd", created_at: "2026-12-01T00:00:00Z", billing_reason: "purchase", product: { name: "Foreign", metadata: {} } },
    ],
  });
  const res = await withFetch(up.fetchImpl, async () =>
    handleAccount(get("me", { cookie: await sessionCookie() }), ENV, undefined, deps()));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(body.plans.map((p) => p.id).sort(), ["s1", ORDER_ID].sort());
  assert.deepEqual(body.invoices.map((i) => i.id), [ORDER_ID]);
});

test("me returns only the signed-in customer's plans and invoices", async () => {
  const up = fakeUpstream({
    subscriptions: [
      { id: "s1", customer_id: CID, status: "active", cancel_at_period_end: false, current_period_end: "2027-01-12T00:00:00Z", started_at: "2026-11-12T00:00:00Z", recurring_interval: "month", amount: 4900, currency: "usd", product: { name: "Founding Pro Monthly", metadata: { pipelock_tier: "founding_pro" } } },
      { id: "s2", customer_id: OTHER_CID, status: "active", product: { name: "Other", metadata: {} } },
    ],
    orders: [
      { id: ORDER_ID, customer_id: CID, status: "paid", total_amount: 4900, currency: "usd", created_at: "2026-11-12T00:00:00Z", subscription_id: "s1", billing_reason: "subscription_create", is_invoice_generated: true, product: { name: "Founding Pro Monthly", metadata: { pipelock_tier: "founding_pro" } } },
    ],
  });
  const res = await withFetch(up.fetchImpl, async () =>
    handleAccount(get("me", { cookie: await sessionCookie() }), ENV, undefined, deps()));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.email, "buyer@example.com");
  assert.equal(body.plans.length, 1);
  assert.equal(body.plans[0].status, "active");
  assert.equal(body.plans[0].license, "issued");
  assert.equal(body.invoices.length, 1);
  assert.equal(body.invoices[0].invoice, "ready");
  assert.equal(body.license_resend, false);
  assert.equal(JSON.stringify(body).includes(POLAR_TOKEN), false);
  for (const call of up.calls.filter((c) => c.url.pathname !== `/v1/customers/${CID}`)) {
    assert.equal(call.url.searchParams.get("customer_id"), CID);
  }
});

// ── Plan model ─────────────────────────────────────────────────

test("plan model covers trial, paid, canceling, payment trouble and ended plans", () => {
  const product = (tier, name = tier) => ({ name, metadata: tier ? { pipelock_tier: tier } : {} });
  const model = accountModel(customer(), [
    { id: "a", status: "active", cancel_at_period_end: false, current_period_end: "2027-12-01T00:00:00Z", started_at: "2026-12-01T00:00:00Z", recurring_interval: "year", amount: 49000, product: product("founding_pro") },
    { id: "b", status: "active", cancel_at_period_end: true, current_period_end: "2027-01-01T00:00:00Z", started_at: "2026-10-01T00:00:00Z", product: product("pro") },
    { id: "c", status: "past_due", current_period_end: "2026-12-20T00:00:00Z", started_at: "2026-09-01T00:00:00Z", product: product("pro") },
    { id: "d", status: "canceled", ended_at: "2026-06-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z", product: product("pro") },
    { id: "e", status: "active", started_at: "2026-12-01T00:00:00Z", product: product("trial") },
    { id: "f", status: "active", started_at: "2026-10-01T00:00:00Z", product: product("trial") },
    { id: "g", status: "trialing", trial_end: "2026-12-30T00:00:00Z", started_at: "2026-12-01T00:00:00Z", product: product("") },
  ], [
    { id: "o1", status: "paid", total_amount: 0, created_at: "2026-12-05T00:00:00Z", billing_reason: "purchase", product: product("trial") },
    { id: "o2", status: "paid", total_amount: 500000, created_at: "2026-08-01T00:00:00Z", billing_reason: "purchase", product: product("enterprise_eval") },
    { id: "o3", status: "refunded", total_amount: 500000, created_at: "2026-11-20T00:00:00Z", billing_reason: "purchase", product: product("enterprise_eval") },
    { id: "o4", status: "pending", total_amount: 4900, created_at: "2026-12-10T00:00:00Z", subscription_id: "a", billing_reason: "subscription_cycle", product: product("founding_pro") },
    { id: "o5", status: "paid", total_amount: 4900, created_at: "2026-11-10T00:00:00Z", subscription_id: "a", billing_reason: "subscription_create", is_invoice_generated: false, product: product("founding_pro") },
    { id: "o6", status: "draft", total_amount: 4900, created_at: "2026-12-11T00:00:00Z", subscription_id: "a", product: product("founding_pro") },
    { id: "o7", status: "draft", total_amount: 4900, created_at: "2026-12-11T00:00:00Z", billing_reason: "purchase", product: product("pro") },
    { id: "o8", status: "pending", total_amount: 4900, created_at: "2026-12-10T00:00:00Z", billing_reason: "purchase", product: product("pro") },
    { id: "o9", status: "partially_refunded", total_amount: 4900, created_at: "2026-12-01T00:00:00Z", billing_reason: "purchase", product: product("pro") },
    { id: "o10", status: "partially_refunded", total_amount: 500000, created_at: "2026-08-01T00:00:00Z", billing_reason: "purchase", product: product("enterprise_eval") },
  ], NOW);
  const byId = Object.fromEntries(model.plans.map((p) => [p.id, p]));
  assert.equal(byId.a.status, "active");
  assert.equal(byId.a.renews, true);
  assert.equal(byId.b.status, "canceling");
  assert.equal(byId.b.access_until, "2027-01-01T00:00:00.000Z");
  assert.equal(byId.c.status, "attention");
  assert.equal(byId.c.license, "at_risk");
  assert.equal(byId.d.status, "ended");
  assert.equal(byId.d.license, "expired");
  assert.equal(byId.e, undefined, "a live paid plan replaces the free trial");
  assert.equal(byId.f, undefined, "an old trial is not listed next to a live paid plan");
  assert.equal(byId.o1, undefined, "a one-time trial is replaced by a live paid plan too");
  assert.equal(byId.g.status, "trial");
  assert.equal(byId.g.license, "not_included", "products without a Pipelock tier carry no license");
  assert.equal(byId.o2.status, "ended", "a 60-day evaluation from August has ended");
  assert.equal(byId.o3.status, "ended");
  assert.equal(byId.o4, undefined, "subscription renewals are invoices, not plans");
  assert.equal(model.plans[0].status, "attention", "plans needing action sort first");
  const invoices = Object.fromEntries(model.invoices.map((i) => [i.id, i]));
  assert.equal(invoices.o1.invoice, "not_needed");
  assert.equal(invoices.o4.invoice, "unavailable");
  assert.equal(invoices.o5.invoice, "on_request");
  assert.equal(invoices.o3.invoice, "on_request");
  assert.equal(invoices.o6, undefined, "drafts are hidden");
  assert.equal(byId.o7, undefined, "a draft checkout is not a plan");
  assert.equal(byId.o8.status, "attention");
  assert.equal(byId.o8.license, "pending", "an unpaid one-time order has no license yet");
  assert.equal(byId.o9.status, "attention");
  assert.equal(byId.o9.license, "at_risk", "a partial refund of a current one-time purchase is still a license");
  assert.equal(byId.o10.status, "ended", "a partial refund does not keep a finished term alive");
  assert.equal(byId.o10.license, "expired");
});

test("trials show their own state until a paid plan is live, and stay listed as invoices", () => {
  const product = (tier) => ({ name: tier, metadata: { pipelock_tier: tier } });
  const trialOnly = accountModel(customer(), [
    { id: "e", status: "active", started_at: "2026-12-01T00:00:00Z", product: product("trial") },
    { id: "f", status: "active", started_at: "2026-10-01T00:00:00Z", product: product("trial") },
  ], [
    { id: "o1", status: "paid", total_amount: 0, created_at: "2026-12-05T00:00:00Z", billing_reason: "purchase", product: product("trial") },
  ], NOW);
  const byId = Object.fromEntries(trialOnly.plans.map((p) => [p.id, p]));
  assert.equal(byId.e.status, "trial");
  assert.equal(byId.e.access_until, "2026-12-31T00:00:00.000Z");
  assert.equal(byId.f.status, "ended", "the card-free trial ends 30 days after it starts");
  assert.equal(byId.o1.status, "trial");

  const endedPaid = accountModel(customer(), [
    { id: "d", status: "canceled", ended_at: "2026-06-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z", product: product("pro") },
  ], [
    { id: "o1", status: "paid", total_amount: 0, created_at: "2026-12-05T00:00:00Z", billing_reason: "purchase", product: product("trial") },
  ], NOW);
  assert.deepEqual(endedPaid.plans.map((p) => p.id).sort(), ["d", "o1"], "an ended paid plan does not hide a current trial");

  const upgraded = accountModel(customer(), [
    { id: "s", status: "active", current_period_end: "2027-01-01T00:00:00Z", started_at: "2026-12-06T00:00:00Z", product: product("founding_pro") },
  ], [
    { id: "o1", status: "paid", total_amount: 0, created_at: "2026-12-05T00:00:00Z", billing_reason: "purchase", product: product("trial") },
  ], NOW);
  assert.deepEqual(upgraded.plans.map((p) => p.id), ["s"]);
  assert.deepEqual(upgraded.invoices.map((i) => i.id), ["o1"], "the $0 trial order is still in the invoice list");
});

test("unpaid subscriptions are revoked, and a pending purchase does not replace a trial", () => {
  const product = (tier) => ({ name: tier, metadata: { pipelock_tier: tier } });
  const revoked = accountModel(customer(), [
    { id: "u", status: "unpaid", current_period_end: "2027-01-01T00:00:00Z", started_at: "2026-10-01T00:00:00Z", product: product("pro") },
  ], [], NOW);
  assert.equal(revoked.plans[0].status, "ended", "Polar revokes access when retries are exhausted");
  assert.equal(revoked.plans[0].license, "expired");
  assert.equal(revoked.plans[0].access_until, null, "no future period end is shown as the end date");

  const pending = accountModel(customer(), [], [
    { id: "o1", status: "paid", total_amount: 0, created_at: "2026-12-05T00:00:00Z", billing_reason: "purchase", product: product("trial") },
    { id: "o8", status: "pending", total_amount: 500000, created_at: "2026-12-10T00:00:00Z", billing_reason: "purchase", product: product("enterprise_eval") },
  ], NOW);
  const ids = pending.plans.map((p) => p.id).sort();
  assert.deepEqual(ids, ["o1", "o8"], "the trial stays while the purchase is unpaid");
});

test("a paid plan still in its trial replaces the free trial", () => {
  const product = (tier) => ({ name: tier, metadata: { pipelock_tier: tier } });
  const model = accountModel(customer(), [
    { id: "paid", status: "trialing", trial_end: "2026-12-30T00:00:00Z", current_period_end: "2026-12-30T00:00:00Z", started_at: "2026-12-06T00:00:00Z", product: product("founding_pro") },
  ], [
    { id: "o1", status: "paid", total_amount: 0, created_at: "2026-12-05T00:00:00Z", billing_reason: "purchase", product: product("trial") },
  ], NOW);
  assert.deepEqual(model.plans.map((p) => p.id), ["paid"], "the card-free trial is no longer a current plan");
  assert.equal(model.plans[0].status, "trial");
  assert.equal(model.plans[0].license, "issued");
  assert.deepEqual(model.invoices.map((i) => i.id), ["o1"], "the $0 trial order stays in the invoice list");
});

test("a first payment that has not gone through promises no license", () => {
  const product = (tier) => ({ name: tier, metadata: { pipelock_tier: tier } });
  const model = accountModel(customer(), [
    { id: "inc", status: "incomplete", current_period_end: "2027-01-01T00:00:00Z", started_at: "2026-12-10T00:00:00Z", product: product("founding_pro") },
  ], [
    { id: "o1", status: "paid", total_amount: 0, created_at: "2026-12-05T00:00:00Z", billing_reason: "purchase", product: product("trial") },
  ], NOW);
  const byId = Object.fromEntries(model.plans.map((p) => [p.id, p]));
  assert.equal(byId.inc.status, "attention");
  assert.equal(byId.inc.license, "pending", "Polar has granted nothing for an incomplete subscription");
  assert.equal(byId.inc.access_until, null, "no access end is claimed");
  assert.equal(byId.o1.status, "trial", "an incomplete paid plan does not replace the current trial");

  const trialProduct = accountModel(customer(), [
    { id: "trial-inc", status: "incomplete", current_period_end: "2027-01-01T00:00:00Z", started_at: "2026-12-01T00:00:00Z", product: product("trial") },
  ], [], NOW);
  assert.equal(trialProduct.plans[0].status, "attention", "an incomplete trial product is not a live trial");
  assert.equal(trialProduct.plans[0].license, "pending");
  assert.equal(trialProduct.plans[0].access_until, null, "no trial end is claimed before the payment");
});

test("free-trial payment trouble keeps its own state, and unpaid one-time orders say so", () => {
  const product = (tier) => ({ name: tier || "Other", metadata: tier ? { pipelock_tier: tier } : {} });
  const model = accountModel(customer(), [
    { id: "pd", status: "past_due", current_period_end: "2026-12-20T00:00:00Z", started_at: "2026-12-01T00:00:00Z", product: product("trial") },
    { id: "pa", status: "paused", started_at: "2026-12-01T00:00:00Z", product: product("trial") },
  ], [
    { id: "u", status: "pending", total_amount: 1000, created_at: "2026-12-10T00:00:00Z", billing_reason: "purchase", product: product("") },
    { id: "pr", status: "partially_refunded", total_amount: 1000, created_at: "2026-12-10T00:00:00Z", billing_reason: "purchase", product: product("") },
  ], NOW);
  const byId = Object.fromEntries(model.plans.map((p) => [p.id, p]));
  assert.equal(byId.pd.status, "attention", "a free-trial subscription in payment trouble is not a no-charge trial");
  assert.equal(byId.pd.license, "at_risk");
  assert.equal(byId.pd.access_until, "2026-12-31T00:00:00.000Z", "payment trouble still ends on the 30-day trial term");
  assert.equal(byId.pa.status, "paused");
  assert.equal(byId.pa.access_until, "2026-12-31T00:00:00.000Z");
  assert.equal(byId.u.payment, "unpaid");
  assert.equal(byId.pr.payment, "partly_refunded");

  const expired = accountModel(customer(), [
    { id: "old-due", status: "past_due", current_period_end: "2027-06-01T00:00:00Z", started_at: "2026-10-01T00:00:00Z", product: product("trial") },
    { id: "old-paused", status: "paused", started_at: "2026-10-01T00:00:00Z", product: product("trial") },
  ], [], NOW);
  for (const plan of expired.plans) {
    assert.equal(plan.status, "ended", plan.id);
    assert.equal(plan.license, "expired", plan.id);
    assert.equal(plan.access_until, "2026-10-31T00:00:00.000Z", plan.id);
  }
});

// ── Actions ────────────────────────────────────────────────────

test("manage billing creates a customer session on click and returns only a Polar URL", async () => {
  const up = fakeUpstream();
  const res = await withFetch(up.fetchImpl, async () =>
    handleAccount(post("portal", {}, { cookie: await sessionCookie() }), ENV, undefined, deps()));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.match(body.url, /^https:\/\/polar\.sh\//);
  const create = up.calls.find((c) => c.url.pathname === "/v1/customer-sessions/");
  assert.deepEqual(create.body, { customer_id: CID, return_url: "https://pipelab.org/account/" });

  // Polar's published success status for this call is 201, not 200.
  const created = fakeUpstream({ sessionStatus: 201 });
  const res201 = await withFetch(created.fetchImpl, async () =>
    handleAccount(post("portal", {}, { cookie: await sessionCookie() }), ENV, undefined, deps()));
  assert.equal(res201.status, 200);
  assert.match((await res201.json()).url, /^https:\/\/polar\.sh\//);

  const evil = fakeUpstream({ portalUrl: "https://evil.example/portal" });
  const res2 = await withFetch(evil.fetchImpl, async () =>
    handleAccount(post("portal", {}, { cookie: await sessionCookie() }), ENV, undefined, deps()));
  assert.equal(res2.status, 502);

  const signedOut = fakeUpstream();
  const res3 = await withFetch(signedOut.fetchImpl, () => handleAccount(post("portal", {}), ENV, undefined, deps()));
  assert.equal(res3.status, 401);
  assert.equal(signedOut.calls.length, 0);
});

test("invoices: ownership, free orders, generation, missing details and ready links", async () => {
  const order = (overrides = {}) => ({ id: ORDER_ID, customer_id: CID, status: "paid", total_amount: 4900, currency: "usd", is_invoice_generated: true, ...overrides });
  const run = async (state, extra = {}) => {
    const up = fakeUpstream(state);
    const res = await withFetch(up.fetchImpl, async () =>
      handleAccount(post("invoice", { order_id: ORDER_ID, ...extra }, { cookie: await sessionCookie() }), ENV, undefined, deps()));
    return { res, body: await res.json(), up };
  };
  const billed = { billing_name: "Pat Paid", billing_address: { line1: "1 Test Street", line2: null, postal_code: "94105", city: "San Francisco", state: "CA", country: "US" } };
  const generated = (up) => up.calls.some((c) => c.method === "POST" && c.url.pathname.endsWith("/invoice"));
  const approved = { name: "Pat Paid", address: ["1 Test Street", "San Francisco, CA 94105", "US"] };
  let r = await run({ orders: [order({ customer_id: OTHER_CID })] });
  assert.equal(r.res.status, 404, "another customer's order looks missing");
  r = await run({ orders: [] });
  assert.equal(r.res.status, 404);
  r = await run({ orders: [order({ total_amount: 0 })] });
  assert.equal(r.body.state, "not_needed");
  r = await run({ orders: [order({ status: "pending" })] });
  assert.equal(r.body.state, "unavailable");
  // A first issue is confirmed against the printed details; nothing is created
  // until the customer says issue: true.
  r = await run({ orders: [order({ is_invoice_generated: false, ...billed })] });
  assert.equal(r.body.state, "confirm");
  assert.deepEqual(r.body.billing, { name: "Pat Paid", address: ["1 Test Street", "San Francisco, CA 94105", "US"] });
  assert.equal(generated(r.up), false, "asking does not issue an invoice");
  r = await run({ orders: [order({ is_invoice_generated: false, ...billed })] }, { issue: "true" });
  assert.equal(r.body.state, "confirm", "only the boolean true issues");
  assert.equal(generated(r.up), false);
  r = await run({ orders: [order({ is_invoice_generated: false, ...billed })] }, { issue: true });
  assert.equal(r.body.state, "confirm", "issuing needs the details the customer approved");
  assert.equal(generated(r.up), false);
  r = await run({ orders: [order({ is_invoice_generated: false, ...billed })] }, { issue: true, billing: approved });
  assert.equal(r.body.state, "generating");
  assert.equal(generated(r.up), true);
  // Details changed after they were shown: show the new ones, issue nothing.
  r = await run({ orders: [order({ is_invoice_generated: false, ...billed, billing_name: "Someone Else" })] }, { issue: true, billing: approved });
  assert.equal(r.body.state, "confirm");
  assert.equal(r.body.changed, true);
  assert.equal(r.body.billing.name, "Someone Else");
  assert.equal(generated(r.up), false, "changed details are never issued");
  // Missing details are reported before any issue attempt.
  r = await run({ orders: [order({ is_invoice_generated: false })] }, { issue: true });
  assert.equal(r.body.state, "needs_details");
  assert.equal(generated(r.up), false);
  r = await run({ orders: [order({ is_invoice_generated: false, billing_name: "Pat", billing_address: { line1: "1 Test Street" } })] }, { issue: true });
  assert.equal(r.body.state, "needs_details", "an address without a country is incomplete");
  // An issued invoice stays one request, with or without issue.
  r = await run({ orders: [order(billed)] }, { issue: true });
  assert.equal(r.body.state, "ready");
  assert.equal(generated(r.up), false, "an issued invoice is never issued again");
  r = await run({ orders: [order({ is_invoice_generated: false, ...billed })], generateStatus: 422 }, { issue: true, billing: approved });
  assert.equal(r.body.state, "needs_details");
  assert.match(r.body.message, /billing name and address/);
  // Polar 2026-10: 409 is an ineligible order, not missing billing details.
  r = await run({ orders: [order({ is_invoice_generated: false, ...billed })], generateStatus: 409 }, { issue: true, billing: approved });
  assert.equal(r.body.state, "unavailable");
  assert.doesNotMatch(r.body.message, /billing name/i);
  // GET 422 is a validation error, not an invoice that is still being prepared.
  r = await run({ orders: [order()], invoiceGetStatus: 422 });
  assert.equal(r.body.state, "unavailable");
  assert.doesNotMatch(r.body.message, /preparing/i);
  r = await run({ orders: [order()] });
  assert.equal(r.body.state, "ready");
  assert.equal(r.body.url, "https://invoices.polar.sh/test.pdf");
  r = await run({ orders: [order()], invoiceUrl: "javascript:alert(1)" });
  assert.equal(r.body.state, "unavailable");
  assert.doesNotMatch(r.body.message, /preparing/i);
  r = await run({ orders: [order()], invoiceUrl: "http://invoices.polar.sh/test.pdf" });
  assert.equal(r.body.state, "unavailable");
  assert.doesNotMatch(r.body.message, /preparing/i);
  r = await run({ orders: [order()], invoiceUrl: "not a url" });
  assert.equal(r.body.state, "unavailable");
  assert.doesNotMatch(r.body.message, /preparing/i);

  const bad = fakeUpstream();
  const res = await withFetch(bad.fetchImpl, async () =>
    handleAccount(post("invoice", { order_id: "../customers" }, { cookie: await sessionCookie() }), ENV, undefined, deps()));
  assert.equal(res.status, 400);
});

test("license resend posts only the session email, and falls back to support when unset", async () => {
  const licensed = { subscriptions: [{ id: "s1", customer_id: CID, status: "active", current_period_end: "2027-01-01T00:00:00Z", started_at: "2026-12-01T00:00:00Z", product: { name: "Pro", metadata: { pipelock_tier: "pro" } } }] };
  const up = fakeUpstream(licensed);
  let res = await withFetch(up.fetchImpl, async () =>
    handleAccount(post("license", {}, { cookie: await sessionCookie() }), ENV, undefined, deps()));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).support_email, "luckypipe@pipelab.org");

  const env = { ...ENV, LICENSE_RESEND_URL: "https://license.example.test/v1/license/resend" };
  res = await withFetch(up.fetchImpl, async () =>
    handleAccount(post("license", { email: "attacker@example.com" }, { cookie: await sessionCookie() }), env, undefined, deps()));
  assert.equal(res.status, 202);
  const call = up.calls.find((c) => c.url.hostname === "license.example.test");
  assert.deepEqual(call.body, { email: "buyer@example.com" });

  const limited = fakeUpstream({ ...licensed, licenseStatus: 429 });
  res = await withFetch(limited.fetchImpl, async () =>
    handleAccount(post("license", {}, { cookie: await sessionCookie() }), env, undefined, deps()));
  assert.equal(res.status, 429);

  assert.equal(accountConfig({ ...ENV, LICENSE_RESEND_URL: "http://license.example.test/" }, new URL(ORIGIN)).licenseResendUrl, "");

  // Nothing issued, nothing to resend: a first payment still going through.
  const pending = fakeUpstream({ subscriptions: [{ ...licensed.subscriptions[0], status: "incomplete" }] });
  res = await withFetch(pending.fetchImpl, async () =>
    handleAccount(post("license", {}, { cookie: await sessionCookie() }), env, undefined, deps()));
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, "no_license");
  assert.equal(pending.calls.some((c) => c.url.hostname === "license.example.test"), false, "the license service is not asked");

  // A card-free trial Polar still calls past_due has no license left once its 30 days are over.
  const trialProduct = { name: "Pro trial", metadata: { pipelock_tier: "trial" } };
  const expiredTrial = fakeUpstream({
    subscriptions: [{ ...licensed.subscriptions[0], status: "past_due", started_at: "2026-10-01T00:00:00Z", current_period_end: "2027-06-01T00:00:00Z", product: trialProduct }],
  });
  res = await withFetch(expiredTrial.fetchImpl, async () =>
    handleAccount(post("license", {}, { cookie: await sessionCookie() }), env, undefined, deps()));
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, "no_license");
  assert.equal(expiredTrial.calls.some((c) => c.url.hostname === "license.example.test"), false, "an expired trial is not resent");

  // The same payment state still has a license while the 30 days are running.
  const currentTrial = fakeUpstream({
    subscriptions: [{ ...licensed.subscriptions[0], status: "past_due", started_at: "2026-12-01T00:00:00Z", product: trialProduct }],
  });
  res = await withFetch(currentTrial.fetchImpl, async () =>
    handleAccount(post("license", {}, { cookie: await sessionCookie() }), env, undefined, deps()));
  assert.equal(res.status, 202);
  assert.equal(currentTrial.calls.some((c) => c.url.hostname === "license.example.test"), true);
});

test("sign-out clears the cookie", async () => {
  const res = await handleAccount(post("sign-out", {}), ENV, undefined, deps());
  assert.equal(res.status, 204);
  assert.match(res.headers.get("Set-Cookie"), /^__Host-pl_account=; .*Max-Age=0/);
});

test("Polar outages return the hosted fallback and never log the token", async () => {
  const up = fakeUpstream({ polarDown: true });
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args.join(" "));
  try {
    const res = await withFetch(up.fetchImpl, async () =>
      handleAccount(get("me", { cookie: await sessionCookie() }), ENV, undefined, deps()));
    assert.equal(res.status, 502);
    assert.equal((await res.json()).portal_url, "https://polar.sh/pipelock/portal");
    await withFetch(up.fetchImpl, () =>
      handleAccount(post("sign-in", { email: "buyer@example.com", turnstile: "t" }), ENV, undefined, deps()));
  } finally {
    console.error = original;
  }
  assert.ok(logged.length > 0);
  for (const line of logged) {
    assert.equal(line.includes(POLAR_TOKEN), false);
    assert.equal(line.includes("buyer@example.com"), false);
    assert.equal(line.includes(CID), false);
  }
});

test("the account page CSP allows no analytics or beacon scripts", async () => {
  const { readFileSync } = await import("node:fs");
  const headers = readFileSync(new URL("../static/_headers", import.meta.url), "utf8");
  const policies = [];
  for (const path of ["/account/", "/account/index.html"]) {
    const block = headers.match(new RegExp(`^${path.replaceAll("/", "\\/").replaceAll(".", "\\.")}\\n((?:  .+\\n)+)`, "m"));
    assert.ok(block, `a ${path} header block exists`);
    assert.match(block[1], /^  ! Content-Security-Policy$/m);
    const policy = block[1].match(/^  Content-Security-Policy: (.+)$/m)[1];
    policies.push(policy);
    for (const host of ["googletagmanager", "cloudflareinsights", "ahrefs", "posthog", "google-analytics", "youtube"]) {
      assert.equal(policy.includes(host), false, `${host} must not be allowed on ${path}`);
    }
    assert.match(policy, /script-src 'self' https:\/\/challenges\.cloudflare\.com;/);
    assert.match(block[1], /^  Referrer-Policy: no-referrer$/m);
  }
  assert.equal(policies[0], policies[1], "the directory and index.html policies stay the same");
});
