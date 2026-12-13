import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../themes/pipelab/assets/js/site-base.js", import.meta.url), "utf8");

function boot({ analytics = false, posthog = "", pending = null, pathname = "/account/" } = {}) {
  const scripts = [];
  const storage = new Map();
  const gtagEvents = [];
  if (pending) storage.set("pl-pending-events", JSON.stringify(pending));
  const listeners = {};
  const document = {
    title: "Account",
    head: { appendChild(node) { scripts.push(node); return node; } },
    body: { appendChild() {}, removeChild() {} },
    documentElement: {},
    getElementById(id) {
      if (id !== "pl-site-config") return null;
      return { textContent: JSON.stringify({ googleAnalytics: "", posthog, analytics }) };
    },
    createElement(tag) {
      const node = { tagName: String(tag).toUpperCase(), src: "", attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } };
      return node;
    },
    getElementsByTagName() { return [{ parentNode: { insertBefore() {} } }]; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
  };
  const windowObj = {
    location: { pathname, href: `https://pipelab.org${pathname}`, origin: "https://pipelab.org", search: "", hash: "" },
    isSecureContext: true,
    addEventListener() {},
    removeEventListener() {},
    setTimeout() { return 1; },
    getComputedStyle() { return { getPropertyValue: () => "768px" }; },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    sessionStorage: {
      getItem: (key) => storage.has(key) ? storage.get(key) : null,
      setItem: (key, value) => { storage.set(key, value); },
      removeItem: (key) => { storage.delete(key); },
    },
    gtag(_cmd, name) { gtagEvents.push(name); },
  };
  windowObj.window = windowObj;
  vm.runInNewContext(source, { window: windowObj, document, navigator: {}, setTimeout: windowObj.setTimeout, URL, Promise });
  return { scripts, storage, listeners, document, gtagEvents };
}

test("an opted-out page drops a queued navigation event without loading analytics", () => {
  const ui = boot({
    pending: [{ eventName: "site_cta_click", properties: {}, destPath: "/account", ts: Date.now() }],
  });
  for (const fn of ui.listeners.DOMContentLoaded || []) fn();
  assert.equal(ui.storage.has("pl-pending-events"), false);
  assert.equal(ui.scripts.length, 0, "drain must not inject a third-party script");
});

test("an opted-out page does not queue or capture a click", () => {
  const ui = boot({ posthog: "ph_test" });
  const link = {
    textContent: "Pricing",
    classList: { contains: (name) => name === "btn" },
    getAttribute: (name) => (name === "href" ? "/pricing/" : null),
    hasAttribute: () => false,
    closest() { return link; },
  };
  const event = { target: link, defaultPrevented: false, button: 0 };
  for (const fn of ui.document.listeners?.click || ui.listeners.click || []) fn(event);
  assert.equal(ui.storage.has("pl-pending-events"), false);
  assert.deepEqual(ui.gtagEvents, []);
});

test("a page that did not opt out still drains a queued event", () => {
  const ui = boot({
    analytics: true,
    pending: [{ eventName: "site_cta_click", properties: { source_path: "/" }, destPath: "/pricing", ts: Date.now() }],
    pathname: "/pricing/",
  });
  for (const fn of ui.listeners.DOMContentLoaded || []) fn();
  assert.equal(ui.storage.has("pl-pending-events"), false);
  assert.ok(ui.scripts.some((node) => String(node.src).includes("analytics.ahrefs.com")));
});
