import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const accountSrc = readFileSync(new URL("../themes/pipelab/assets/js/account.js", import.meta.url), "utf8");

function matches(el, selector) {
  if (!el || !el.dataset) return false;
  if (selector.startsWith(".")) return el.className.split(/\s+/).includes(selector.slice(1));
  const attr = selector.match(/^\[([^\]=]+)(?:="([^"]*)")?\]$/);
  if (!attr) return false;
  if (!attr[1].startsWith("data-")) return false;
  const name = attr[1].slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  if (!Object.hasOwn(el.dataset, name)) return false;
  return attr[2] === undefined || el.dataset[name] === attr[2];
}

class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.dataset = {};
    this.hidden = false;
    this.className = "";
    this._text = "";
    this.disabled = false;
    this.value = "";
    this.href = "";
    this.listeners = {};
    this.attributes = new Set();
  }

  get textContent() {
    if (this.children.length) return this.children.map((child) => child.textContent || "").join("");
    return this._text;
  }

  set textContent(value) {
    this._text = value == null ? "" : String(value);
    this.children = [];
    if (this._text) this.children.push({ textContent: this._text, children: [], parentElement: this });
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  addEventListener(type, fn) {
    (this.listeners[type] ||= []).push(fn);
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const found = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (matches(child, selector)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (matches(node, selector)) return node;
      node = node.parentElement;
    }
    return null;
  }

  contains(other) {
    let node = other;
    while (node) {
      if (node === this) return true;
      node = node.parentElement;
    }
    return false;
  }

  setAttribute(name, value) { this.attributes.add(name); (this.attributeValues ||= {})[name] = String(value); }
  getAttribute(name) { return this.attributeValues && Object.hasOwn(this.attributeValues, name) ? this.attributeValues[name] : null; }
  hasAttribute(name) { return this.attributes.has(name); }
  focus() {}
}

function node(tag, dataset = {}, children = []) {
  const el = new El(tag);
  el.dataset = { ...dataset };
  for (const child of children) el.appendChild(child);
  return el;
}

function page() {
  const plans = node("ul", { plans: "" });
  const invoices = node("tbody", { invoices: "" });
  const summary = node("p", { licenseSummary: "" });
  const help = node("p", { licenseHelp: "" });
  const email = node("strong", { field: "email" });
  const signOut = node("button", { action: "sign-out" });
  const signOutStatus = node("p", { signoutStatus: "" });
  const billingCopy = node("p", { billingCopy: "" });
  const confirmButton = node("button", { action: "confirm" });
  const portalButton = node("button", { action: "portal" });
  const invoiceBilling = node("p", { invoiceBilling: "" });
  const issueButton = node("button", { action: "invoice-issue" });
  const cancelButton = node("button", { action: "invoice-cancel" });
  const invoiceConfirm = node("div", { invoiceConfirm: "" }, [invoiceBilling, issueButton, cancelButton]);
  invoiceConfirm.hidden = true;
  const emailInput = new El("input");
  emailInput.checkValidity = () => true;
  const signinSubmit = node("button", { signinSubmit: "" });
  const signinForm = node("form", { signinForm: "" }, [signinSubmit]);
  const retryButton = node("button", { action: "retry" });
  const root = node("div", { account: "", portalUrl: "https://polar.sh/pipelock/portal" }, [
    node("p", { live: "" }),
    node("div", { notice: "" }),
    node("div", { state: "loading" }),
    node("div", { state: "signin" }, [signinForm, node("p", { fieldError: "" })]),
    node("div", { state: "sent" }, [node("p", { sentMessage: "" })]),
    node("div", { state: "confirm" }, [confirmButton]),
    node("div", { state: "account" }, [
      email,
      signOut,
      signOutStatus,
      plans,
      node("div", { plansEmpty: "" }),
      summary,
      node("p", { licenseActions: "" }),
      help,
      node("p", { inline: "" }),
      node("section", { billing: "" }, [billingCopy, portalButton, node("p", { inline: "" })]),
      node("div", { invoicesWrap: "" }, [invoices]),
      node("p", { invoicesEmpty: "" }),
      invoiceConfirm,
      node("p", { inline: "" }),
    ]),
    node("div", { state: "unavailable" }, [node("p", { unavailableMessage: "" }), retryButton]),
  ]);
  root.dataset.portalUrl = "https://polar.sh/pipelock/portal";
  return { root, plans, invoices, summary, help, email, signOut, signOutStatus, billingCopy, confirmButton, retryButton, portalButton, emailInput, signinForm, invoiceConfirm, invoiceBilling, issueButton, cancelButton };
}

function memoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

async function boot(account, { signOutStatus = 500, hash = "", routes = {}, storage = memoryStorage() } = {}) {
  const ui = page();
  const document = {
    createElement: (tag) => new El(tag),
    createTextNode: (text) => ({ textContent: String(text), children: [] }),
    getElementById: (id) => (id === "account-email" ? ui.emailInput : null),
    querySelector: (selector) => (matches(ui.root, selector) ? ui.root : ui.root.querySelector(selector)),
    querySelectorAll: (selector) => {
      const found = matches(ui.root, selector) ? [ui.root] : [];
      return found.concat(ui.root.querySelectorAll(selector));
    },
  };
  const window = {
    location: { hash, pathname: "/account/", search: "", assign() {} },
    history: { replaceState() { window.location.hash = ""; } },
    listeners: {},
    sessionStorage: storage,
    opened: 0,
    open() { window.opened += 1; return { opener: window, location: {}, close() {} }; },
    addEventListener(type, fn) { (window.listeners[type] ||= []).push(fn); },
    setTimeout,
    clearTimeout,
  };
  window.window = window;
  const fetch = async (url, init) => {
    for (const [suffix, handler] of Object.entries(routes)) {
      if (String(url).endsWith(suffix)) return handler(init);
    }
    if (String(url).endsWith("/me")) {
      return new Response(JSON.stringify(account), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (String(url).endsWith("/sign-out")) return new Response(null, { status: signOutStatus });
    return new Response("{}", { status: 500 });
  };
  window.fetch = fetch;
  vm.runInNewContext(accountSrc, {
    window,
    document,
    fetch,
    Response,
    URL,
    Intl,
    Object,
    JSON,
    setTimeout,
    clearTimeout,
  });
  await new Promise((resolve) => setTimeout(resolve, 60));
  ui.window = window;
  return ui;
}

const oneTimeAtRisk = {
  signed_in: true,
  email: "buyer@example.com",
  preview: false,
  license_resend: false,
  support_email: "luckypipe@pipelab.org",
  plans: [{
    id: "o9",
    kind: "one_time",
    name: "Pro",
    tier_label: "Pro",
    features: "Pipelock Pro features",
    status: "attention",
    license: "at_risk",
    access_until: "2027-01-01T00:00:00Z",
    renews: false,
  }],
  invoices: [],
};

test("a partly refunded one-time license does not say it stops renewing", async () => {
  const ui = await boot(oneTimeAtRisk);
  assert.match(ui.summary.textContent, /partly refunded/);
  assert.doesNotMatch(ui.summary.textContent, /renew/i);
  assert.match(ui.help.textContent, /luckypipe@pipelab.org/);
});

const signedIn = {
  ...oneTimeAtRisk,
  plans: [{
    id: "sub",
    kind: "subscription",
    name: "Pro",
    tier_label: "Pro",
    features: "Pipelock Pro features",
    status: "active",
    license: "issued",
    renews: true,
  }],
  invoices: [{
    id: "inv",
    date: "2026-12-01T00:00:00Z",
    description: "Secret invoice",
    amount: 4900,
    currency: "usd",
    status: "paid",
    invoice: "ready",
  }],
};

async function click(el) {
  const event = { target: el };
  let node = el;
  while (node) {
    for (const fn of node.listeners?.click || []) await fn(event);
    node = node.parentElement;
  }
}

test("sign-out keeps the account on screen when the cookie is not cleared", async () => {
  const ui = await boot(signedIn, { signOutStatus: 500 });
  assert.match(ui.email.textContent, /buyer@example.com/);
  assert.match(ui.invoices.textContent, /Secret invoice/);
  await click(ui.signOut);
  assert.match(ui.email.textContent, /buyer@example.com/);
  assert.match(ui.invoices.textContent, /Secret invoice/);
  assert.match(ui.signOutStatus.textContent, /couldn’t sign you out/i);
  assert.equal(ui.root.querySelector('[data-state="account"]').hidden, false);
});

test("sign-out removes the rendered account only after the cookie is cleared", async () => {
  const ui = await boot(signedIn, { signOutStatus: 204 });
  assert.match(ui.invoices.textContent, /Secret invoice/);
  await click(ui.signOut);
  assert.equal(ui.email.textContent, "");
  assert.equal(ui.invoices.textContent, "");
  assert.equal(ui.summary.textContent, "");
  assert.equal(ui.root.querySelector('[data-state="account"]').hidden, true);
  assert.equal(ui.root.querySelector('[data-state="signin"]').hidden, false);
});

test("a subscription with a failed payment still says the license stops renewing", async () => {
  const ui = await boot({
    ...oneTimeAtRisk,
    plans: [{
      ...oneTimeAtRisk.plans[0],
      id: "sub",
      kind: "subscription",
      license: "at_risk",
      status: "attention",
    }],
  });
  assert.match(ui.summary.textContent, /stops renewing/);
});

test("billing offers card and plan changes only while a subscription is running", async () => {
  const sub = { ...oneTimeAtRisk.plans[0], id: "sub", kind: "subscription", status: "active", license: "active" };
  const running = await boot({ ...oneTimeAtRisk, plans: [sub] });
  assert.match(running.billingCopy.textContent, /Update your card/);

  const trial = { ...oneTimeAtRisk.plans[0], id: "t", status: "trial", license: "active" };
  const trialOnly = await boot({ ...oneTimeAtRisk, plans: [trial] });
  assert.doesNotMatch(trialOnly.billingCopy.textContent, /card|cancel/);
  assert.match(trialOnly.billingCopy.textContent, /past orders/);

  const ended = await boot({ ...oneTimeAtRisk, plans: [{ ...sub, status: "ended", license: "expired" }] });
  assert.doesNotMatch(ended.billingCopy.textContent, /card|cancel/);
});

const visible = (ui) => ["loading", "signin", "sent", "confirm", "account", "unavailable"].find(
  (name) => ui.root.querySelector(`[data-state="${name}"]`).hidden === false
);
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const tick = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));

test("a fixed one-time term says access until, not renews", async () => {
  const ui = await boot({ ...oneTimeAtRisk, plans: [{ ...oneTimeAtRisk.plans[0], status: "active", license: "issued" }] });
  assert.match(ui.plans.textContent, /Access until/);
  assert.doesNotMatch(ui.plans.textContent, /Renews/);
});

test("only the card-free trial promises no automatic charge", async () => {
  const base = { ...oneTimeAtRisk.plans[0], kind: "subscription", status: "trial", license: "issued" };
  const free = await boot({ ...oneTimeAtRisk, plans: [{ ...base, tier: "trial", tier_label: "Pro trial" }] });
  assert.match(free.plans.textContent, /No automatic charge/);
  assert.match(free.plans.textContent, /Upgrade to keep Pro/);
  assert.doesNotMatch(free.billingCopy.textContent, /card|cancel/);
  assert.match(free.billingCopy.textContent, /past orders/);
  const paid = await boot({ ...oneTimeAtRisk, plans: [{ ...base, tier: "pro" }] });
  assert.doesNotMatch(paid.plans.textContent, /No automatic charge/);
  assert.match(paid.plans.textContent, /charges your card when the trial ends/);
  assert.doesNotMatch(paid.plans.textContent, /Upgrade to keep Pro/);
  assert.match(paid.billingCopy.textContent, /Update your card/);
});

test("retry after a temporary confirmation failure returns to the retained link", async () => {
  const ui = await boot(signedIn, { hash: "#signin=A", routes: { "/session": async () => json(500, {}) } });
  assert.equal(visible(ui), "confirm");
  await click(ui.confirmButton);
  await tick();
  assert.equal(visible(ui), "unavailable");
  await click(ui.retryButton);
  assert.equal(visible(ui), "confirm", "the link can still be confirmed");
});

test("an older confirmation cannot clear a newer sign-in link", async () => {
  let release;
  const sent = [];
  const ui = await boot(signedIn, {
    hash: "#signin=A",
    routes: {
      "/session": (init) => {
        const token = JSON.parse(init.body).token;
        sent.push(token);
        if (token === "A") return new Promise((resolve) => { release = () => resolve(json(410, { message: "expired" })); });
        return json(200, {});
      },
    },
  });
  await click(ui.confirmButton);
  ui.window.location.hash = "#signin=B";
  for (const fn of ui.window.listeners.hashchange || []) fn();
  assert.equal(visible(ui), "confirm");
  release();
  await tick();
  assert.equal(visible(ui), "confirm", "the expired older link did not replace the new one");
  await click(ui.confirmButton);
  await tick(80);
  assert.deepEqual(sent, ["A", "B"]);
  assert.equal(visible(ui), "account");
});

test("an older account read cannot hide a newer sign-in link", async () => {
  let release;
  const ui = await boot(signedIn, {
    routes: { "/me": () => new Promise((resolve) => { release = () => resolve(json(200, { signed_in: false })); }) },
  });
  assert.equal(visible(ui), "loading");
  ui.window.location.hash = "#signin=B";
  for (const fn of ui.window.listeners.hashchange || []) fn();
  assert.equal(visible(ui), "confirm");
  release();
  await tick();
  assert.equal(visible(ui), "confirm");
});

const newLink = (ui, token) => {
  ui.window.location.hash = "#signin=" + token;
  for (const fn of ui.window.listeners.hashchange || []) fn();
};

test("an older sign-in request cannot replace a newer sign-in link", async () => {
  let release;
  const ui = await boot({ signed_in: false }, {
    routes: { "/sign-in": () => new Promise((resolve) => { release = () => resolve(json(202, { message: "Check your email." })); }) },
  });
  assert.equal(visible(ui), "signin");
  ui.emailInput.value = "buyer@example.com";
  const pending = ui.signinForm.listeners.submit[0]({ preventDefault() {} });
  newLink(ui, "B");
  assert.equal(visible(ui), "confirm");
  release();
  await pending;
  await tick();
  assert.equal(visible(ui), "confirm", "the sent screen did not hide the new link");
});

test("an older billing reply cannot reload the account over a newer sign-in link", async () => {
  let release;
  const ui = await boot(signedIn, {
    routes: { "/portal": () => new Promise((resolve) => { release = () => resolve(json(401, { error: "signed_out" })); }) },
  });
  assert.equal(visible(ui), "account");
  const pending = click(ui.portalButton);
  newLink(ui, "B");
  assert.equal(visible(ui), "confirm");
  release();
  await pending;
  await tick(80);
  assert.equal(visible(ui), "confirm", "the 401 fallback did not reload the account");
});

test("a pending license is not shown as a live trial", async () => {
  const ui = await boot({
    ...oneTimeAtRisk,
    plans: [{
      ...oneTimeAtRisk.plans[0],
      id: "inc",
      kind: "subscription",
      tier: "trial",
      tier_label: "Pro trial",
      status: "trial",
      license: "pending",
      access_until: "2026-12-31T00:00:00Z",
    }],
  });
  assert.match(ui.plans.textContent, /Payment needs attention/);
  assert.match(ui.plans.textContent, /first payment hasn’t gone through/);
  assert.doesNotMatch(ui.plans.textContent, /No automatic charge|Upgrade to keep Pro|Trial ends/);
  assert.match(ui.summary.textContent, /No license yet/);
  assert.doesNotMatch(ui.summary.textContent, /keeps working|covers/);
  assert.doesNotMatch(ui.billingCopy.textContent, /card|cancel/);
});

test("a pending paid subscription is not offered as a running plan", async () => {
  const ui = await boot({
    ...oneTimeAtRisk,
    plans: [{
      ...oneTimeAtRisk.plans[0],
      id: "inc",
      kind: "subscription",
      tier: "founding_pro",
      status: "attention",
      license: "pending",
    }],
  });
  assert.match(ui.plans.textContent, /first payment hasn’t gone through/);
  assert.doesNotMatch(ui.billingCopy.textContent, /card|cancel/);
  assert.match(ui.billingCopy.textContent, /past orders/);
});

test("a first payment still going through says no license yet", async () => {
  const ui = await boot({
    ...oneTimeAtRisk,
    plans: [{ ...oneTimeAtRisk.plans[0], id: "inc", kind: "subscription", tier: "founding_pro", status: "attention", license: "pending", access_until: null }],
  });
  assert.match(ui.plans.textContent, /first payment hasn’t gone through/);
  assert.match(ui.summary.textContent, /No license yet/);
  assert.doesNotMatch(ui.summary.textContent, /keeps working|covers/);
});

const invoiceAccount = (invoice) => ({
  ...signedIn,
  invoices: [{ id: "11111111-1111-4111-8111-111111111111", date: "2026-12-12T00:00:00Z", description: "Founding Pro", amount: 4900, currency: "usd", status: "paid", invoice }],
});

test("a first invoice is issued only after the billing details are confirmed", async () => {
  const sent = [];
  let issuedWith = null;
  const ui = await boot(invoiceAccount("on_request"), {
    routes: {
      "/invoice": (init) => {
        const body = JSON.parse(init.body);
        sent.push(body.issue === true);
        if (body.issue === true) issuedWith = body.billing;
        return body.issue === true
          ? json(200, { state: "generating" })
          : json(200, { state: "confirm", billing: { name: "Pat Paid", address: ["1 Test Street", "US"] } });
      },
    },
  });
  const button = ui.invoices.querySelector('[data-action="invoice"]');
  await click(button);
  await tick();
  assert.equal(ui.window.opened, 0, "no tab opens before the invoice exists");
  assert.equal(ui.invoiceConfirm.hidden, false);
  assert.match(ui.invoiceBilling.textContent, /Pat Paid/);
  assert.deepEqual(sent, [false], "the first click only asks");
  await click(ui.issueButton);
  await tick();
  assert.deepEqual(sent, [false, true], "only the confirm button issues");
  assert.deepEqual(issuedWith, { name: "Pat Paid", address: ["1 Test Street", "US"] }, "issue carries the details that were shown");
  assert.equal(ui.invoiceConfirm.hidden, true);
  assert.equal(button.dataset.invoice, "ready");
  assert.match(button.textContent, /Download invoice/);
});

test("not now closes the confirmation without issuing", async () => {
  const sent = [];
  const ui = await boot(invoiceAccount("on_request"), {
    routes: { "/invoice": (init) => { sent.push(JSON.parse(init.body).issue === true); return json(200, { state: "confirm", billing: { name: "Pat", address: ["US"] } }); } },
  });
  await click(ui.invoices.querySelector('[data-action="invoice"]'));
  await tick();
  await click(ui.cancelButton);
  assert.equal(ui.invoiceConfirm.hidden, true);
  assert.equal(ui.invoiceBilling.textContent, "");
  assert.deepEqual(sent, [false]);
});

test("a download while the first invoice is still generating does not confirm or issue again", async () => {
  const sent = [];
  const ui = await boot(invoiceAccount("on_request"), {
    routes: {
      "/invoice": (init) => {
        const body = JSON.parse(init.body);
        sent.push(body.issue === true);
        return body.issue === true
          ? json(200, { state: "generating" })
          : json(200, { state: "confirm", billing: { name: "Pat Paid", address: ["US"] } });
      },
    },
  });
  const button = ui.invoices.querySelector('[data-action="invoice"]');
  await click(button);
  await tick();
  await click(ui.issueButton);
  await tick();
  assert.equal(button.dataset.issued, "1");
  await click(button);
  await tick();
  assert.equal(ui.window.opened, 0, "no blank tab while Polar is still writing the invoice");
  assert.equal(ui.invoiceConfirm.hidden, true, "the billing confirmation is not shown again");
  assert.deepEqual(sent, [false, true, false], "the download click checks readiness and does not issue");
});

test("confirming an invoice Polar already issued offers the download", async () => {
  const ui = await boot(invoiceAccount("on_request"), {
    routes: {
      "/invoice": (init) => {
        const body = JSON.parse(init.body);
        return body.issue === true
          ? json(200, { state: "ready", url: "https://invoices.polar.sh/test.pdf" })
          : json(200, { state: "confirm", billing: { name: "Pat Paid", address: ["US"] } });
      },
    },
  });
  await click(ui.invoices.querySelector('[data-action="invoice"]'));
  await tick();
  await click(ui.issueButton);
  await tick();
  const button = ui.invoices.querySelector('[data-action="invoice"]');
  assert.equal(button.dataset.invoice, "ready");
  assert.equal(button.dataset.issued, undefined);
  assert.equal(ui.window.opened, 0, "the confirm click does not navigate away");
  assert.equal(ui.invoiceConfirm.hidden, true);
  const live = ui.root.querySelector("[data-live]");
  assert.match(live.textContent, /ready/);
  assert.doesNotMatch(live.textContent, /isn’t available/);
});

test("an issued invoice still opens in one click", async () => {
  const ui = await boot(invoiceAccount("ready"), {
    routes: { "/invoice": () => json(200, { state: "ready", url: "https://invoices.polar.sh/test.pdf" }) },
  });
  await click(ui.invoices.querySelector('[data-action="invoice"]'));
  await tick();
  assert.equal(ui.window.opened, 1);
  assert.equal(ui.invoiceConfirm.hidden, true);
});

test("changed billing details reopen the confirmation instead of issuing", async () => {
  let calls = 0;
  const ui = await boot(invoiceAccount("on_request"), {
    routes: {
      "/invoice": (init) => {
        calls += 1;
        const body = JSON.parse(init.body);
        if (body.issue !== true) return json(200, { state: "confirm", billing: { name: "Pat Paid", address: ["US"] } });
        return json(200, { state: "confirm", changed: true, billing: { name: "Someone Else", address: ["US"] }, message: "The billing details changed." });
      },
    },
  });
  const button = ui.invoices.querySelector('[data-action="invoice"]');
  await click(button);
  await tick();
  await click(ui.issueButton);
  await tick();
  assert.equal(calls, 2);
  assert.equal(ui.invoiceConfirm.hidden, false, "the new details are shown for another check");
  assert.match(ui.invoiceBilling.textContent, /Someone Else/);
  assert.equal(button.dataset.invoice, "on_request", "nothing was issued");
});

test("a reload while Polar is still writing an invoice does not offer to issue it again", async () => {
  const storage = memoryStorage();
  const sent = [];
  const routes = {
    "/invoice": (init) => {
      const body = JSON.parse(init.body);
      sent.push(body.issue === true);
      return body.issue === true
        ? json(200, { state: "generating" })
        : json(200, { state: "confirm", billing: { name: "Pat Paid", address: ["US"] } });
    },
  };
  const first = await boot(invoiceAccount("on_request"), { storage, routes });
  await click(first.invoices.querySelector('[data-action="invoice"]'));
  await tick();
  await click(first.issueButton);
  await tick();
  assert.deepEqual(sent, [false, true]);

  // Reload: Polar still reports the invoice as not generated.
  const second = await boot(invoiceAccount("on_request"), { storage, routes });
  const button = second.invoices.querySelector('[data-action="invoice"]');
  assert.equal(button.dataset.invoice, "ready");
  assert.equal(button.dataset.issued, "1");
  await click(button);
  await tick();
  assert.equal(second.invoiceConfirm.hidden, true, "no second confirmation after a reload");
  assert.deepEqual(sent, [false, true, false], "the reload only asks; it never issues again");
  assert.equal(second.window.opened, 0);
});

test("sign-out forgets which invoices this tab issued", async () => {
  const storage = memoryStorage();
  storage.setItem("pl-invoice-issued:11111111-1111-4111-8111-111111111111", String(Date.now()));
  const ui = await boot(signedIn, { signOutStatus: 204, storage });
  await click(ui.signOut);
  assert.equal(storage.length, 0);
});

test("an unpaid one-time order without a license says it isn't paid, not refunded", async () => {
  const ui = await boot({ ...oneTimeAtRisk, plans: [{ ...oneTimeAtRisk.plans[0], tier: "", tier_label: "", license: "not_included", payment: "unpaid" }] });
  assert.match(ui.plans.textContent, /isn’t paid yet/);
  assert.doesNotMatch(ui.plans.textContent, /refunded/);
});

test("a reload does not extend the 15-minute invoice mark, and an expired mark offers issue again", async () => {
  const orderId = "11111111-1111-4111-8111-111111111111";
  const key = "pl-invoice-issued:" + orderId;
  const storage = memoryStorage();
  const issuedAt = Date.now() - 14 * 60 * 1000;
  storage.setItem(key, String(issuedAt));
  const fresh = await boot(invoiceAccount("on_request"), { storage });
  assert.equal(fresh.invoices.querySelector('[data-action="invoice"]').dataset.issued, "1");
  assert.equal(storage.getItem(key), String(issuedAt), "loading the page does not move the 15-minute mark");

  storage.setItem(key, String(Date.now() - 16 * 60 * 1000));
  const expired = await boot(invoiceAccount("on_request"), { storage });
  const button = expired.invoices.querySelector('[data-action="invoice"]');
  assert.equal(button.dataset.invoice, "on_request");
  assert.equal(button.dataset.issued, undefined);
  assert.equal(storage.getItem(key), null);
});

test("a card-free trial with a payment problem does not say to update a card or that it renews", async () => {
  const ui = await boot({
    ...oneTimeAtRisk,
    plans: [{
      ...oneTimeAtRisk.plans[0],
      id: "trial-due",
      kind: "subscription",
      tier: "trial",
      tier_label: "Pro trial",
      name: "Pro trial",
      status: "attention",
      license: "at_risk",
      renews: false,
    }],
  });
  assert.match(ui.plans.textContent, /doesn’t charge a card/);
  assert.match(ui.summary.textContent, /doesn’t charge a card/);
  assert.match(ui.summary.textContent, /doesn’t renew/);
  assert.doesNotMatch(ui.plans.textContent, /Update your card|refunded/);
  assert.doesNotMatch(ui.summary.textContent, /stops renewing|renews automatically/i);
});

test("a waiting invoice row offers confirmation again once its 15 minutes pass", async () => {
  const storage = memoryStorage();
  const key = "pl-invoice-issued:11111111-1111-4111-8111-111111111111";
  storage.setItem(key, String(Date.now() - 5 * 60 * 1000));
  const sent = [];
  const ui = await boot(invoiceAccount("on_request"), {
    storage,
    routes: {
      "/invoice": (init) => {
        sent.push(JSON.parse(init.body).issue === true);
        return json(200, { state: "confirm", billing: { name: "Pat Paid", address: ["US"] } });
      },
    },
  });
  const button = ui.invoices.querySelector('[data-action="invoice"]');
  assert.equal(button.dataset.issued, "1", "a fresh mark waits");
  // The page stays open past the window.
  storage.setItem(key, String(Date.now() - 16 * 60 * 1000));
  await click(button);
  await tick();
  assert.equal(ui.invoiceConfirm.hidden, false, "the confirmation is offered again");
  assert.equal(button.dataset.issued, undefined);
  assert.deepEqual(sent, [false], "it only asks; nothing is issued");
});

test("blocked storage still keeps a just-issued invoice waiting on this page", async () => {
  const blocked = {
    get length() { throw new Error("blocked"); },
    key() { throw new Error("blocked"); },
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
    removeItem() { throw new Error("blocked"); },
  };
  const sent = [];
  const ui = await boot(invoiceAccount("on_request"), {
    storage: blocked,
    routes: {
      "/invoice": (init) => {
        const body = JSON.parse(init.body);
        sent.push(body.issue === true);
        return body.issue === true
          ? json(200, { state: "generating" })
          : json(200, { state: "confirm", billing: { name: "Pat Paid", address: ["US"] } });
      },
    },
  });
  const button = ui.invoices.querySelector('[data-action="invoice"]');
  await click(button);
  await tick();
  await click(ui.issueButton);
  await tick();
  assert.equal(button.dataset.issued, "1");
  await click(button);
  await tick();
  assert.equal(button.dataset.issued, "1", "the row keeps waiting inside the 15 minutes");
  assert.equal(ui.invoiceConfirm.hidden, true, "the billing confirmation is not shown again");
  assert.deepEqual(sent, [false, true, false], "the second click checks readiness and does not issue");
});
