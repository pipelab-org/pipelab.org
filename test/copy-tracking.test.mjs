import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const scriptSource = readFileSync(
  path.resolve(import.meta.dirname, "../themes/pipelab/assets/js/site-base.js"),
  "utf8"
);

class FakeElement {
  constructor(tagName, { attrs = {}, textContent = "", parent = null } = {}) {
    this.tagName = tagName.toUpperCase();
    this.attrs = new Map(Object.entries(attrs));
    this.textContent = textContent;
    this.parentElement = parent;
    this.children = [];
    this.classes = new Set();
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
      if (s.startsWith("[") && s.endsWith("]")) {
        return this.hasAttribute(s.slice(1, -1));
      }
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
    if (selector === "code") {
      return this.children.find((c) => c.tagName === "CODE") || null;
    }
    return null;
  }
}

function createHarness({ clipboardShouldFail = false, clipboardPromiseFactory = null, pathname = "/install/" } = {}) {
  const docListeners = new Map();
  const posthogEvents = [];
  const gtagEvents = [];
  const copiedValues = [];
  const targetsBySelector = new Map();

  const document = {
    documentElement: {},
    head: { appendChild() {} },
    body: { appendChild() {}, removeChild() {} },
    title: "Test",
    getElementById(id) {
      if (id === "pl-site-config") {
        return { textContent: JSON.stringify({ googleAnalytics: "", posthog: "" }) };
      }
      return null;
    },
    querySelector(selector) {
      return targetsBySelector.get(selector) || null;
    },
    querySelectorAll() {
      return [];
    },
    createElement(tag) {
      return new FakeElement(tag);
    },
    getElementsByTagName() {
      return [{ parentNode: { insertBefore() {} } }];
    },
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
      capture(name, props) {
        posthogEvents.push({ name, props });
      },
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
        writeText(text) {
          copiedValues.push(text);
          if (clipboardPromiseFactory) return clipboardPromiseFactory(text);
          return clipboardShouldFail
            ? Promise.reject(new Error("clipboard denied"))
            : Promise.resolve();
        },
      },
    },
    setTimeout: windowObj.setTimeout,
    URL,
    Promise,
  };

  vm.runInNewContext(scriptSource, sandbox);

  // Simulate posthogReady already initialized (without altering lazy-load).
  windowObj.posthogReady = (fn) => fn(windowObj.posthog);

  // Trigger DOMContentLoaded listeners so copy handlers register.
  for (const fn of docListeners.get("DOMContentLoaded") || []) {
    fn();
  }

  async function click(element) {
    for (const fn of docListeners.get("click") || []) {
      fn({ target: element });
    }
    await new Promise((resolve) => setImmediate(resolve));
  }

  return { click, posthogEvents, gtagEvents, copiedValues, targetsBySelector };
}

test("failed clipboard write emits zero copy events", async () => {
  const h = createHarness({ clipboardShouldFail: true });
  const btn = new FakeElement("button", {
    attrs: {
      "data-cmd-copy": "",
      "data-copy-kind": "install",
      "data-copy-source": "install_hero",
      "data-copy-placement": "install-hero",
      "data-copy-value": "go",
      "data-event": "should_not_fire_on_click",
    },
  });
  const span = new FakeElement("span", { textContent: "git clone https://github.com/pipelab-org/pipelock.git" });
  span.classList.add("cmd-text");
  btn.appendChild(span);

  await h.click(span);

  assert.equal(h.posthogEvents.length, 0);
  assert.equal(h.gtagEvents.length, 0);
});

test("successful install copy emits install_copy once without copied text", async () => {
  const secretCmd = "git clone --branch v3.7.1 --depth 1 https://github.com/pipelab-org/pipelock.git";
  const h = createHarness({ pathname: "/install/" });
  const btn = new FakeElement("button", {
    attrs: {
      "data-cmd-copy": "",
      "data-copy-kind": "install",
      "data-copy-source": "install_hero",
      "data-copy-placement": "install-hero",
      "data-copy-value": "go",
    },
  });
  const span = new FakeElement("span", { textContent: secretCmd });
  span.classList.add("cmd-text");
  btn.appendChild(span);

  await h.click(span);

  assert.deepEqual(h.copiedValues, [secretCmd]);
  assert.equal(h.posthogEvents.length, 1);
  assert.equal(h.gtagEvents.length, 1);
  assert.equal(h.posthogEvents[0].name, "install_copy");
  assert.equal(h.gtagEvents[0].name, "install_copy");
  assert.deepEqual({ ...h.posthogEvents[0].props }, {
    source_path: "/install/",
    copy_source: "install_hero",
    placement: "install-hero",
    value: "go",
  });
  assert.ok(!JSON.stringify(h.posthogEvents[0].props).includes("git clone"));
});

test("successful general command copies emit command_copy once and never forward text", async () => {
  const h = createHarness({ pathname: "/learn/mcp-proxy/" });

  // 1. [data-cmd-copy] non-install command
  const row = new FakeElement("button", {
    attrs: {
      "data-cmd-copy": "",
      "data-copy-source": "install_mcp",
      "data-copy-placement": "install-runbook",
    },
  });
  const rowSpan = new FakeElement("span", { textContent: "pipelock mcp proxy -- ./mcp-server" });
  rowSpan.classList.add("cmd-text");
  row.appendChild(rowSpan);
  await h.click(rowSpan);

  // 2. [data-code-copy] shell block
  const pre = new FakeElement("pre");
  const code = new FakeElement("code", { textContent: "pipelock verify-receipt secret-token-123" });
  const codeBtn = new FakeElement("button", { attrs: { "data-code-copy": "" } });
  pre.appendChild(code);
  pre.appendChild(codeBtn);
  await h.click(codeBtn);

  // 3. [data-copy-target] IDE setup button
  const target = new FakeElement("span", { textContent: "pipelock claude setup --secret-arg" });
  h.targetsBySelector.set("#hp-ide-cmd", target);
  const targetBtn = new FakeElement("button", {
    attrs: {
      "data-copy-target": "#hp-ide-cmd",
      "data-copy-source": "ide_setup",
      "data-copy-placement": "ide-tabs",
      "data-copy-value": "claude-code",
      "data-event": "legacy_click_event_ignored",
    },
    textContent: "copy",
  });
  await h.click(targetBtn);

  assert.equal(h.posthogEvents.length, 3);
  assert.equal(h.gtagEvents.length, 3);
  assert.deepEqual(
    h.posthogEvents.map((e) => e.name),
    ["command_copy", "command_copy", "command_copy"]
  );
  assert.equal(targetBtn.classList.contains("is-copied"), true);
  assert.equal(targetBtn.textContent, "copied");

  const serialized = JSON.stringify(h.posthogEvents);
  assert.ok(!serialized.includes("mcp-server"));
  assert.ok(!serialized.includes("secret-token-123"));
  assert.ok(!serialized.includes("secret-arg"));
  assert.ok(!serialized.includes("legacy_click_event_ignored"));
});

test("copy event snapshots active selection before async clipboard completion", async () => {
  let resolveWrite;
  const h = createHarness({
    pathname: "/install/",
    clipboardPromiseFactory: () => new Promise((resolve) => { resolveWrite = resolve; }),
  });

  const btn = new FakeElement("button", {
    attrs: {
      "data-cmd-copy": "",
      "data-copy-kind": "install",
      "data-copy-source": "install_hero",
      "data-copy-placement": "install-hero",
      "data-copy-value": "go",
    },
  });
  const span = new FakeElement("span", { textContent: "git clone https://github.com/pipelab-org/pipelock.git" });
  span.classList.add("cmd-text");
  btn.appendChild(span);

  // Trigger click while clipboard write is still pending, then switch tab selection.
  await h.click(span);
  assert.equal(h.posthogEvents.length, 0);
  btn.setAttribute("data-copy-value", "docker");

  resolveWrite();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(h.posthogEvents.length, 1);
  assert.equal(h.posthogEvents[0].name, "install_copy");
  assert.equal(h.posthogEvents[0].props.value, "go");
});
