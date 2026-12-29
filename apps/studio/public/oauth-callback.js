// OAuth callback relay. Runs on the originating deployment origin, at the end of
// a sign-in. It hands the raw provider result (code, state, any error, the redirect's
// issuer `iss` and its other parameters) back to the application so the app can perform the
// authed exchange itself; the platform checks them.
//
// THREE delivery channels:
//
//   1. POPUP (primary): this page runs in the popup with `window.opener` set. It
//      posts the result to the opener with `targetOrigin` set to this page's OWN
//      origin — never "*" — so the browser delivers it only to an opener on that
//      exact origin. As defense in depth we ALSO validate the opener's origin before
//      dispatch: reading a cross-origin `opener.location` throws, so a
//      non-same-origin opener is refused rather than posted to. The opener is asked
//      first whether it still awaits a sign-in, with a cancelable event it cancels
//      where it does.
//
//   2. REDIRECT (popup-blocked fallback): this page runs as a full-page navigation
//      in the same tab, so there is NO opener. The app stashed its in-app return
//      path, with what the flow still owes, in `sessionStorage` before redirecting (it
//      cannot be recovered from the HMAC-signed `state` here). We forward the result to
//      that SAME-ORIGIN path on the URL, and the app completes the exchange on arrival.
//      The stash names the `state` of its own sign-in; another sign-in's result leaves it.
//
//      A popup whose opener was reloaded meanwhile goes this way too: it holds a copy of the
//      stash, made as it opened.
//
//   3. NO PAGE AWAITS (a sign-in started outside the Studio, e.g. from the CLI): no opener
//      that awaits it and no stash of its own. We forward the result to the Connectors
//      screen, which completes it under the person's sign-in like any redirect result.
//
// This page makes NO API call itself: the finalizing request to
// /api/connections/oauth/complete is authed and runs in the application window, which
// holds the session token. The receiver re-checks the message origin/source and
// performs the exchange.
(function () {
  'use strict';

  // Kept in sync with `@tai42/feature-connectors` src/oauth-callback.ts (OAUTH_MESSAGE_TYPE,
  // OAUTH_AWAITED_EVENT, OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS).
  var MESSAGE_TYPE = 'tai:oauth:callback';
  var AWAITED_EVENT = 'tai:oauth:awaited';
  var REDIRECT_STORAGE_KEY = 'tai:oauth:redirect-return';
  // The Connectors screen, which completes a sign-in no page of the Studio awaits.
  var CONNECTORS_PATH = '/connectors';
  var RESUME_PARAMS = {
    state: 'tai_oauth_state',
    code: 'tai_oauth_code',
    error: 'tai_oauth_error',
    iss: 'tai_oauth_iss',
    extras: 'tai_oauth_extras',
  };

  var params = new URLSearchParams(window.location.search);
  // Every other parameter of the redirect, by name; null where it carried none.
  var others = Array.from(params).filter(function (entry) {
    return !['code', 'state', 'error', 'iss'].includes(entry[0]);
  });
  var message = {
    type: MESSAGE_TYPE,
    code: params.get('code'),
    state: params.get('state'),
    error: params.get('error'),
    iss: params.get('iss'),
    extras: others.length > 0 ? Object.fromEntries(others) : null,
  };

  function fail(text) {
    var el = document.getElementById('status');
    if (el) el.textContent = text;
  }

  var opener = window.opener;
  if (opener && !opener.closed) {
    // -- Popup channel --------------------------------------------------------
    var openerOrigin = null;
    try {
      // Throws when the opener is cross-origin — caught below and refused.
      openerOrigin = opener.location.origin;
    } catch {
      openerOrigin = null;
    }
    if (openerOrigin !== window.location.origin) {
      // Opener present but NOT same-origin — refuse to hand it the code.
      fail('Sign-in cannot be completed: this window was opened from an unexpected origin.');
      return;
    }
    // `dispatchEvent` answers false where a listener cancelled the event.
    var unawaited = opener.dispatchEvent(
      new opener.CustomEvent(AWAITED_EVENT, { cancelable: true }),
    );
    if (!unawaited) {
      opener.postMessage(message, window.location.origin);
      window.close();
      return;
    }
  }

  // -- Redirect channel (no opener that awaits this sign-in) -------------------
  // Read the record stashed before the full-page redirect: `{path, state, flow}`, the in-app
  // return path, the `state` of the sign-in it is of and the flow as its starter knew it. The
  // record stays for the app, which reads the flow and clears it on arrival. Its path is
  // trusted only as a SAME-ORIGIN relative path (leading single "/", never a protocol-relative
  // "//" or an absolute URL): an unvalidated target would be an open redirect carrying a live
  // OAuth code.
  // With no stash, or another sign-in's, no page of the Studio awaits this one, and the
  // Connectors screen completes it.
  var returnPath = CONNECTORS_PATH;
  var stashed = null;
  try {
    stashed = window.sessionStorage.getItem(REDIRECT_STORAGE_KEY);
  } catch {
    stashed = null;
  }
  if (stashed !== null) {
    returnPath = null;
    try {
      var record = JSON.parse(stashed);
      if (record !== null && typeof record === 'object' && typeof record.path === 'string') {
        returnPath = record.state === message.state ? record.path : CONNECTORS_PATH;
      }
    } catch {
      returnPath = null;
    }
  }

  // A completable callback carries `state` (the signed, single-use flow token). Without
  // it the app has nothing to exchange, so a stateless callback falls through to the
  // honest instruction below rather than a resume that cannot complete.
  if (
    message.state !== null &&
    returnPath !== null &&
    returnPath.charAt(0) === '/' &&
    returnPath.charAt(1) !== '/'
  ) {
    var target = new URL(returnPath, window.location.origin);
    // Belt and braces: the resolved origin must still be ours.
    if (target.origin === window.location.origin) {
      target.searchParams.set(RESUME_PARAMS.state, message.state);
      if (message.code !== null) target.searchParams.set(RESUME_PARAMS.code, message.code);
      if (message.error !== null) target.searchParams.set(RESUME_PARAMS.error, message.error);
      if (message.iss !== null) target.searchParams.set(RESUME_PARAMS.iss, message.iss);
      if (message.extras !== null) {
        target.searchParams.set(RESUME_PARAMS.extras, JSON.stringify(message.extras));
      }
      window.location.replace(target.pathname + target.search + target.hash);
      return;
    }
  }

  // No state to complete, or a stash that is no record of ours. The exchange never ran,
  // so this is NOT a completed sign-in — the stash is cleared, and the page says so
  // honestly rather than claiming success.
  try {
    window.sessionStorage.removeItem(REDIRECT_STORAGE_KEY);
  } catch {
    // Storage unavailable — nothing stashed to clear.
  }
  fail('Sign-in could not be completed here. Return to the app and start the connection again.');
})();
