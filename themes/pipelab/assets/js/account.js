(() => {
  'use strict';

  // account-link.js removes the fragment before other scripts run and leaves
  // the token on plAccountLink. A hash that is still here means that script
  // did not run; strip it now. A fresh hash wins over a stashed token.
  const takeLinkToken = () => {
    const stashed = window.plAccountLink;
    if (typeof stashed === 'string') {
      try { delete window.plAccountLink; } catch (_) {}
    }
    let fromHash = '';
    if (window.location.hash.indexOf('#signin=') === 0) {
      fromHash = window.location.hash.slice('#signin='.length);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    return fromHash || (typeof stashed === 'string' ? stashed : '');
  };
  let linkToken = takeLinkToken();
  // Bumped when a new sign-in link arrives. Requests started before it ignore
  // their results, so an older read or confirmation cannot replace the new link.
  let flow = 0;

  const root = document.querySelector('[data-account]');
  if (!root) return;

  const states = Array.from(root.querySelectorAll('[data-state]'));
  const live = root.querySelector('[data-live]');
  const notice = root.querySelector('[data-notice]');
  const form = root.querySelector('[data-signin-form]');
  const emailInput = document.getElementById('account-email');
  const fieldError = root.querySelector('[data-field-error]');
  const submit = root.querySelector('[data-signin-submit]');
  let portalUrl = root.dataset.portalUrl || '';
  let busy = false;

  const money = (amount, currency) => {
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: (currency || 'usd').toUpperCase() })
        .format((amount || 0) / 100);
    } catch (_) {
      return '$' + ((amount || 0) / 100).toFixed(2);
    }
  };
  const day = (iso) => {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  };
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const announce = (message) => {
    if (!live) return;
    live.textContent = '';
    // A fresh text node makes screen readers repeat an identical message.
    window.setTimeout(() => { live.textContent = message || ''; }, 30);
  };

  // Leaving the signed-in view hides that card, which is not the same as
  // removing the email, plans and invoices from the page.
  // The first issue of an invoice is confirmed against the billing details
  // Polar will print, because Polar can't change an invoice afterwards.
  const hideInvoiceConfirm = ({ returnFocus = false } = {}) => {
    const panel = root.querySelector('[data-invoice-confirm]');
    if (!panel) return;
    const orderId = panel.dataset.order;
    panel.hidden = true;
    if (returnFocus && orderId) {
      // Keyboard users land back on the row they started from.
      const row = Array.from(root.querySelectorAll('[data-action="invoice"]')).find((b) => b.dataset.order === orderId);
      if (row) row.focus();
    }
    delete panel.dataset.order;
    delete panel.dataset.billing;
    const billing = panel.querySelector('[data-invoice-billing]');
    if (billing) billing.textContent = '';
  };

  const showInvoiceConfirm = (orderId, details) => {
    const panel = root.querySelector('[data-invoice-confirm]');
    if (!panel) return false;
    panel.dataset.order = orderId;
    // Sent back with Issue, so Polar issues only the details shown here.
    panel.dataset.billing = JSON.stringify({ name: details.name, address: details.address || [] });
    panel.querySelector('[data-invoice-billing]').textContent = [details.name].concat(details.address || []).join('\n');
    panel.hidden = false;
    panel.focus();
    return true;
  };

  const clearRenderedAccount = () => {
    const emailField = root.querySelector('[data-field="email"]');
    if (emailField) emailField.textContent = '';
    for (const sel of ['[data-plans]', '[data-invoices]', '[data-license-summary]', '[data-license-help]', '[data-signout-status]']) {
      const node = root.querySelector(sel);
      if (node) node.textContent = '';
    }
    root.querySelectorAll('[data-inline]').forEach((node) => { node.textContent = ''; });
    hideInvoiceConfirm();
  };

  const show = (name, { focus = true } = {}) => {
    if (name !== 'account') clearRenderedAccount();
    states.forEach((node) => { node.hidden = node.dataset.state !== name; });
    const active = root.querySelector('[data-state="' + name + '"]');
    if (!focus || !active) return;
    if (name === 'signin' && emailInput) {
      emailInput.focus();
    } else if (active.hasAttribute('tabindex')) {
      active.focus();
    }
  };

  const setPortal = (url) => {
    if (!url) return;
    portalUrl = url;
    document.querySelectorAll('[data-portal-link]').forEach((a) => { a.href = url; });
  };

  const setPreview = (on) => {
    document.querySelectorAll('[data-preview-only]').forEach((node) => { node.hidden = !on; });
  };

  const setNotice = (message) => {
    if (!notice) return;
    notice.textContent = message || '';
    notice.hidden = !message;
  };

  const api = async (path, options) => {
    const init = Object.assign({ credentials: 'same-origin', headers: {} }, options || {});
    if (init.body !== undefined) {
      init.method = init.method || 'POST';
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(init.body);
    }
    let res;
    try {
      res = await fetch('/api/account/' + path, init);
    } catch (_) {
      return { status: 0, data: {} };
    }
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (data && data.portal_url) setPortal(data.portal_url);
    return { status: res.status, data: data || {} };
  };

  const unavailable = (message) => {
    const target = root.querySelector('[data-unavailable-message]');
    if (target) target.textContent = message || 'Sign-in here isn’t available right now.';
    show('unavailable');
    announce('Account sign-in is unavailable. Use Polar’s customer portal instead.');
  };

  // ── Rendering ────────────────────────────────────────────

  const STATUS = {
    active: ['Active', 'is-active'],
    trial: ['Trial', 'is-trial'],
    canceling: ['Cancels at period end', 'is-warn'],
    attention: ['Payment needs attention', 'is-alert'],
    paused: ['Paused', 'is-warn'],
    ended: ['Ended', 'is-ended'],
  };

  const planLine = (plan) => {
    const parts = [];
    // A price only means something while the plan can still charge.
    if (plan.kind === 'subscription' && plan.amount && plan.status !== 'ended') {
      parts.push(money(plan.amount, plan.currency) + (plan.interval === 'year' ? ' per year' : plan.interval === 'month' ? ' per month' : ''));
    }
    const until = day(plan.access_until);
    // Pending is checked before any live sentence. A status of "trial" or
    // "active" with a pending license is an unfinished checkout, not a grant.
    if (plan.license === 'pending' && plan.kind === 'one_time') parts.push('This purchase isn’t paid yet. Your license is sent once the payment goes through.');
    else if (plan.license === 'pending') parts.push('The first payment hasn’t gone through yet. Finish it in billing to get your license.');
    else if (plan.status === 'active' && until) parts.push((plan.renews ? 'Renews ' : 'Access until ') + until);
    // Only the card-free trial has no charge; a card-backed trial on a paid
    // plan bills when it ends.
    else if (plan.status === 'trial' && until) {
      parts.push('Trial ends ' + until + (plan.tier === 'trial' ? '. No automatic charge.' : '. Polar charges your card when the trial ends unless you cancel.'));
    }
    else if (plan.status === 'canceling' && until) parts.push('Access until ' + until + '. Changed your mind? Resume it in billing.');
    else if (plan.status === 'attention' && plan.tier === 'trial') parts.push('Polar flagged a payment problem on this trial. This trial doesn’t charge a card.');
    else if (plan.status === 'attention' && plan.kind === 'one_time' && plan.payment === 'unpaid') parts.push('This purchase isn’t paid yet.');
    else if (plan.status === 'attention' && plan.kind === 'one_time') parts.push('This purchase was partly refunded. Check billing for details.');
    else if (plan.status === 'attention') parts.push('Polar couldn’t take the last payment. Update your card in billing to keep access.');
    else if (plan.status === 'paused') parts.push('Paused in Polar');
    else if (plan.status === 'ended') parts.push(until ? 'Ended ' + until : 'Ended');
    else if (plan.status === 'active' && plan.kind === 'one_time') parts.push('One-time purchase');
    return parts.join(' · ');
  };

  // The one next step a plan in this state needs, if it isn't billing.
  const planAction = (plan) => {
    // Nothing has been granted yet, so there is no trial to upgrade and no ended plan to replace.
    if (plan.license === 'pending') return null;
    // A card-backed trial already has a paid plan; billing is where it is canceled.
    if (plan.status === 'trial' && plan.tier === 'trial') return { href: '/pricing/', label: 'Upgrade to keep Pro after the trial' };
    if (plan.status === 'ended') return { href: '/pricing/', label: 'See plans' };
    return null;
  };

  const renderPlans = (plans) => {
    const list = root.querySelector('[data-plans]');
    const empty = root.querySelector('[data-plans-empty]');
    list.textContent = '';
    plans.forEach((plan) => {
      const item = el('li', 'account-plan');
      const head = el('div', 'account-plan-head');
      head.appendChild(el('h3', 'account-plan-name', plan.tier_label || plan.name));
      // A pending license has not been granted, so it never wears the trial badge.
      const status = STATUS[plan.license === 'pending' ? 'attention' : plan.status] || STATUS.ended;
      head.appendChild(el('span', 'account-badge ' + status[1], status[0]));
      item.appendChild(head);
      if (plan.tier_label && plan.name && plan.name.toLowerCase() !== plan.tier_label.toLowerCase()) {
        item.appendChild(el('p', 'account-muted', plan.name));
      }
      const line = planLine(plan);
      if (line) item.appendChild(el('p', 'account-plan-line', line));
      const action = planAction(plan);
      // Only the newest plan gets a call to action; older ended plans stay quiet.
      if (action && !list.querySelector('.account-plan-action')) {
        const link = el('a', 'account-plan-action', action.label);
        link.href = action.href;
        item.appendChild(link);
      }
      list.appendChild(item);
    });
    empty.hidden = plans.length > 0;
    list.hidden = plans.length === 0;
  };

  const supportLine = (account, before) => {
    const help = root.querySelector('[data-license-help]');
    const address = account.support_email || 'luckypipe@pipelab.org';
    help.textContent = before;
    const link = el('a', '', address);
    link.href = 'mailto:' + address + '?subject=' + encodeURIComponent('Resend my Pipelock license');
    help.appendChild(link);
    help.appendChild(document.createTextNode(' and we’ll send it again.'));
  };

  const renderLicense = (account) => {
    const summary = root.querySelector('[data-license-summary]');
    const actions = root.querySelector('[data-license-actions]');
    const help = root.querySelector('[data-license-help]');
    // A pending license has not been issued, so it never counts as current.
    const licensed = account.plans.filter((p) => p.license !== 'not_included' && p.license !== 'pending');
    const current = licensed.find((p) => p.license === 'issued') ||
      licensed.find((p) => p.license === 'at_risk' || p.license === 'paused') || licensed[0];
    actions.hidden = true;
    help.textContent = '';
    if (!current) {
      if (account.plans.some((p) => p.license === 'pending')) {
        summary.textContent = 'No license yet. It’s emailed to ' + account.email + ' once the payment goes through.';
        return;
      }
      summary.textContent = account.plans.length
        ? 'Your plans don’t include a Pipelock license.'
        : 'No license yet. The free trial or a plan comes with one, sent to this email.';
      return;
    }
    const until = day(current.access_until);
    const covers = 'Your license covers ' + (current.features || 'Pipelock Pro features');
    if (current.license === 'issued') {
      summary.textContent = current.renews
        ? covers + '. It renews automatically while the plan is active.'
        : covers + (until ? ' until ' + until + '.' : '.');
    } else if (current.license === 'at_risk' && current.kind === 'one_time') {
      summary.textContent = 'Your license is still on this purchase, but the payment was partly refunded. Check billing for details.';
    } else if (current.license === 'at_risk' && current.tier === 'trial') {
      summary.textContent = 'Polar flagged a payment problem on this trial. This trial doesn’t charge a card, and it doesn’t renew.';
    } else if (current.license === 'at_risk') {
      summary.textContent = 'Your license keeps working for now, but it stops renewing if the payment isn’t fixed.';
    } else if (current.license === 'paused') {
      summary.textContent = 'Your plan is paused, so no new license is issued until it resumes.';
    } else {
      summary.textContent = 'Your license expired' + (until ? ' on ' + until : '') + '. A new plan comes with a new one.';
      return;
    }
    if (account.license_resend) {
      actions.hidden = false;
      help.textContent = 'Licenses go to ' + account.email + ' and never appear on this page.';
    } else {
      supportLine(account, 'Licenses go to ' + account.email + '. Lost yours? Email ');
    }
  };

  // Polar takes a moment to write a new invoice, and the server keeps no
  // memory of the request. This tab remembers for 15 minutes which invoices it
  // asked Polar to issue, so a reload waits for the file instead of offering
  // to issue it again. Only order IDs are kept, and sign-out clears them.
  const ISSUED_PREFIX = 'pl-invoice-issued:';
  const ISSUED_MS = 15 * 60 * 1000;
  const issuedStore = () => {
    try { return window.sessionStorage || null; } catch (_) { return null; }
  };
  // Kept in memory too, so a browser that blocks storage still waits out the
  // 15 minutes on this page instead of offering the confirmation again.
  const issuedAt = new Map();
  const rememberIssued = (orderId) => {
    if (!orderId) return;
    const now = Date.now();
    issuedAt.set(orderId, now);
    const store = issuedStore();
    try { if (store) store.setItem(ISSUED_PREFIX + orderId, String(now)); } catch (_) {}
  };
  const forgetIssued = (orderId) => {
    issuedAt.delete(orderId);
    const store = issuedStore();
    try { if (store && orderId) store.removeItem(ISSUED_PREFIX + orderId); } catch (_) {}
  };
  const recentlyIssued = (orderId) => {
    const store = issuedStore();
    let at = NaN;
    try { at = Number(store && store.getItem(ISSUED_PREFIX + orderId)); } catch (_) {}
    if (!(at > 0)) at = issuedAt.get(orderId) || NaN;
    if (!(at > 0)) return false;
    if (Date.now() - at > ISSUED_MS) { forgetIssued(orderId); return false; }
    return true;
  };
  const forgetAllIssued = () => {
    issuedAt.clear();
    const store = issuedStore();
    if (!store) return;
    try {
      const keys = [];
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (key && key.indexOf(ISSUED_PREFIX) === 0) keys.push(key);
      }
      keys.forEach((key) => store.removeItem(key));
    } catch (_) {}
  };

  const INVOICE_LABEL = {
    ready: 'Download invoice',
    on_request: 'Get invoice',
  };

  const renderInvoices = (invoices) => {
    const body = root.querySelector('[data-invoices]');
    const wrap = root.querySelector('[data-invoices-wrap]');
    const empty = root.querySelector('[data-invoices-empty]');
    body.textContent = '';
    hideInvoiceConfirm();
    invoices.forEach((row) => {
      const tr = el('tr');
      tr.appendChild(el('td', '', day(row.date)));
      const item = el('td', '', row.description);
      if (row.status === 'refunded' || row.status === 'partially_refunded') {
        item.appendChild(el('span', 'account-badge is-ended', row.status === 'refunded' ? 'Refunded' : 'Partly refunded'));
      }
      tr.appendChild(item);
      tr.appendChild(el('td', 'account-num', money(row.amount, row.currency)));
      const cell = el('td', 'account-invoice-cell');
      if (INVOICE_LABEL[row.invoice]) {
        const button = el('button', 'account-link-button', INVOICE_LABEL[row.invoice]);
        button.type = 'button';
        button.dataset.action = 'invoice';
        button.dataset.order = row.id;
        button.dataset.invoice = row.invoice;
        if (row.invoice === 'ready') forgetIssued(row.id);
        button.setAttribute('aria-label', INVOICE_LABEL[row.invoice] + ', ' + row.description + ', ' + day(row.date));
        cell.appendChild(button);
        // Already asked Polar to issue it in this tab: wait for the file.
        if (row.invoice === 'on_request' && recentlyIssued(row.id)) markInvoiceDownload(button, true);
      } else {
        cell.appendChild(el('span', 'account-muted', row.invoice === 'not_needed' ? 'No charge' : 'Not paid'));
      }
      tr.appendChild(cell);
      body.appendChild(tr);
    });
    wrap.hidden = invoices.length === 0;
    empty.hidden = invoices.length > 0;
  };

  const renderAccount = (account) => {
    root.querySelector('[data-field="email"]').textContent = account.email;
    setPreview(Boolean(account.preview));
    renderPlans(account.plans || []);
    renderLicense(account);
    renderInvoices(account.invoices || []);
    // Nothing to bill yet: no plans and no orders means Polar's portal is empty.
    const billing = root.querySelector('[data-billing]');
    if (billing) billing.hidden = !(account.plans || []).length && !(account.invoices || []).length;
    // Card and plan changes only make sense for a paid subscription that is
    // still running. The card-free trial and an ended plan have past orders
    // and billing details, not a card to update.
    const copy = root.querySelector('[data-billing-copy]');
    if (copy) {
      const running = (account.plans || []).some((plan) =>
        plan.kind === 'subscription' && plan.status !== 'ended' && plan.tier !== 'trial' && plan.license !== 'pending');
      copy.textContent = running
        ? 'Update your card, change or cancel your plan, and edit billing details in Polar’s portal. You’ll come back here when you’re done.'
        : 'See your past orders and edit billing details in Polar’s portal. You’ll come back here when you’re done.';
    }
  };

  // ── Flows ────────────────────────────────────────────────

  const SIGNED_OUT_NOTICE = {
    expired: 'Your session ended after an hour. Sign in again to continue.',
    account_changed: 'Your billing email changed, so we signed you out. Sign in with the new address.',
  };

  const loadAccount = async ({ focus = true } = {}) => {
    const started = flow;
    show('loading', { focus: false });
    const { status, data } = await api('me');
    if (started !== flow) return;
    if (status === 200 && data.signed_in) {
      renderAccount(data);
      show('account', { focus });
      announce('Signed in as ' + data.email + '.');
      return;
    }
    setPreview(Boolean(data.preview));
    if ((status === 200 && data.signed_in === false) || status === 401) {
      setNotice(SIGNED_OUT_NOTICE[data.reason] || '');
      show('signin', { focus: focus && Boolean(SIGNED_OUT_NOTICE[data.reason]) });
      if (SIGNED_OUT_NOTICE[data.reason]) announce(SIGNED_OUT_NOTICE[data.reason]);
      return;
    }
    unavailable(status === 503 ? '' : 'We couldn’t load your account just now.');
  };

  const confirmLink = async () => {
    if (busy) return;
    busy = true;
    const button = root.querySelector('[data-action="confirm"]');
    if (button) button.disabled = true;
    const submitted = linkToken;
    const started = flow;
    const { status, data } = await api('session', { body: { token: submitted } });
    busy = false;
    if (button) button.disabled = false;
    if (started !== flow) return;
    if (status === 200) {
      linkToken = '';
      await loadAccount();
      return;
    }
    if (status === 503 || status === 0 || status >= 500) {
      unavailable(status === 503 ? '' : 'We couldn’t finish signing you in just now.');
      return;
    }
    linkToken = '';
    setNotice(data.message || 'That sign-in link didn’t work. Request a new one.');
    show('signin');
    announce(data.message || 'That sign-in link didn’t work.');
  };

  const setFieldError = (message) => {
    fieldError.textContent = message || '';
    emailInput.setAttribute('aria-invalid', message ? 'true' : 'false');
  };

  const resetTurnstile = () => {
    if (!window.turnstile) return;
    try { window.turnstile.reset(); } catch (_) {}
  };

  if (form) {
    emailInput.addEventListener('input', () => setFieldError(''));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;
      setNotice('');
      const email = emailInput.value.trim();
      if (!email || !emailInput.checkValidity()) {
        setFieldError('Enter the email address you bought with.');
        emailInput.focus();
        return;
      }
      const turnstileField = form.querySelector('[name="cf-turnstile-response"]');
      busy = true;
      submit.disabled = true;
      submit.textContent = 'Sending…';
      const started = flow;
      const { status, data } = await api('sign-in', {
        body: { email, turnstile: turnstileField ? turnstileField.value : '' },
      });
      busy = false;
      submit.disabled = false;
      submit.textContent = 'Email me a sign-in link';
      resetTurnstile();
      // A sign-in link that arrived meanwhile keeps the confirm step on screen.
      if (started !== flow) return;
      if (status === 202) {
        root.querySelector('[data-sent-message]').textContent = data.message;
        show('sent');
        announce(data.message);
        return;
      }
      if (status === 400) {
        setFieldError(data.message || 'Enter the email address you bought with.');
        emailInput.focus();
        return;
      }
      if (status === 403) {
        setNotice(data.message || 'The human check didn’t pass. Try again.');
        announce(data.message || 'The human check didn’t pass.');
        return;
      }
      unavailable(status === 503 ? '' : 'We couldn’t send a link just now.');
    });
  }

  // Results appear next to the control that asked for them.
  const actionStatus = (target, message) => {
    const section = target.closest('section');
    const inline = section && section.querySelector('[data-inline]');
    if (!inline) {
      announce(message);
      return;
    }
    inline.textContent = '';
    window.setTimeout(() => { inline.textContent = message || ''; }, 30);
  };

  const markInvoiceDownload = (button, pending) => {
    button.dataset.invoice = 'ready';
    if (pending) {
      button.dataset.issued = '1';
      // A reload restores this mark. Rewriting the timestamp would keep the
      // 15-minute window open for as long as this tab keeps loading.
      if (!recentlyIssued(button.dataset.order)) rememberIssued(button.dataset.order);
    } else {
      delete button.dataset.issued;
      forgetIssued(button.dataset.order);
    }
    button.textContent = INVOICE_LABEL.ready;
    const label = button.getAttribute('aria-label') || '';
    if (label.indexOf(INVOICE_LABEL.on_request) !== -1) {
      button.setAttribute('aria-label', label.replace(INVOICE_LABEL.on_request, INVOICE_LABEL.ready));
    }
  };

  root.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-action]');
    if (!target || !root.contains(target)) return;
    const action = target.dataset.action;
    // Every action below that waits on the server checks this after the reply,
    // so a sign-in link that arrived meanwhile keeps the confirm step.
    const started = flow;
    if (action === 'confirm') {
      confirmLink();
    } else if (action === 'restart') {
      setNotice('');
      show('signin');
    } else if (action === 'retry') {
      // A link that failed to confirm for a temporary reason is still usable.
      if (linkToken) offerConfirm();
      else loadAccount();
    } else if (action === 'sign-out') {
      if (busy) return;
      busy = true;
      target.disabled = true;
      const statusLine = root.querySelector('[data-signout-status]');
      const { status } = await api('sign-out', { body: {} });
      busy = false;
      target.disabled = false;
      if (started !== flow) return;
      // The cookie is cleared only when the server says so. Any other result
      // leaves the session in place, so the page must not say signed out.
      if (status !== 204) {
        const message = 'We couldn’t sign you out. Check your connection and try again.';
        if (statusLine) statusLine.textContent = message;
        announce(message);
        return;
      }
      if (statusLine) statusLine.textContent = '';
      setNotice('');
      if (emailInput) emailInput.value = '';
      show('signin');
      forgetAllIssued();
      announce('Signed out.');
    } else if (action === 'portal') {
      if (busy) return;
      busy = true;
      target.disabled = true;
      target.textContent = 'Opening Polar…';
      const { status, data } = await api('portal', { body: {} });
      busy = false;
      target.disabled = false;
      target.textContent = 'Manage billing';
      if (started !== flow) return;
      if (status === 200 && data.url) {
        window.location.assign(data.url);
        return;
      }
      if (status === 401) {
        loadAccount();
        return;
      }
      actionStatus(target, 'Polar didn’t open just now. Use Polar’s customer portal link in Help.');
    } else if (action === 'invoice') {
      if (busy) return;
      // Set when this page already asked Polar to issue and the file is not ready.
      let awaiting = target.dataset.issued === '1';
      if (awaiting && !recentlyIssued(target.dataset.order)) {
        // The 15 minutes ran out while the page stayed open: offer the
        // confirmation again instead of waiting forever.
        delete target.dataset.issued;
        target.dataset.invoice = 'on_request';
        target.textContent = INVOICE_LABEL.on_request;
        awaiting = false;
      }
      const firstIssue = target.dataset.invoice === 'on_request';
      busy = true;
      target.disabled = true;
      // An issued invoice opens in one click: open the tab during the click so
      // popup blockers allow it, then point it at the invoice once Polar
      // answers. A first issue, and a file Polar is still writing, open no tab.
      const tab = firstIssue || awaiting ? null : window.open('', '_blank');
      if (tab) tab.opener = null;
      const { status, data } = await api('invoice', { body: { order_id: target.dataset.order } });
      busy = false;
      target.disabled = false;
      if (started !== flow) {
        if (tab) tab.close();
        return;
      }
      if (status === 200 && data.state === 'ready' && data.url && (firstIssue || awaiting)) {
        // Ready now, but this click did not pre-open a tab. The next click does.
        markInvoiceDownload(target, false);
        actionStatus(target, 'This invoice is ready. Select Download invoice to open it.');
        return;
      }
      if (status === 200 && data.state === 'ready' && data.url) {
        if (tab) tab.location.href = data.url;
        else window.location.assign(data.url);
        actionStatus(target, 'Invoice opened in a new tab.');
        return;
      }
      if (tab) tab.close();
      if (status === 401) {
        loadAccount();
        return;
      }
      if (awaiting && status === 200) {
        // The customer already confirmed. Asking again would send a second issue.
        if (data.state === 'needs_details' || data.state === 'unavailable') {
          forgetIssued(target.dataset.order);
          delete target.dataset.issued;
          target.dataset.invoice = 'on_request';
          target.textContent = INVOICE_LABEL.on_request;
        }
        actionStatus(target, data.state === 'confirm' || data.state === 'generating'
          ? 'Polar is issuing this invoice. It will be ready to download in a minute.'
          : (data.message || 'That invoice isn’t available right now. Try Polar’s customer portal.'));
        return;
      }
      if (status === 200 && data.state === 'confirm' && data.billing && showInvoiceConfirm(target.dataset.order, data.billing)) {
        announce('Check the billing details before Polar issues this invoice.');
        return;
      }
      actionStatus(target, data.message || 'That invoice isn’t available right now. Try Polar’s customer portal.');
    } else if (action === 'invoice-issue') {
      const panel = root.querySelector('[data-invoice-confirm]');
      const orderId = panel && panel.dataset.order;
      if (busy || !orderId) return;
      let billing = null;
      try { billing = JSON.parse(panel.dataset.billing || 'null'); } catch (_) { billing = null; }
      busy = true;
      target.disabled = true;
      const { status, data } = await api('invoice', { body: { order_id: orderId, issue: true, billing } });
      busy = false;
      target.disabled = false;
      if (started !== flow) return;
      if (status === 401) {
        loadAccount();
        return;
      }
      if (status === 200 && data.state === 'confirm' && data.billing && showInvoiceConfirm(orderId, data.billing)) {
        // The details changed since they were shown. Nothing was issued.
        actionStatus(target, data.message || 'The billing details changed. Check them again.');
        return;
      }
      const issued = status === 200 && data.state === 'generating';
      const readyNow = status === 200 && data.state === 'ready' && data.url;
      if (issued || readyNow) {
        root.querySelectorAll('[data-action="invoice"]').forEach((button) => {
          if (button.dataset.order !== orderId) return;
          markInvoiceDownload(button, issued);
        });
      }
      actionStatus(target, issued
        ? 'Polar is issuing this invoice. It will be ready to download in a minute.'
        : readyNow
          ? 'This invoice is ready. Select Download invoice to open it.'
          : (data.message || 'That invoice isn’t available right now. Try Polar’s customer portal.'));
      hideInvoiceConfirm({ returnFocus: true });
    } else if (action === 'invoice-cancel') {
      hideInvoiceConfirm({ returnFocus: true });
    } else if (action === 'license') {
      if (busy) return;
      busy = true;
      target.disabled = true;
      const { status, data } = await api('license', { body: {} });
      busy = false;
      target.disabled = false;
      if (started !== flow) return;
      if (status === 401) {
        loadAccount();
        return;
      }
      actionStatus(target, data.message || 'We couldn’t resend it right now. Email luckypipe@pipelab.org.');
    }
  });

  const offerConfirm = () => {
    setNotice('');
    show('confirm');
    announce('Your sign-in link is ready. Continue to open your account.');
  };

  // A link opened in a tab already on this page only changes the fragment.
  window.addEventListener('hashchange', () => {
    const token = takeLinkToken();
    if (!token) return;
    flow += 1;
    linkToken = token;
    offerConfirm();
  });

  if (linkToken) {
    offerConfirm();
  } else {
    loadAccount({ focus: false });
  }
})();
