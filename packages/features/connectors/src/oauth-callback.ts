/**
 * The OAuth callback channel: the fixed postMessage/redirect contract with the
 * deployment's static callback page, the trust check over an untrusted message, the
 * shared completion side effects, and the popup open/watch primitives. A message is
 * acted on ONLY when its origin, source, and type all match.
 */
import type { OAuthCompleteResult } from '@tai42/api-client';
import type { QueryClient } from '@tanstack/react-query';

import { connectionMadeOf, type FlowAnswer } from './connect-outcome';
import { isPendingAct, type PendingAct } from './finish-flow';
import { refreshConnection } from './refresh-connection';

/** The FIXED postMessage discriminator the callback page sends. */
export const OAUTH_MESSAGE_TYPE = 'tai:oauth:callback';

/**
 * The cancelable event the callback page dispatches on its opener before it posts: a window
 * awaiting a popup's callback cancels it. One that awaits none, a reloaded page among them,
 * leaves it, and the callback page forwards the result to the Connectors screen instead.
 */
export const OAUTH_AWAITED_EVENT = 'tai:oauth:awaited';

/**
 * The `sessionStorage` key the popup-blocked fallback stashes its {@link RedirectStash}
 * under. The callback page cannot decode the HMAC-signed `state`, and so cannot recover
 * the server-side `return_url`: it forwards the result of the sign-in the stash is of to the
 * stash's `path`, read under this exact key.
 */
export const OAUTH_REDIRECT_STORAGE_KEY = 'tai:oauth:redirect-return';

/**
 * What a flow's starter knows of it beyond the authorize URL, and a redirect must keep:
 * the connector it connects, the session ask its call named, and the act it owes once the
 * connection is made.
 */
export interface StartedFlow {
  readonly connector: string;
  readonly ask: string | null;
  readonly pendingAct: PendingAct | null;
}

/**
 * What a redirected flow keeps across the full-page redirect: the in-app path it returns to,
 * the `state` its authorize URL carries, which its callback returns and no other sign-in's
 * does, and the flow as its starter knew it.
 */
export interface RedirectStash {
  readonly path: string;
  readonly state: string | null;
  readonly flow: StartedFlow;
}

/** The stash of `flow` redirecting from the current page to `authorizeUrl`. */
export function redirectStash(authorizeUrl: string, flow: StartedFlow): string {
  const state = new URL(authorizeUrl).searchParams.get('state');
  const stash: RedirectStash = { path: currentReturnPath(), state, flow };
  return JSON.stringify(stash);
}

/** Thrown where the stash holds a value this Studio did not write as a {@link RedirectStash}. */
export const UNREADABLE_STASH = "The sign-in's stashed page state could not be read.";

/** Whether `value` is a {@link StartedFlow}, read back from storage. */
function isStartedFlow(value: unknown): value is StartedFlow {
  if (typeof value !== 'object' || value === null) return false;
  const { connector, ask, pendingAct } = value as Record<string, unknown>;
  return (
    typeof connector === 'string' &&
    isStringOrNull(ask) &&
    (pendingAct === null || isPendingAct(pendingAct))
  );
}

/**
 * The flow of the sign-in returned with `state`, as the stash kept it: `null` where nothing is
 * stashed or the stash is another sign-in's, left unfinished (a sign-in no page of the Studio
 * awaits). A stashed value that is no record throws.
 */
export function stashedFlow(raw: string | null, state: string): StartedFlow | null {
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(UNREADABLE_STASH);
  }
  if (typeof parsed !== 'object' || parsed === null) throw new Error(UNREADABLE_STASH);
  const { state: stashed, flow } = parsed as Record<string, unknown>;
  if (!isStringOrNull(stashed) || !isStartedFlow(flow)) throw new Error(UNREADABLE_STASH);
  return stashed === state ? flow : null;
}

/**
 * The query-parameter names the callback page appends to the return path when it
 * forwards a redirect-flow result. The callback page writes these exact names — keep
 * the two in sync.
 */
export const OAUTH_RESUME_PARAMS = {
  state: 'tai_oauth_state',
  code: 'tai_oauth_code',
  error: 'tai_oauth_error',
  iss: 'tai_oauth_iss',
  /** The redirect's other parameters, as one JSON object. */
  extras: 'tai_oauth_extras',
} as const;

const POPUP_NAME = 'tai-oauth';
const POPUP_FEATURES = 'popup,width=520,height=640';
const POLL_INTERVAL_MS = 400;

/**
 * The trusted payload shape carried by an `OAUTH_MESSAGE_TYPE` message. `iss` is the
 * redirect's issuer parameter and `extras` every other parameter it carried: handed to the
 * completion call as received, never shown or interpreted here — the platform checks them.
 */
export interface OAuthCallbackMessage {
  readonly type: typeof OAUTH_MESSAGE_TYPE;
  readonly code: string | null;
  readonly state: string | null;
  readonly error: string | null;
  readonly iss: string | null;
  readonly extras: Readonly<Record<string, string>> | null;
}

/** The notice of a flow that ended without a connection. */
export type OAuthNotice =
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'cancelled' }
  | {
      readonly kind: 'error';
      readonly message: string;
      /** The rejected value of the completion, when a request failed. */
      readonly cause?: unknown;
    };

/** Is `v` a string or explicitly null (the callback fields' allowed shape)? */
function isStringOrNull(v: unknown): v is string | null {
  return v === null || typeof v === 'string';
}

/** Whether `value` is the redirect's other parameters: an object of strings, or `null` for none. */
export function isExtras(value: unknown): value is Readonly<Record<string, string>> | null {
  if (value === null) return true;
  return (
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every((entry) => typeof entry === 'string')
  );
}

/**
 * Read a trusted callback payload from an untrusted `event.data`, or `null` when
 * the shape does not match. The `type` discriminator plus the four string|null fields
 * and the `extras` are all validated — a malformed message is treated as untrusted and ignored.
 */
export function readCallback(data: unknown): OAuthCallbackMessage | null {
  if (typeof data !== 'object' || data === null) return null;
  const record = data as Record<string, unknown>;
  if (record.type !== OAUTH_MESSAGE_TYPE) return null;
  const { code, state, error, iss, extras } = record;
  if (
    !isStringOrNull(code) ||
    !isStringOrNull(state) ||
    !isStringOrNull(error) ||
    !isStringOrNull(iss) ||
    !isExtras(extras)
  ) {
    return null;
  }
  return { type: OAUTH_MESSAGE_TYPE, code, state, error, iss, extras };
}

/**
 * Apply a settled `completeOAuth` result: a success refreshes its connection and hands
 * the connection made to `onSuccess`, whose caller says what the person reads, so no
 * notice is returned for it; every other result is the notice to surface. Shared by
 * the popup and the redirect-resume paths so both settle a completion identically.
 */
export function applyCompletion(
  result: OAuthCompleteResult,
  queryClient: QueryClient,
  onSuccess: (made: FlowAnswer) => void,
): OAuthNotice | null {
  switch (result.kind) {
    case 'success':
      refreshConnection(queryClient, result.connection_id);
      onSuccess(connectionMadeOf(result));
      return null;
    case 'failed':
      return { kind: 'failed', message: result.reason };
    case 'cancelled':
      return { kind: 'cancelled' };
    case 'not_configured':
      return { kind: 'error', message: 'Connections are not configured on this deployment.' };
  }
}

/** The in-app path the popup-blocked fallback returns to (route + current query). */
export function currentReturnPath(): string {
  return window.location.pathname + window.location.search;
}

/** Open the OAuth popup for `authorizeUrl`, or `null` when the browser blocks it. */
export function openOAuthWindow(authorizeUrl: string): Window | null {
  return window.open(authorizeUrl, POPUP_NAME, POPUP_FEATURES);
}

export interface OAuthPopupWatch {
  /** A TRUSTED callback message (origin + source + type all matched). */
  readonly onMessage: (message: OAuthCallbackMessage) => void;
  /** The popup closed before any trusted message arrived (the user cancelled). */
  readonly onClosed: () => void;
}

/**
 * Watch an opened popup for the callback: dispatch a TRUSTED message to `onMessage`
 * (a message is trusted only when its origin is our own, its source is this popup, and
 * its type is the fixed discriminator — any failure is ignored), or `onClosed` when the
 * popup closes with no message. Fires at most once, and until then answers the callback
 * page's {@link OAUTH_AWAITED_EVENT}. Returns the teardown that removes the listeners and
 * clears the poll.
 */
export function watchOAuthPopup(
  popup: Window,
  { onMessage, onClosed }: OAuthPopupWatch,
): () => void {
  // Guards single-result handling per flow (message AND close race the same flow).
  let handled = false;

  const handleMessage = (event: MessageEvent): void => {
    if (handled) return;
    if (event.origin !== window.location.origin) return;
    if (event.source !== popup) return;
    const message = readCallback(event.data);
    if (message === null) return;
    handled = true;
    onMessage(message);
  };

  const answerAwaited = (event: Event): void => {
    if (!handled) event.preventDefault();
  };

  const interval = window.setInterval(() => {
    if (handled) return;
    if (!popup.closed) return;
    handled = true;
    onClosed();
  }, POLL_INTERVAL_MS);

  window.addEventListener('message', handleMessage);
  window.addEventListener(OAUTH_AWAITED_EVENT, answerAwaited);
  return () => {
    window.removeEventListener('message', handleMessage);
    window.removeEventListener(OAUTH_AWAITED_EVENT, answerAwaited);
    window.clearInterval(interval);
  };
}
