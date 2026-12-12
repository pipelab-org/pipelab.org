import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = file => readFileSync(file, "utf8");
const layout = read("themes/pipelab/layouts/pricing/single.html");
const card = read("content/pricing.md");
const paid = "https://buy.polar.sh/polar_cl_QTxAmBq1Fxuok8crBrvzbWsSm0IZfpQF875fM1FtvNb?product_id=";
const monthly = paid + "c5798a7b-a63f-4289-81df-ae71d14cd54b";
const annual = paid + "4b8274c0-cdbe-4e20-8648-ebfdc7a2ddd3";
const trial = "https://buy.polar.sh/polar_cl_ff23dTaTesK9RZrtU3nJqsjQJjRS3pFJCTRcR129P9L";

function links(value) {
  return [...(layout + card).matchAll(/<a href="([^"]+)"[^>]+data-event-value="([^"]+)"/g)]
    .filter(match => match[2] === value).map(match => match[1]);
}

test("hosted offers work without the billing script", () => {
  assert.deepEqual(links("pro_founding"), [monthly, monthly, annual]);
  assert.deepEqual(links("pro_trial"), [trial, trial, trial]);
  assert.match(card, /data-billing-toggle hidden/);
  assert.match(card, /data-annual-option> or <a href="[^"]+"[^>]*>pay \$490\/yr/);
});

test("billing changes both paid destinations and labels together", () => {
  const buttons = ["monthly", "annual"].map(bill => ({
    dataset: { bill }, classList: { toggle() {} },
    addEventListener(_, fn) { this.click = () => fn({ currentTarget: this }); },
    setAttribute(_, value) { this.pressed = value; },
  }));
  const prices = links("pro_founding").slice(0, 2).map(href => {
    const link = { href };
    return { closest: () => link };
  });
  const toggle = { hidden: true };
  const alternative = { querySelector: () => ({ href: annual }) };
  const elements = { "[data-billing-toggle]": toggle, "[data-annual-option]": alternative };
  const document = {
    querySelector: key => elements[key],
    querySelectorAll: key => key === "[data-billing-price]" ? prices : buttons,
  };
  runInNewContext(read("themes/pipelab/assets/js/pricing-billing.js"), { document });
  assert.equal(toggle.hidden, false);
  assert.equal(alternative.hidden, true);
  for (const [index, url, label] of [[1, annual, "$490/yr"], [0, monthly, "$49/mo"]]) {
    buttons[index].click();
    assert.equal(buttons[index].pressed, "true");
    assert.equal(buttons[1 - index].pressed, "false");
    for (const price of prices) {
      assert.equal(price.textContent, label);
      assert.equal(price.closest().href, url);
    }
  }
});

test("only pricing permits the Polar link and checkout frames", () => {
  assert.match(read("hugo.toml"), /^  polar_embed = true$/m);
  const headers = read("static/_headers");
  const policy = headers.match(/^  Content-Security-Policy: (.+)$/m)[1];
  const pricing = headers.match(/^\/pricing\/\n  ! Content-Security-Policy\n  Content-Security-Policy: (.+)$/m)[1];
  assert.match(policy, /frame-src [^;]+/);
  assert.equal(pricing, policy.replace(/frame-src [^;]+/, "$& https://buy.polar.sh https://polar.sh"));
  assert.equal(headers.split("\n").filter(line => line.includes("polar.sh")).length, 1);
});

test("recovery starts hidden even with checkout form styles", () => {
  assert.match(layout, /data-payment-failed hidden/);
  assert.match(read("themes/pipelab/assets/scss/_pricing.scss"), /\.pricing-checkout \{[^]*?form:not\(\[hidden\]\) \{/);
});

for (const outcome of ["error", "success", "direct success"]) {
  test("checkout protects the original payment through " + outcome, () => exerciseCheckout(outcome));
}

test("checkout actions follow the frame and stay reachable on touch and keyboard", () => {
  assert.match(layout, /data-payment-failed hidden[^]*?class="pricing-checkout-actions"[^]*?>Close<\/button>/);
  const css = read("themes/pipelab/assets/scss/_pricing.scss").split(".pricing-checkout {")[1];
  assert.match(css, /&:has\(iframe:not\(\[hidden\]\)\)\s*\{\s*width: 100%;\s*height: 100dvh;/);
  assert.match(css, /&:has\(\[role="status"\]\[hidden\]\) \.pricing-checkout-actions[^]*?\(pointer: fine\)[^]*?button:not\(:focus\)[^]*?clip-path: inset\(50%\)/);
  assert.match(css, /\(any-pointer: coarse\)[^]*?clip-path: none/);
  // Match the specificity of form:not([hidden]) so its shorthand cannot erase the inset.
  assert.match(css, /form:not\(\[hidden\]\)[^]*?form\.pricing-checkout-actions\s*\{\s*padding-block: 0\.25rem calc\(0\.25rem \+ env\(safe-area-inset-bottom\)\)/);
  assert.doesNotMatch(css, /display:\s*none|visibility:\s*hidden|\border:/);
});

function exerciseCheckout(outcome) {
  let click, message, expire, frame, close, delay, acknowledge;
  const recovery = { hidden: true, addEventListener(_, fn) { acknowledge = fn; } };
  const hosted = { parentElement: {} }, status = {}, help = { hidden: true };
  const link = {
    href: monthly, origin: new URL(monthly).origin, textContent: "Claim Pro $49/mo",
    addEventListener(_, fn) { click = fn; },
  };
  const dialog = {
    querySelector: key => key === ".pricing-checkout-actions a" ? hosted : key === "[data-payment-failed]" ? recovery : key === "[data-payment-help]" ? help : status,
    showModal() { dialog.open = true; },
    close() { dialog.open = false; close(); },
    addEventListener(type, fn) { if (type === "close") close = fn; },
    focus() { document.activeElement = dialog; },
    insertBefore(child, before) { assert.equal(before, hosted.parentElement); frame = child; },
  };
  const elements = {
    ".pricing-checkout": dialog, "[data-billing-toggle]": {},
    "[data-annual-option]": { querySelector: () => ({ href: annual }) },
  };
  const button = { dataset: {}, addEventListener() {}, setAttribute() {}, classList: { toggle() {} } };
  const document = {
    querySelector: key => elements[key],
    querySelectorAll: key => key === 'a[data-event-value="pro_founding"]' ? [link] :
      key === "[data-billing-price]" ? [{ closest: () => link }] : [button],
    createElement: () => ({ contentWindow: {}, remove() { frame = null; } }),
  };
  const window = { location: { origin: "https://pipelab.org", pathname: "/pricing/" }, addEventListener(_, fn) { message = fn; } };
  const script = read("themes/pipelab/assets/js/pricing-billing.js");
  for (const location of [
    { origin: "https://preview.example.org", pathname: "/pricing/" },
    { origin: "https://pipelab.org", pathname: "/another-page/" },
  ]) {
    runInNewContext(script, { document, window: { ...window, location }, URL });
    assert.equal(click, undefined);
  }
  runInNewContext(script, {
    document, window, URL, setTimeout(fn, ms) { expire = fn; delay = ms; }, clearTimeout() { expire = null; },
  });
  click({ button: 0, ctrlKey: true });
  assert.equal(frame, undefined);
  click({ button: 0, preventDefault() {} });
  assert.equal(delay, 10000);
  assert.equal(document.activeElement, dialog);
  assert.equal(frame.allow, "payment https://polar.sh");
  assert.equal(frame.referrerPolicy, "origin");
  assert.equal(frame.title, "Pipelock Pro checkout (Claim Pro $49/mo)");
  assert.equal(hosted.href, monthly);
  assert.equal(frame.src, monthly + "&embed=true&theme=dark&embed_origin=https%3A%2F%2Fpipelab.org");
  const loaded = { origin: "https://polar.sh", source: frame.contentWindow,
    data: { type: "POLAR_CHECKOUT", event: "loaded" } };
  message({ ...loaded, source: {} });
  message({ ...loaded, origin: "https://example.org" });
  assert.equal(frame.hidden, true);
  expire();
  assert.equal(frame, null);
  assert.equal(hosted.href, monthly);
  click({ button: 0, preventDefault() {} });
  message({ ...loaded, source: frame.contentWindow });
  assert.equal(frame.hidden, false);
  assert.equal(expire, null);
  const notify = event => message({ ...loaded, source: frame.contentWindow,
    data: { type: "POLAR_CHECKOUT", event, redirect: true, successURL: "https://example.org/" } });
  // Dismissing before Pay does not put the next checkout on hold.
  dialog.open = false;
  close();
  function reopen() {
    let prevented = false;
    click({ button: 0, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
  }
  function dismiss() {
    dialog.open = false;
    close();
  }
  function rejectRecovery() {
    let blocked = false;
    acknowledge({ preventDefault() { blocked = true; } });
    assert.equal(blocked, true);
    assert.equal(recovery.hidden, true);
    assert.equal(hosted.hidden, true);
    assert.doesNotMatch(status.textContent, /succeeded|successful|try again|retry/i);
  }
  reopen();
  notify("loaded");
  const original = frame;
  if (outcome !== "direct success") {
    notify("confirmed");
    notify("error");
    rejectRecovery();
    notify("confirmed");
    notify("loaded");
    notify("close");
    assert.equal(expire, null);
    assert.equal(dialog.open, true);
    dismiss();
    link.href = annual;
    for (let i = 0; i < 2; i++) {
      reopen();
      assert.equal(recovery.hidden, true);
      rejectRecovery();
      assert.equal(frame, original);
      assert.equal(help.hidden, false);
      assert.match(status.textContent, /monthly/);
      dismiss();
    }
  }
  notify(outcome === "error" ? "error" : "success");
  if (dialog.open) {
    notify("confirmed");
    notify("error");
    dismiss();
  }
  assert.equal(frame, null);
  reopen();
  assert.equal(frame, null);
  assert.equal(hosted.hidden, true);
  assert.equal(help.hidden, false);
  assert.equal(status.hidden, false);
  assert.equal(window.location.href, undefined);
  if (outcome !== "error") {
    rejectRecovery();
    assert.match(status.textContent, /Check your email/);
    return;
  }
  assert.match(status.textContent, /unknown/);
  assert.equal(recovery.hidden, false);
  acknowledge({ preventDefault() { assert.fail("verified failure blocked"); } });
  assert.equal(frame, null);
  dismiss();
  reopen();
  assert.equal(hosted.href, annual);
  assert.equal(hosted.hidden, false);
  assert.equal(help.hidden, true);
  // A queued close event from the previous dialog must not remove this frame.
  dialog.open = true;
  const reopened = frame;
  close();
  assert.ok(reopened);
  assert.equal(frame, reopened);
  dialog.open = false;
  close();
  link.href = "https://example.org/";
  link.origin = new URL(link.href).origin;
  click({ button: 0, preventDefault() { assert.fail("intercepted another host"); } });
  assert.equal(frame, null);
}

test("embed ignores modified, handled and foreign messages and falls back visibly", () => {
  let click, message, expire, frame;
  const hosted = { parentElement: {} }, status = {}, help = {}, recovery = { addEventListener() {} };
  const link = {
    href: monthly, origin: new URL(monthly).origin, textContent: "Claim Pro",
    addEventListener(_, fn) { click = fn; },
  };
  const dialog = {
    querySelector: key => key === ".pricing-checkout-actions a" ? hosted : key === "[data-payment-failed]" ? recovery : key === "[data-payment-help]" ? help : status,
    showModal() {}, close() { dialog.closed = true; }, addEventListener() {},
    focus() { document.activeElement = dialog; },
    insertBefore(child, before) { assert.equal(before, hosted.parentElement); frame = child; },
  };
  const elements = {
    ".pricing-checkout": dialog, "[data-billing-toggle]": {},
    "[data-annual-option]": { querySelector: () => ({ href: annual }) },
  };
  const button = { dataset: {}, addEventListener() {}, setAttribute() {}, classList: { toggle() {} } };
  const document = {
    querySelector: key => elements[key],
    querySelectorAll: key => key === 'a[data-event-value="pro_founding"]' ? [link] :
      key === "[data-billing-price]" ? [{ closest: () => link }] : [button],
    createElement: () => ({ contentWindow: {}, remove() { frame = null; } }),
  };
  const window = { location: { origin: "https://pipelab.org", pathname: "/pricing/" }, addEventListener(_, fn) { message = fn; } };
  runInNewContext(read("themes/pipelab/assets/js/pricing-billing.js"), {
    document, window, URL, setTimeout(fn) { expire = fn; }, clearTimeout() {},
  });
  for (const modifier of [{ button: 1 }, { button: 0, shiftKey: true }, { button: 0, altKey: true },
    { button: 0, metaKey: true }, { button: 0, ctrlKey: true }, { button: 0, defaultPrevented: true }]) {
    click({ ...modifier, preventDefault() { assert.fail("intercepted " + JSON.stringify(modifier)); } });
    assert.equal(frame, undefined);
  }
  let prevented = 0;
  click({ button: 0, preventDefault() { prevented++; } });
  assert.equal(prevented, 1);
  const trusted = { origin: "https://polar.sh", source: frame.contentWindow };
  message({ ...trusted, data: null });
  message({ ...trusted, data: { type: "OTHER", event: "loaded" } });
  message({ ...trusted, data: { type: "OTHER", event: "close" } });
  assert.equal(frame.hidden, true);
  assert.equal(dialog.closed, undefined);
  message({ ...trusted, data: { type: "POLAR_CHECKOUT", event: "close" } });
  assert.equal(dialog.closed, true);
  expire();
  assert.match(status.textContent, /Open it in a new tab/);
});
