/**
 * The OAuth flow hooks — the load-bearing security surface of the connections feature.
 *
 * A `startConnect` / `reconnectConnection` / consent-requiring `setSubServices` call may
 * return an `authorize_url`. The PRIMARY path opens it in a popup, then waits for the
 * deployment's static callback page to `postMessage` the provider's `code` + `state`
 * (and the redirect's `iss`) back to us; that message is UNTRUSTED until origin + source
 * + type all match (the
 * trust check lives in {@link watchOAuthPopup}). The FALLBACK path handles a blocked
 * popup by redirecting the whole tab to `authorize_url`; the callback page forwards the
 * result on the URL to the stashed return path, and {@link useOAuthRedirectResume}
 * finishes the same authed exchange on arrival. Once a trusted message (or a resume)
 * lands, the flow finishes exactly once and every listener/timer is torn down.
 *
 * A popup flow is the window's, as its popup is one named window: one lives at a time,
 * whatever became of the component that started it. It ends on its completion, on its
 * popup closing, or when the next flow opens the popup, which ends it as cancelled. Its
 * starter shows its pending state and notice while mounted; its outcome reaches the
 * starter's `onSuccess` or `onFailure` either way.
 */
import type { ApiClient } from '@tai42/api-client';
import {
  isSafeHttpUrl,
  type RouteUnauthorized,
  useApi,
  useRouteUnauthorized,
} from '@tai42/studio-sdk';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { FlowAnswer } from './connect-outcome';
import type { PendingAct } from './finish-flow';
import type { OAuthCallbackMessage, OAuthNotice } from './oauth-callback';
import {
  applyCompletion,
  OAUTH_REDIRECT_STORAGE_KEY,
  OAUTH_RESUME_PARAMS,
  openOAuthWindow,
  redirectStash,
  stashedPendingAct,
  watchOAuthPopup,
} from './oauth-callback';

export type { OAuthNotice } from './oauth-callback';
export {
  OAUTH_MESSAGE_TYPE,
  OAUTH_REDIRECT_STORAGE_KEY,
  OAUTH_RESUME_PARAMS,
} from './oauth-callback';

export interface UseOAuthPopupOptions {
  /**
   * Runs after a `success` outcome, after the connection is refreshed, with the
   * flow's answer; the caller shows what the person reads.
   */
  readonly onSuccess: (answer: FlowAnswer) => void;
  /**
   * Runs with every notice of a flow that ends without a connection — failed, cancelled
   * (its popup closed, or the next flow opened it) or refused — whatever became of the
   * starter.
   */
  readonly onFailure: (notice: OAuthNotice) => void;
  /**
   * The outcome of a flow that settled before the hook mounted (a blocked popup's
   * redirect, back on its return), the first `notice`.
   */
  readonly settled?: OAuthNotice | null;
}

/**
 * The notice of a flow owing an act after its connection where the popup is blocked and
 * the browser keeps no page state: the redirect would lose the act, so it is not made.
 */
export const POPUP_BLOCKED_NO_STATE =
  'The sign-in could not start: the browser blocked its popup, and it keeps no page state here, so your choice of who uses this connection would be lost on the way back. Allow popups for this site, then try again.';

export interface UseOAuthPopupResult {
  /**
   * Open the popup for `authorizeUrl` and begin watching for the callback. `pendingAct`
   * is what the flow still owes once the connection is made; a blocked popup's redirect
   * carries it in its stash.
   */
  readonly start: (authorizeUrl: string, pendingAct?: PendingAct | null) => void;
  /** The settled outcome of the last flow, or `null` while none has settled. */
  readonly notice: OAuthNotice | null;
  /** End the current notice: dismissed, or the caller's next act begun. */
  readonly clearNotice: () => void;
  /** True from `start` until the flow settles (popup open / awaiting completion). */
  readonly pending: boolean;
}

/** The notice for a completion request that failed, keeping the rejection for its report. */
function completionFailure(err: unknown): OAuthNotice {
  return {
    kind: 'error',
    message: err instanceof Error ? err.message : 'Failed to complete sign-in.',
    cause: err,
  };
}

/** The notice of a flow whose popup closed, or whose popup the next flow opened. */
const CANCELLED: OAuthNotice = { kind: 'cancelled', message: 'Sign-in cancelled.' };

/** The name an OAuth completion's report carries. */
export const OAUTH_WRITE = 'OAuth consent';

/** The window's live popup flow; the next flow to open the popup abandons it. */
let liveFlow: { readonly abandon: () => void } | null = null;

/**
 * Complete a trusted callback: `null` where it made a connection, handed to `onSuccess`;
 * otherwise the notice of how it ended.
 */
function completeCallback(
  api: ApiClient,
  routeUnauthorized: RouteUnauthorized,
  queryClient: QueryClient,
  onSuccess: (answer: FlowAnswer) => void,
  { code, state, error, iss }: OAuthCallbackMessage,
): Promise<OAuthNotice | null> {
  if (state === null) {
    // A trusted callback with no state cannot be completed — surface loudly.
    return Promise.resolve({
      kind: 'error',
      message: 'OAuth callback was missing its state token.',
    });
  }
  return routeUnauthorized(() =>
    api.completeOAuth(state, code ?? '', error ?? undefined, iss ?? undefined),
  )
    .then((result) => applyCompletion(result, queryClient, onSuccess))
    .catch(completionFailure);
}

/**
 * Make the flow over the opened `popup` the window's live flow: watch it for its
 * callback, `complete` it and close the popup, then `settle` with its outcome. Its popup
 * closing settles it as cancelled, and so does the next flow opening the popup, unless
 * its completion is already running, which settles it with its own result while the
 * popup goes to the next flow.
 */
function runPopupFlow(
  popup: Window,
  complete: (message: OAuthCallbackMessage) => Promise<OAuthNotice | null>,
  settle: (outcome: OAuthNotice | null) => void,
): void {
  let ownsPopup = true;
  let completing = false;
  const end = (outcome: OAuthNotice | null): void => {
    stopWatch();
    if (liveFlow === flow) liveFlow = null;
    settle(outcome);
  };
  const stopWatch = watchOAuthPopup(popup, {
    onMessage: (message) => {
      completing = true;
      void complete(message).then((outcome) => {
        if (ownsPopup) popup.close();
        end(outcome);
      });
    },
    // Popup closed before any trusted message arrived => the user cancelled.
    onClosed: () => {
      end(CANCELLED);
    },
  });
  const flow = {
    abandon: (): void => {
      ownsPopup = false;
      if (!completing) {
        end(CANCELLED);
        return;
      }
      stopWatch();
      liveFlow = null;
    },
  };
  liveFlow = flow;
}

export function useOAuthPopup(options: UseOAuthPopupOptions): UseOAuthPopupResult {
  const { onSuccess, onFailure, settled = null } = options;
  const api = useApi();
  const routeUnauthorized = useRouteUnauthorized();
  const queryClient = useQueryClient();

  const [notice, setNotice] = useState<OAuthNotice | null>(settled);
  const [pending, setPending] = useState(false);

  const start = useCallback(
    (authorizeUrl: string, pendingAct: PendingAct | null = null) => {
      setNotice(null);

      const fail = (failure: OAuthNotice): void => {
        setNotice(failure);
        onFailure(failure);
      };

      // The authorize URL is provider-supplied and untrusted: a `javascript:` or
      // `data:` value handed to window.open (or a full-page redirect) would execute
      // in this app's origin, so only an http(s) URL is ever navigated to — anything
      // else is refused loudly.
      if (!isSafeHttpUrl(authorizeUrl)) {
        fail({
          kind: 'error',
          message:
            'The provider returned an invalid authorization URL (must be an http or https link).',
        });
        return;
      }

      const popup = openOAuthWindow(authorizeUrl);
      if (popup === null) {
        // Popup blocked — fall back to a full-page redirect. Stash where to resume, and
        // what the flow still owes, so the callback page can forward the provider's
        // result back into the app; the same signed-state single-use guarantees hold,
        // only the channel differs.
        try {
          window.sessionStorage.setItem(OAUTH_REDIRECT_STORAGE_KEY, redirectStash(pendingAct));
        } catch {
          // Storage is disabled (private mode / policy). A flow that owes an act would
          // lose it on the way back, so it does not redirect. One that owes none still
          // redirects: the callback page forwards the result to the Connections screen,
          // which completes it. No secret is lost — the code never left the provider yet.
          if (pendingAct !== null) {
            fail({ kind: 'error', message: POPUP_BLOCKED_NO_STATE });
            return;
          }
        }
        window.location.assign(authorizeUrl);
        return;
      }

      liveFlow?.abandon();
      setPending(true);
      runPopupFlow(
        popup,
        (message) => completeCallback(api, routeUnauthorized, queryClient, onSuccess, message),
        (outcome) => {
          setPending(false);
          if (outcome === null) setNotice(null);
          else fail(outcome);
        },
      );
    },
    [api, routeUnauthorized, queryClient, onSuccess, onFailure],
  );

  const clearNotice = useCallback(() => {
    setNotice(null);
  }, []);

  return { start, notice, clearNotice, pending };
}

/**
 * Take the redirect stash: its value, cleared so it serves one return. `null` where
 * nothing is stashed — a sign-in no page of the Studio awaits — or where the browser
 * keeps no page state, in which case no flow owing an act redirected (it refuses to).
 */
function readStash(): string | null {
  try {
    const raw = window.sessionStorage.getItem(OAUTH_REDIRECT_STORAGE_KEY);
    window.sessionStorage.removeItem(OAUTH_REDIRECT_STORAGE_KEY);
    return raw;
  } catch {
    return null;
  }
}

/** The callback page's forwarded result, read from the return path's query string. */
interface ResumeParams {
  readonly state: string | null;
  readonly code: string | null;
  readonly error: string | null;
  readonly iss: string | null;
}

export interface UseOAuthRedirectResumeResult {
  /**
   * Whether a forwarded result is being resumed: from the page's load until its completion
   * ends, with or without a connection. What a connected flow still owes is its
   * `onSuccess` caller's.
   */
  readonly resuming: boolean;
}

export interface UseOAuthRedirectResumeOptions {
  /**
   * Runs after a `success` outcome, after the connection is refreshed, with the flow's
   * answer and the act its redirect stash says it still owes (`null` for none).
   */
  readonly onSuccess: (answer: FlowAnswer, pendingAct: PendingAct | null) => void;
  /**
   * Runs where the completion ends without a connection — the sign-in failed or was
   * cancelled, its completion could not be made, or its stash could not be read — with
   * the notice that says which. As with `onSuccess`, the first render's callback is the
   * one called, so it reads only values that hold across renders.
   */
  readonly onFailure: (notice: OAuthNotice) => void;
}

/**
 * Complete a redirect flow when the page loads with the callback page's forwarded
 * `code` + `state` on the URL: a popup-blocked flow returning to its stashed path, or a
 * sign-in no page of the Studio awaits, forwarded to the Connections screen. The authed exchange runs
 * here (this window holds the session token), the connection is refreshed,
 * and the forwarded parameters are stripped from the URL so a reload never re-fires a
 * single-use state. Runs at most once per mount; a page without the parameters is a
 * no-op, so every Connections mount can call it unconditionally.
 */
export function useOAuthRedirectResume(
  options: UseOAuthRedirectResumeOptions,
): UseOAuthRedirectResumeResult {
  const { onSuccess, onFailure } = options;
  const api = useApi();
  const routeUnauthorized = useRouteUnauthorized();
  const queryClient = useQueryClient();

  // Captured once on first render: a later router-driven URL normalisation must not
  // race the read away before the effect runs.
  const paramsRef = useRef<ResumeParams | null>(null);
  if (paramsRef.current === null) {
    const search = new URLSearchParams(window.location.search);
    paramsRef.current = {
      state: search.get(OAUTH_RESUME_PARAMS.state),
      code: search.get(OAUTH_RESUME_PARAMS.code),
      error: search.get(OAUTH_RESUME_PARAMS.error),
      iss: search.get(OAUTH_RESUME_PARAMS.iss),
    };
  }
  const [resuming, setResuming] = useState(() => paramsRef.current?.state != null);
  const startedRef = useRef(false);

  useEffect(() => {
    const end = (failure: OAuthNotice | null): void => {
      if (failure !== null) onFailure(failure);
      setResuming(false);
    };
    if (startedRef.current) return;
    const params = paramsRef.current;
    if (params?.state == null) return;
    startedRef.current = true;

    // Strip the forwarded parameters immediately: a single-use state must never
    // survive a reload, and the stashed return marker has served its purpose.
    const url = new URL(window.location.href);
    url.searchParams.delete(OAUTH_RESUME_PARAMS.state);
    url.searchParams.delete(OAUTH_RESUME_PARAMS.code);
    url.searchParams.delete(OAUTH_RESUME_PARAMS.error);
    url.searchParams.delete(OAUTH_RESUME_PARAMS.iss);
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    let pendingAct: PendingAct | null;
    try {
      pendingAct = stashedPendingAct(readStash());
    } catch (err: unknown) {
      end(completionFailure(err));
      return;
    }

    const { state, code, error, iss } = params;
    routeUnauthorized(() =>
      api.completeOAuth(state, code ?? '', error ?? undefined, iss ?? undefined),
    )
      .then((result) => {
        end(
          applyCompletion(result, queryClient, (answer) => {
            onSuccess(answer, pendingAct);
          }),
        );
      })
      .catch((err: unknown) => {
        end(completionFailure(err));
      });
  }, [api, routeUnauthorized, queryClient, onSuccess, onFailure]);

  return { resuming };
}
