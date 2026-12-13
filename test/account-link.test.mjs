import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const linkSrc = readFileSync(new URL("../themes/pipelab/assets/js/account-link.js", import.meta.url), "utf8");
const accountSrc = readFileSync(new URL("../themes/pipelab/assets/js/account.js", import.meta.url), "utf8");
const baseof = readFileSync(new URL("../themes/pipelab/layouts/_default/baseof.html", import.meta.url), "utf8");

function runLinkScript(location) {
  const listeners = [];
  const replaced = [];
  const window = {
    location,
    history: {
      replaceState(_state, _title, next) {
        replaced.push(next);
        const url = new URL(next, "https://pipelab.org");
        location.pathname = url.pathname;
        location.search = url.search;
        location.hash = "";
      },
    },
    addEventListener(type, fn) {
      listeners.push({ type, fn });
    },
  };
  window.window = window;
  vm.runInNewContext(linkSrc, { window, Object });
  return { window, listeners, replaced };
}

test("the account page strips the sign-in fragment before any other script", () => {
  const tagAt = baseof.indexOf("$accountLink");
  const siteBaseAt = baseof.indexOf('{{ partial "site-base.html"');
  assert.ok(tagAt > 0, "account-link.js is referenced from the head");
  assert.ok(siteBaseAt > tagAt, "the link script is before the deferred site script");
  assert.ok(baseof.slice(0, tagAt).includes('eq .Type "account"'), "only the account page gets the script");
  assert.ok(baseof.slice(0, tagAt).includes(".Params.no_analytics"));
  const head = baseof.slice(0, siteBaseAt);
  const firstScript = head.indexOf("<script");
  assert.equal(firstScript, head.indexOf('<script src="{{ $accountLink.RelPermalink }}"'));
  const tag = head.slice(firstScript).match(/^<script src="\{\{ \$accountLink\.RelPermalink \}\}"[^>]*><\/script>/);
  assert.ok(tag, "the link script is a real script tag");
  assert.equal(/\s(?:defer|async)(?:\s|>)/.test(tag[0]), false);
});

test("a sign-in fragment is removed and kept off the enumerable window", () => {
  const location = { hash: "#signin=payload.mac", pathname: "/account/", search: "?x=1" };
  const { window, replaced, listeners } = runLinkScript(location);
  assert.equal(window.plAccountLink, "payload.mac");
  assert.equal(Object.prototype.propertyIsEnumerable.call(window, "plAccountLink"), false);
  assert.deepEqual(replaced, ["/account/?x=1"]);
  assert.equal(location.hash, "");
  assert.equal(listeners.some((listener) => listener.type === "hashchange"), true);
});

test("the page script takes the stashed token off the window", () => {
  const location = { hash: "#signin=payload.mac", pathname: "/account/", search: "" };
  const { window } = runLinkScript(location);
  assert.equal(window.plAccountLink, "payload.mac");
  const document = {
    querySelector() { return null; },
    getElementById() { return null; },
  };
  vm.runInNewContext(accountSrc, { window, document });
  assert.equal(window.plAccountLink, undefined);
  assert.equal(location.hash, "");
});

test("a later fragment is stripped by the first hashchange listener", () => {
  const location = { hash: "", pathname: "/account/", search: "" };
  const { window, listeners, replaced } = runLinkScript(location);
  location.hash = "#signin=next.token";
  listeners.find((listener) => listener.type === "hashchange").fn();
  assert.equal(window.plAccountLink, "next.token");
  assert.deepEqual(replaced, ["/account/"]);
  assert.equal(location.hash, "");
});
