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

function createAnalyticsHarness({ pathname = "/pricing/", clipboardShouldFail = false } = {}) {
  const docListeners = new Map();
  const posthogEvents = [];
  const gtagEvents = [];

  const document = {
    documentElement: {},
    head: { appendChild() {} },
    body: { appendChild() {}, removeChild() {} },
    title: "Test Page",
    getElementById(id) {
      if (id === "pl-site-config") {
        // Enable posthogKey so the generic site_cta_click / site_outbound_click
        // capture listener is active and tested for duplicate prevention.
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
    posthog: {
      __loaded: true,
      capture(name, props) { posthogEvents.push({ name, props }); },
    },
    gtag(cmd, name, props) {
      if (cmd === "event") gtagEvents.push({ name, props });
    },
    addEventListener() {},
    removeEventListener() {},
    setTimeout() { return 1; },
    getComputedStyle() { return { getPropertyValue: () => "768px" }; },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    sessionStorage: { getItem: () => null, setItem() {} },
  };

  const sandbox = {
    window: windowObj,
    document,
    navigator: {
      clipboard: {
        writeText() {
          return clipboardShouldFail
            ? Promise.reject(new Error("denied"))
            : Promise.resolve();
        },
      },
    },
    setTimeout: windowObj.setTimeout,
    URL,
    Promise,
  };

  vm.runInNewContext(scriptSource, sandbox);
  windowObj.posthogReady = (fn) => fn(windowObj.posthog);
  for (const fn of docListeners.get("DOMContentLoaded") || []) fn();

  async function click(el) {
    for (const fn of docListeners.get("click") || []) {
      fn({ target: el });
    }
    await new Promise((resolve) => setImmediate(resolve));
  }

  return { click, posthogEvents, gtagEvents };
}

test("pricing and first-run CTAs emit distinct single events without duplicate site_cta_click or site_outbound_click", async () => {
  const h = createAnalyticsHarness({ pathname: "/pricing/" });

  // 1. Primary 30-day Pro trial CTA (external Polar URL)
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

  // 2. Retained paid Founding Pro CTA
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

  // 3. Community install CTA (internal /install/)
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

  // 4. Secondary GitHub link
  const githubLink = new FakeElement("a", {
    attrs: {
      href: "https://github.com/pipelab-org/pipelock",
      "data-event": "github_click",
      "data-event-placement": "pricing-hero",
    },
    textContent: "open source on GitHub",
  });
  await h.click(githubLink);

  // 5. Inline first-run copy button (install_copy only on clipboard success)
  const copyBtn = new FakeElement("button", {
    classes: ["first-run-cmd"],
    attrs: {
      "data-cmd-copy": "",
      "data-copy-kind": "install",
      "data-copy-source": "compare_iron_proxy_inline",
      "data-copy-placement": "compare-inline",
      "data-copy-value": "go",
    },
  });
  const statusSpan = new FakeElement("span", {
    attrs: { "data-copy-status": "", "aria-live": "polite" },
    textContent: "click to copy",
  });
  const code = new FakeElement("code", {
    classes: ["cmd-text"],
    textContent: "git clone --branch v3.8.1 --depth 1 https://github.com/pipelab-org/pipelock.git\nmake -C pipelock install",
  });
  copyBtn.appendChild(statusSpan);
  copyBtn.appendChild(code);
  await h.click(code);
  assert.equal(statusSpan.textContent, "Copied");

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

test("pricing, guide, compare, and install templates preserve approved offer terms and wiring", () => {
  const pricingLayout = readFileSync(path.join(repoRoot, "themes/pipelab/layouts/pricing/single.html"), "utf8");
  const pricingMd = readFileSync(path.join(repoRoot, "content/pricing.md"), "utf8");
  const installLayout = readFileSync(path.join(repoRoot, "themes/pipelab/layouts/_default/install.html"), "utf8");
  const strip = readFileSync(path.join(repoRoot, "themes/pipelab/layouts/shortcodes/first-run-strip.html"), "utf8");

  // Pricing hero puts no-card trial primary and sends Community to /install/
  assert.match(pricingLayout, /class="btn btn-primary"[^>]*data-event-value="pro_trial"/);
  assert.match(pricingLayout, /data-event-value="pro_founding"/);
  assert.match(pricingLayout, /href="\/install\/"[^>]*data-event="install_click"/);

  // Pricing cards put trial primary on Founding Pro and /install/ on Community
  assert.match(pricingMd, /href="\/install\/" class="btn btn-ghost" data-event="install_click"/);
  assert.match(pricingMd, /class="btn btn-primary"[^>]*data-event-value="pro_trial"/);
  assert.match(pricingMd, /No card, no automatic charge/);

  // Shared strip uses data/install.yaml via install/methods.html and PR #85 install_copy wiring
  assert.match(strip, /partial "install\/methods\.html"/);
  assert.match(strip, /data-cmd-copy data-copy-kind="install"/);

  // Install page has client guides and Pro trial note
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
