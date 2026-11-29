import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const repoRoot = path.resolve(import.meta.dirname, "..");
const scriptSource = readFileSync(
  path.join(repoRoot, "themes/pipelab/assets/js/site-base.js"),
  "utf8"
);

class FakeElement {
  constructor(tagName, { attrs = {}, textContent = "", classes = [], parent = null } = {}) {
    this.tagName = tagName.toUpperCase();
    this.attrs = new Map(Object.entries(attrs));
    this.textContent = textContent;
    this.parentElement = parent;
    this.children = [];
    this.classes = new Set(classes);
    this.classList = {
      add: (...names) => names.forEach((n) => this.classes.add(n)),
      remove: (...names) => names.forEach((n) => this.classes.delete(n)),
      contains: (name) => this.classes.has(name),
    };
  }

  getAttribute(name) {
    return this.attrs.has(name) ? this.attrs.get(name) : null;
  }

  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }

  hasAttribute(name) {
    return this.attrs.has(name);
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  matches(selector) {
    return selector.split(",").some((part) => {
      const s = part.trim();
      if (s === "a[href]") return this.tagName === "A" && this.hasAttribute("href");
      if (s.startsWith(".")) return this.classList.contains(s.slice(1));
      if (s.startsWith("[") && s.endsWith("]")) return this.hasAttribute(s.slice(1, -1));
      return false;
    });
  }

  closest(selector) {
    let cur = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelector(selector) {
    if (selector === ".cmd-text") {
      return this.children.find((c) => c.classList.contains("cmd-text")) || null;
    }
    if (selector === "[data-copy-status]") {
      return this.children.find((c) => c.hasAttribute("data-copy-status")) || null;
    }
    return null;
  }
}

function createFakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map,
  };
}

function createAnalyticsHarness({
  pathname = "/pricing/",
  clipboardShouldFail = false,
  analyticsLoaded = true,
  gaLoaded = analyticsLoaded,
  storage = createFakeStorage(),
} = {}) {
  const docListeners = new Map();
  const winListeners = new Map();
  const posthogEvents = [];
  const gtagEvents = [];
  const copiedValues = [];
  let nowMs = 0;
  let nextTimerId = 1;
  const timers = new Map();

  const document = {
    documentElement: {},
    head: {
      appendChild(el) {
        if (gaLoaded && el && typeof el.onload === "function") el.onload();
      },
    },
    body: { appendChild() {}, removeChild() {} },
    title: "Test Page",
    getElementById(id) {
      if (id === "pl-site-config") {
        return { textContent: JSON.stringify({ googleAnalytics: "G-TEST", posthog: "phc_test" }) };
      }
      return null;
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) { return new FakeElement(tag); },
    getElementsByTagName() { return [{ parentNode: { insertBefore() {} } }]; },
    addEventListener(type, fn) {
      const list = docListeners.get(type) || [];
      list.push(fn);
      docListeners.set(type, list);
    },
  };

  const windowObj = {
    location: { pathname, href: `https://pipelab.org${pathname}`, origin: "https://pipelab.org" },
    isSecureContext: true,
    posthog: analyticsLoaded
      ? {
          __loaded: true,
          init() {},
          capture(name, props) { posthogEvents.push({ name, props }); },
        }
      : undefined,
    gtag(cmd, name, props) {
      if (cmd === "event") gtagEvents.push({ name, props });
    },
    addEventListener(type, fn) {
      const list = winListeners.get(type) || [];
      list.push(fn);
      winListeners.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type) || [];
      winListeners.set(type, list.filter((f) => f !== fn));
    },
    setTimeout(fn, delay) {
      const id = nextTimerId++;
      timers.set(id, { fn, due: nowMs + (delay || 0) });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    getComputedStyle() { return { getPropertyValue: () => "768px" }; },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    sessionStorage: storage,
  };

  const sandbox = {
    window: windowObj,
    document,
    navigator: {
      clipboard: {
        writeText(text) {
          copiedValues.push(text);
          return clipboardShouldFail
            ? Promise.reject(new Error("denied"))
            : Promise.resolve();
        },
      },
    },
    setTimeout: windowObj.setTimeout,
    clearTimeout: windowObj.clearTimeout,
    fetch: () => Promise.reject(new Error("offline")),
    URL,
    Promise,
    WeakMap,
    Date,
  };

  vm.runInNewContext(scriptSource, sandbox);

  if (analyticsLoaded) {
    // Trigger lazy loader so `loaded` is true, then keep our mock gtag & posthogReady.
    for (const fn of winListeners.get("pointerdown") || []) fn();
    windowObj.gtag = (cmd, name, props) => {
      if (cmd === "event") gtagEvents.push({ name, props });
    };
    windowObj.posthogReady = (fn) => fn(windowObj.posthog);
  }

  for (const fn of docListeners.get("DOMContentLoaded") || []) fn();

  async function click(el, extra = {}) {
    for (const fn of docListeners.get("click") || []) {
      fn({ target: el, button: 0, ...extra });
    }
    await new Promise((resolve) => setImmediate(resolve));
  }

  function advanceTimers(ms) {
    const target = nowMs + ms;
    while (true) {
      let next = null;
      for (const [id, entry] of timers.entries()) {
        if (entry.due <= target && (!next || entry.due < next.entry.due)) {
          next = { id, entry };
        }
      }
      if (!next) break;
      nowMs = next.entry.due;
      timers.delete(next.id);
      next.entry.fn();
    }
    nowMs = target;
  }

  return { click, advanceTimers, posthogEvents, gtagEvents, copiedValues, storage, windowObj };
}

test("pricing and first-run CTAs emit distinct single events without duplicate site_cta_click or site_outbound_click", async () => {
  const h = createAnalyticsHarness({ pathname: "/pricing/", analyticsLoaded: true });

  const trialLink = new FakeElement("a", {
    classes: ["btn", "btn-primary"],
    attrs: {
      href: "https://buy.polar.sh/polar_cl_ff23dTaTesK9RZrtU3nJqsjQJjRS3pFJCTRcR129P9L",
      "data-event": "checkout_started",
      "data-event-placement": "pricing-hero-trial",
      "data-event-value": "pro_trial",
    },
    textContent: "Try Pro free for 30 days",
  });
  await h.click(trialLink);

  const paidLink = new FakeElement("a", {
    classes: ["btn", "btn-ghost"],
    attrs: {
      href: "https://buy.polar.sh/polar_cl_QTxAmBq1Fxuok8crBrvzbWsSm0IZfpQF875fM1FtvNb",
      "data-event": "checkout_started",
      "data-event-placement": "pricing-hero",
      "data-event-value": "pro_founding",
    },
    textContent: "Claim Pro $49/mo",
  });
  await h.click(paidLink);

  const installLink = new FakeElement("a", {
    classes: ["btn", "btn-ghost"],
    attrs: {
      href: "/install/",
      "data-event": "install_click",
      "data-event-placement": "pricing-hero",
    },
    textContent: "Install Community Free",
  });
  await h.click(installLink);

  const githubLink = new FakeElement("a", {
    attrs: {
      href: "https://github.com/pipelab-org/pipelock",
      "data-event": "github_click",
      "data-event-placement": "pricing-hero",
    },
    textContent: "open source on GitHub",
  });
  await h.click(githubLink);

  const cmdWithNewline = "git clone --branch v3.8.0 --depth 1 https://github.com/pipelab-org/pipelock.git\nmake -C pipelock install";
  const copyBtn = new FakeElement("button", {
    classes: ["first-run-cmd"],
    attrs: {
      "data-cmd-copy": "",
      "data-copy-kind": "install",
      "data-copy-source": "compare_iron_proxy_inline",
      "data-copy-placement": "compare-inline",
      "data-copy-value": "go",
      "data-copy-text": cmdWithNewline,
    },
  });
  const statusSpan = new FakeElement("span", {
    attrs: { "data-copy-status": "", "aria-live": "polite" },
    textContent: "click to copy",
  });
  // Simulate minified inline <code> collapsing newline to a space; data-copy-text must win.
  const code = new FakeElement("code", {
    classes: ["cmd-text"],
    textContent: cmdWithNewline.replace("\n", " "),
  });
  copyBtn.appendChild(statusSpan);
  copyBtn.appendChild(code);
  await h.click(code);

  assert.equal(statusSpan.textContent, "Copied");
  assert.deepEqual(h.copiedValues, [cmdWithNewline]);
  assert.deepEqual(
    h.posthogEvents.map((e) => [e.name, e.props.value || null, e.props.placement || null]),
    [
      ["checkout_started", "pro_trial", "pricing-hero-trial"],
      ["checkout_started", "pro_founding", "pricing-hero"],
      ["install_click", null, "pricing-hero"],
      ["github_click", null, "pricing-hero"],
      ["install_copy", "go", "compare-inline"],
    ]
  );
  assert.equal(h.gtagEvents.length, 5);
  assert.ok(!h.posthogEvents.some((e) => e.name === "site_cta_click" || e.name === "site_outbound_click"));
});

test("early same-tab navigation persists install_click and flushes once on destination without duplicates", async () => {
  const sharedStorage = createFakeStorage();

  // Page 1 (/pricing/): analytics has NOT finished loading yet.
  const page1 = createAnalyticsHarness({
    pathname: "/pricing/",
    analyticsLoaded: false,
    storage: sharedStorage,
  });

  const installLink = new FakeElement("a", {
    classes: ["btn", "btn-ghost"],
    attrs: {
      href: "/install/",
      "data-event": "install_click",
      "data-event-placement": "pricing-hero",
    },
    textContent: "Install Community Free",
  });
  await page1.click(installLink);

  // Persisted for handoff rather than dropped on unloading page.
  assert.equal(page1.posthogEvents.length, 0);
  assert.ok(sharedStorage.getItem("pl-pending-events"));

  // Page 2 (/install/): drains pending events on DOMContentLoaded, removes key, emits once
  // into both the real PostHog stub queue and GA4 dataLayer.
  const page2 = createAnalyticsHarness({
    pathname: "/install/",
    analyticsLoaded: false,
    storage: sharedStorage,
  });
  assert.equal(sharedStorage.getItem("pl-pending-events"), null);
  const phQueued = Array.isArray(page2.windowObj.posthog)
    ? page2.windowObj.posthog.filter((entry) => Array.isArray(entry) && entry[0] === "capture")
    : [];
  const gaQueued = (page2.windowObj.dataLayer || []).filter((args) => args[0] === "event");
  assert.equal(phQueued.length, 1);
  assert.equal(phQueued[0][1], "install_click");
  assert.deepEqual({ ...phQueued[0][2] }, {
    source_path: "/pricing/",
    placement: "pricing-hero",
    link_url: "/install/",
  });
  assert.equal(gaQueued.length, 1);
  assert.equal(gaQueued[0][1], "install_click");

  // Page 3 (reload on /install/): storage is already empty -> zero duplicate emissions.
  const page3 = createAnalyticsHarness({
    pathname: "/install/",
    analyticsLoaded: false,
    storage: sharedStorage,
  });
  const phQueued3 = Array.isArray(page3.windowObj.posthog)
    ? page3.windowObj.posthog.filter((entry) => Array.isArray(entry) && entry[0] === "capture")
    : [];
  assert.equal(phQueued3.length, 0);

  // Unrelated destination (/learn/) must NOT replay a pending /install/ event.
  const unrelatedStorage = createFakeStorage();
  const pageWithPending = createAnalyticsHarness({
    pathname: "/pricing/",
    analyticsLoaded: true,
    gaLoaded: false, // PostHog ready, gtag.js still loading -> must still persist for GA4!
    storage: unrelatedStorage,
  });
  await pageWithPending.click(installLink);
  assert.equal(pageWithPending.posthogEvents.length, 0);
  assert.ok(unrelatedStorage.getItem("pl-pending-events"));
  const wrongDest = createAnalyticsHarness({
    pathname: "/learn/",
    analyticsLoaded: false,
    storage: unrelatedStorage,
  });
  const wrongDestPh = Array.isArray(wrongDest.windowObj.posthog)
    ? wrongDest.windowObj.posthog.filter((entry) => Array.isArray(entry) && entry[0] === "capture")
    : [];
  assert.equal(wrongDestPh.length, 0);

  // Non-HTML asset link (e.g. Solution Brief PDF) must not queue a pending HTML-page handoff.
  const pdfStorage = createFakeStorage();
  const pdfPage = createAnalyticsHarness({
    pathname: "/enterprise/",
    analyticsLoaded: false,
    storage: pdfStorage,
  });
  const pdfLink = new FakeElement("a", {
    attrs: {
      href: "/enterprise/pipelock-solution-brief.pdf",
      "data-event": "solution_brief_click",
      "data-event-placement": "enterprise-hero",
    },
    textContent: "Download Solution Brief",
  });
  await pdfPage.click(pdfLink);
  assert.equal(pdfStorage.getItem("pl-pending-events"), null);
});

test("rapid repeat copy cancels previous reset timer and re-mutates aria-live status", async () => {
  const h = createAnalyticsHarness({ pathname: "/compare/pipelock-vs-iron-proxy/", analyticsLoaded: true });

  const copyBtn = new FakeElement("button", {
    classes: ["first-run-cmd"],
    attrs: {
      "data-cmd-copy": "",
      "data-copy-kind": "install",
      "data-copy-source": "compare_iron_proxy_inline",
      "data-copy-placement": "compare-inline",
      "data-copy-value": "go",
      "data-copy-text": "git clone --branch v3.8.0 --depth 1 https://github.com/pipelab-org/pipelock.git\nmake -C pipelock install",
    },
  });
  const statusSpan = new FakeElement("span", {
    attrs: { "data-copy-status": "", "aria-live": "polite" },
    textContent: "click to copy",
  });
  copyBtn.appendChild(statusSpan);

  // Copy #1 at t = 0ms
  await h.click(copyBtn);
  assert.equal(copyBtn.classList.contains("cmd-copied"), true);
  assert.equal(statusSpan.textContent, "Copied");

  // Copy #2 at t = 1000ms (before first 1400ms timer expires)
  h.advanceTimers(1000);
  await h.click(copyBtn);
  // Immediately cleared to force a fresh aria-live announcement
  assert.equal(statusSpan.textContent, "");

  // 20ms later (t = 1020ms): re-announced as "Copied"
  h.advanceTimers(20);
  assert.equal(statusSpan.textContent, "Copied");

  // At t = 1500ms (past Copy #1's original 1400ms expiry): still active because timer was replaced!
  h.advanceTimers(480);
  assert.equal(copyBtn.classList.contains("cmd-copied"), true);
  assert.equal(statusSpan.textContent, "Copied");

  // At t = 2400ms (1400ms after Copy #2): cleanly resets to default label
  h.advanceTimers(900);
  assert.equal(copyBtn.classList.contains("cmd-copied"), false);
  assert.equal(statusSpan.textContent, "click to copy");
  assert.equal(h.posthogEvents.length, 2);
});

test("pricing, guide, compare, and install templates preserve approved offer terms and wiring", () => {
  const pricingLayout = readFileSync(path.join(repoRoot, "themes/pipelab/layouts/pricing/single.html"), "utf8");
  const pricingMd = readFileSync(path.join(repoRoot, "content/pricing.md"), "utf8");
  const installLayout = readFileSync(path.join(repoRoot, "themes/pipelab/layouts/_default/install.html"), "utf8");
  const strip = readFileSync(path.join(repoRoot, "themes/pipelab/layouts/shortcodes/first-run-strip.html"), "utf8");

  assert.match(pricingLayout, /class="btn btn-primary"[^>]*data-event-value="pro_trial"/);
  assert.match(pricingLayout, /data-event-value="pro_founding"/);
  assert.match(pricingLayout, /href="\/install\/"[^>]*data-event="install_click"/);

  assert.match(pricingMd, /href="\/install\/" class="btn btn-ghost" data-event="install_click"/);
  assert.match(pricingMd, /class="btn btn-primary"[^>]*data-event-value="pro_trial"/);
  assert.match(pricingMd, /No card, no automatic charge/);

  assert.match(strip, /partial "install\/methods\.html"/);
  assert.match(strip, /data-cmd-copy data-copy-kind="install"/);
  assert.match(strip, /data-copy-text="/);

  for (const route of [
    "/learn/claude-code-security/",
    "/learn/cursor-integration/",
    "/learn/codex-cli-integration/",
    "/learn/mcp-proxy/",
    "/pricing/#pro",
  ]) {
    assert.ok(installLayout.includes(route), `install.html should link ${route}`);
  }
});
