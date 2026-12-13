// First script on the account page. It is parser-blocking and sits before every
// other script. Turnstile's published api.js handles requestExtraParams by
// posting window.location.href to its iframe. The sign-in token is in the
// fragment, so the fragment has to be gone before that script is parsed.
//
// The token is held on a non-enumerable window property until account.js reads
// it. If holding the token throws, the fragment stays for account.js.
(function () {
  'use strict';

  var HOLDER = 'plAccountLink';

  function hold(token) {
    Object.defineProperty(window, HOLDER, {
      configurable: true,
      enumerable: false,
      writable: true,
      value: token,
    });
  }

  function take() {
    var hash = window.location.hash;
    if (hash.indexOf('#signin=') !== 0) return;
    var token = hash.slice('#signin='.length);
    if (!token) return;
    try {
      hold(token);
    } catch (e) {
      return;
    }
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  take();
  window.addEventListener('hashchange', take);
})();
