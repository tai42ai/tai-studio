/**
 * The resumable stream loop: open a stream with the resume cursor, hand each frame
 * to the host, and reconnect — with a capped-exponential, full-jitter backoff —
 * until it is stopped or the server's answer is terminal. It knows nothing of what
 * a frame carries but its `id`, and holds no React.
 */
import { errorStatus, isUnauthorizedError } from '../errors';
import { isFeatureDisabled } from '../feature-disabled';

// Reconnect backoff: capped exponential with full jitter. The delay for attempt
// n is a random value in [0, min(CAP, BASE * 2**n)); the attempt counter resets
// only when a connection PROVES HEALTHY — it stayed open at least
// `HEALTHY_CONNECTION_MS`, counted from when it opened — not merely when it opens, so a
// server that accepts the request then drops the body still backs off instead of
// tight-looping, and so does one that is slow to refuse.
const RECONNECT_BASE_MS = 1500;
const RECONNECT_CAP_MS = 30000;
const HEALTHY_CONNECTION_MS = RECONNECT_BASE_MS;

// The statuses that refuse the cursor itself: malformed, unknown to the log, expired.
const CURSOR_REFUSED_STATUSES: readonly (number | undefined)[] = [400, 409, 410];

/** The one thing the loop reads of a frame: the cursor it carries, if any. */
export interface ResumableFrame {
  readonly id?: string | undefined;
}

/**
 * What the host supplies. A raise from `onConnect` or `onFrame` is a failure of that
 * connection, as a failed `open` is: it reaches `onDisconnect` and the loop backs off.
 * A raise from any other callback ends the loop and surfaces as an unhandled rejection.
 */
export interface ResumableStreamDeps<Frame extends ResumableFrame> {
  /** Open one connection, resuming after `lastEventId`, or with no cursor when undefined. */
  readonly open: (
    signal: AbortSignal,
    lastEventId: string | undefined,
  ) => Promise<AsyncIterable<Frame>>;
  /**
   * Called on each (re)connect and awaited before any frame is read. `signal` is aborted
   * once the stream is stopped, which an async host checks after its own awaits.
   */
  readonly onConnect: (signal: AbortSignal) => void | Promise<void>;
  readonly onFrame: (frame: Frame) => void;
  /**
   * The connection is gone: the error that failed it, or null where the stream ended by
   * itself. The host may stop the stream here; otherwise it reconnects unless the failure
   * is terminal.
   */
  readonly onDisconnect: (error: Error | null) => void;
  /**
   * The server refused the cursor: it is dropped and the next connect, made at once,
   * carries none. Called in place of `onDisconnect`.
   */
  readonly onReplay: () => void;
  /** The credential is dead (a 401): called after `onDisconnect`; the loop has stopped. */
  readonly onUnauthorized: () => void;
  /** The feature is not configured: called after `onDisconnect`; the loop has stopped. */
  readonly onDisabled: () => void;
}

/** Wait out the backoff for `attempt`, resolving early if the signal aborts. */
function waitBackoff(signal: AbortSignal, attempt: number): Promise<void> {
  const ceiling = Math.min(RECONNECT_CAP_MS, RECONNECT_BASE_MS * 2 ** attempt);
  const delay = Math.random() * ceiling;
  return new Promise<void>((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      // Normal wake: drop the abort listener so it does not accumulate across
      // reconnects ({ once: true } only self-removes on firing).
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, delay);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** What a failed connection means for the loop. */
type Verdict = 'unauthorized' | 'disabled' | 'cursor-refused' | 'retry';

/** Classify a failure; `refusedCursor` is the cursor a refused connect carried, if any. */
function classify(error: Error, refusedCursor: string | undefined): Verdict {
  if (isUnauthorizedError(error)) return 'unauthorized';
  if (isFeatureDisabled(error)) return 'disabled';
  // With no cursor sent there is none to drop: reconnecting at once would spin on the refusal.
  if (refusedCursor !== undefined && CURSOR_REFUSED_STATUSES.includes(errorStatus(error)))
    return 'cursor-refused';
  return 'retry';
}

/** The loop: connect, consume, back off, repeat until stopped or terminal. */
async function runStream<Frame extends ResumableFrame>(
  deps: ResumableStreamDeps<Frame>,
  signal: AbortSignal,
): Promise<void> {
  const stopped = () => signal.aborted;
  let cursor: string | undefined;
  let attempt = 0;
  while (!stopped()) {
    // No age until the connection opens: a connect that fails was never open.
    let openedAt = Infinity;
    let refusedCursor = cursor;
    let failure: Error | null = null;
    try {
      const frames = await deps.open(signal, cursor);
      openedAt = Date.now();
      refusedCursor = undefined;
      if (stopped()) return;
      await deps.onConnect(signal);
      for await (const frame of frames) {
        if (stopped()) return;
        deps.onFrame(frame);
        if (frame.id !== undefined) cursor = frame.id;
      }
    } catch (err) {
      failure = err instanceof Error ? err : new Error(String(err));
    }
    if (stopped()) return;

    const verdict = failure === null ? 'retry' : classify(failure, refusedCursor);
    if (verdict === 'cursor-refused') {
      cursor = undefined;
      deps.onReplay();
      continue;
    }
    deps.onDisconnect(failure);
    if (stopped()) return;
    if (verdict === 'unauthorized') {
      deps.onUnauthorized();
      return;
    }
    if (verdict === 'disabled') {
      deps.onDisabled();
      return;
    }

    // A connection open at least HEALTHY_CONNECTION_MS proved healthy — clear the
    // backoff so the next drop reconnects promptly; an accept-then-drop flap does not.
    if (Date.now() - openedAt >= HEALTHY_CONNECTION_MS) attempt = 0;
    await waitBackoff(signal, attempt);
    attempt += 1;
  }
}

/**
 * Start the stream and return the function that stops it. The abort signal is the single
 * cancellation source: stopping aborts it, and no callback is called after that.
 */
export function startResumableStream<Frame extends ResumableFrame>(
  deps: ResumableStreamDeps<Frame>,
): () => void {
  const controller = new AbortController();
  void runStream(deps, controller.signal);
  return () => {
    controller.abort();
  };
}
