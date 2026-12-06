// OAuth callback relay. Runs on the originating deployment origin, at the end of
// a sign-in. It hands the raw provider result (code, state, any error, and the
// redirect's issuer `iss`) back to the application so the app can perform the authed
// exchange itself; the platform checks the issuer.
//
// THREE delivery channels:
//
//   1. POPUP (primary): this page runs in the popup with `window.opener` set. It
//      posts the result to the opener with `targetOrigin` set to this page's OWN
//      origin — never "*" — so the browser delivers it only to an opener on that
//      exact origin. As defense in depth we ALSO validate the opener's origin before
//      dispatch: reading a cross-origin `opener.location` throws, so a
//      non-same-origin opener is refused rather than posted to.
//
//   2. REDIRECT (popup-blocked fallback): this page runs as a full-page navigation
//      in the same tab, so there is NO opener. The app stashed its in-app return
//      path, with what the flow still owes, in `sessionStorage` before redirecting (it
//      cannot be recovered from the HMAC-signed `state` here). We forward the result to
//      that SAME-ORIGIN path on the URL, and the app completes the exchange on arrival.
//
//   3. NO PAGE AWAITS (a sign-in started outside the Studio, e.g. from the CLI):
//      no opener and no stash. We forward the result to the Connections screen,
//      which completes it under the person's sign-in like any redirect result.
//
// This page makes NO API call itself: the finalizing request to
// /api/connections/oauth/complete is authed and runs in the application window, which
// holds the session token. The receiver re-checks the message origin/source and
// performs the exchange.
(function () {
  'use strict';

  // Kept in sync with `@tai42/feature-connections` src/oauth-callback.ts (OAUTH_MESSAGE_TYPE,
  // OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS).
  var MESSAGE_TYPE = 'tai:oauth:callback';
  var REDIRECT_STORAGE_KEY = 'tai:oauth:redirect-return';
  // The Connections screen, which completes a sign-in no page of the Studio awaits.
  var CONNECTIONS_PATH = '/connections';
  var RESUME_PARAMS = {
    state: 'tai_oauth_state',
    code: 'tai_oauth_code',
    error: 'tai_oauth_error',
    iss: 'tai_oauth_iss',
  };

  var params = new URLSearchParams(window.location.search);
  var message = {
    type: MESSAGE_TYPE,
    code: params.get('code'),
    state: params.get('state'),
    error: params.get('error'),
    iss: params.get('iss'),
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
    if (openerOrigin === window.location.origin) {
      opener.postMessage(message, window.location.origin);
      window.close();
      return;
    }
    // Opener present but NOT same-origin — refuse to hand it the code.
    fail('Sign-in cannot be completed: this window was opened from an unexpected origin.');
    return;
  }

  // -- Redirect channel (no opener) -------------------------------------------
  // Read the record stashed before the full-page redirect: `{path, pendingAct}`, the
  // in-app return path and what the flow still owes. The record stays for the app, which
  // reads the owed act and clears it on arrival. Its path is trusted only as a SAME-ORIGIN
  // relative path (leading single "/", never a protocol-relative "//" or an absolute
  // URL): an unvalidated target would be an open redirect carrying a live OAuth code.
  // With no stash, no page of the Studio awaits this sign-in, and the Connections screen
  // completes it.
  var returnPath = CONNECTIONS_PATH;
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
        returnPath = record.path;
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
