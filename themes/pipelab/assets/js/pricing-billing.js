(function () {
  'use strict';

  // Monthly/Annual toggle. Updates price + period text on the Founding card
  // (the only paid tier whose annual presentation differs). Uses aria-pressed
  // for the segmented control semantics, not role="tablist".
  var btns = document.querySelectorAll('[data-billing-toggle] [data-bill]');
  var amount = document.querySelector('[data-price-amount]');
  var period = document.querySelector('[data-price-period]');
  var strike = document.querySelector('[data-strike-monthly]');
  var detail = document.querySelector('[data-tier-period-detail]');
  var toggle = document.querySelector('[data-billing-toggle]');
  var prices = document.querySelectorAll('[data-billing-price]');
  var annual = document.querySelector('[data-annual-option]');
  if (!btns.length || !prices.length || !annual || !toggle) return;
  var monthlyUrl = prices[0].closest('a').href;
  var annualUrl = annual.querySelector('a').href;

  function setBilling(mode) {
    var isAnnual = mode === 'annual';
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].dataset.bill === mode;
      btns[i].classList.toggle('is-active', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    prices.forEach(function (price) {
      price.textContent = isAnnual ? '$490/yr' : '$49/mo';
      price.closest('a').href = isAnnual ? annualUrl : monthlyUrl;
    });
    if (amount) amount.textContent = isAnnual ? '490' : '49';
    if (period) period.textContent = isAnnual ? '/yr' : '/mo';
    if (strike) strike.textContent = isAnnual ? strike.dataset.strikeAnnual : strike.dataset.strikeMonthly;
    if (detail) detail.textContent = isAnnual ? detail.dataset.periodAnnual : detail.dataset.periodMonthly;
  }

  for (var i = 0; i < btns.length; i++) {
    btns[i].addEventListener('click', function (e) {
      setBilling(e.currentTarget.dataset.bill);
    });
  }
  setBilling('monthly');
  annual.hidden = true;
  toggle.hidden = false;

  var dialog = document.querySelector('.pricing-checkout');
  // Previews and alternate hosts keep the same interval-specific hosted links.
  if (!dialog || !dialog.showModal || window.location.origin !== 'https://pipelab.org' ||
      window.location.pathname !== '/pricing/') return;
  var hosted = dialog.querySelector('.pricing-checkout-actions a');
  var status = dialog.querySelector('[role="status"]');
  var recovery = dialog.querySelector('[data-payment-failed]');
  var help = dialog.querySelector('[data-payment-help]');
  if (!hosted || !recovery || !help) return;
  // Provider events guide the dialog. They do not verify payment or grant access.
  var paymentEvent = null;
  var frame;
  var timeout;

  function openCheckout() {
    dialog.showModal();
    // Start on the dialog, outside both the new-tab link and the Polar frame.
    dialog.focus();
  }

  function clearCheckout() {
    clearTimeout(timeout);
    if (frame) frame.remove();
    frame = null;
  }

  function showPaymentStatus() {
    hosted.hidden = true;
    help.hidden = false;
    status.hidden = false;
    recovery.hidden = paymentEvent !== 'error' || !!frame;
    if (paymentEvent === 'confirmed') {
      var interval = hosted.href === annualUrl ? 'annual' : 'monthly';
      status.textContent = 'Your ' + interval + ' checkout is still open. Complete any bank verification below. Check your email and payment method before making another payment.';
    } else if (paymentEvent === 'error') {
      status.textContent = 'Your payment status is unknown. Check your email and payment method for pending or completed charges. Only continue if you verified the payment failed.';
    } else {
      status.textContent = 'Check your email for confirmation from Polar. Don’t pay again if you see a pending or completed charge.';
    }
  }

  recovery.addEventListener('submit', function (event) {
    if (paymentEvent !== 'error' || frame || recovery.hidden) {
      event.preventDefault();
      return;
    }
    paymentEvent = null;
    recovery.hidden = true;
    help.hidden = true;
  });
  dialog.addEventListener('close', function () {
    // A queued close can arrive after the dialog has already reopened.
    // Keep the original Polar session alive for any bank verification step.
    if (!dialog.open && paymentEvent !== 'confirmed') clearCheckout();
  });
  window.addEventListener('message', function (event) {
    if (!frame || event.source !== frame.contentWindow || event.origin !== 'https://polar.sh' ||
        !event.data || event.data.type !== 'POLAR_CHECKOUT') return;
    var name = event.data.event;
    if (name === 'close' && paymentEvent !== 'confirmed') dialog.close();
    if (name === 'success' || (name === 'confirmed' && paymentEvent !== 'success') ||
        (name === 'error' && paymentEvent === 'confirmed')) {
      clearTimeout(timeout);
      paymentEvent = name;
      if (name !== 'confirmed' && !dialog.open) clearCheckout();
      showPaymentStatus();
      return;
    }
    if (name === 'loaded' && !paymentEvent) {
      clearTimeout(timeout);
      status.hidden = true;
      frame.hidden = false;
    }
  });

  document.querySelectorAll('a[data-event-value="pro_founding"]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.altKey || link.origin !== 'https://buy.polar.sh') return;
      if (frame && paymentEvent !== 'confirmed') clearCheckout();
      if (paymentEvent) {
        event.preventDefault();
        showPaymentStatus();
        openCheckout();
        return;
      }
      var url = new URL(link.href);
      // Match Polar's embedded checkout link protocol. Keep the hosted URL intact.
      url.searchParams.set('embed', 'true');
      url.searchParams.set('theme', 'dark');
      url.searchParams.set('embed_origin', window.location.origin);
      hosted.hidden = false;
      hosted.href = link.href;
      status.hidden = false;
      status.textContent = 'Opening Polar checkout…';
      openCheckout();
      frame = document.createElement('iframe');
      frame.title = 'Pipelock Pro checkout (' + link.textContent.trim() + ')';
      frame.referrerPolicy = 'origin';
      frame.allow = 'payment https://polar.sh';
      frame.hidden = true;
      frame.src = url.href;
      dialog.insertBefore(frame, hosted.parentElement);
      timeout = setTimeout(function () {
        clearCheckout();
        status.textContent = 'Checkout did not load. Open it in a new tab to continue.';
      }, 10000);
      event.preventDefault();
    });
  });
})();
