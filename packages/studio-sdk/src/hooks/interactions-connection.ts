/**
 * The interactions driver behind `useInteractionsStream`: it runs the api-client's
 * `streamInteractions` under the resumable stream loop, resyncs the paged base on each
 * (re)connect and on a question that base cannot place, folds each event through the pure
 * overlay reducer and republishes the merged list. React state flows in as the dispatchers
 * the hook passes; this file holds no React.
 */
import type { ApiClient, Interaction, InteractionEvent } from '@tai42/api-client';
import type { Dispatch, RefObject, SetStateAction } from 'react';

import {
  emptyOverlay,
  everyPageLoaded,
  type LiveOverlay,
  overlayApplyAdd,
  overlayApplyAnswered,
  overlayApplyRemoved,
  overlayDoubtPending,
  type PublishedInteractions,
  publishedOf,
  sweepAnswered,
} from './interactions-stream';
import { startResumableStream } from './resumable-stream';

/** How long the events of one burst are gathered before the list is read again for them. */
const BURST_MS = 500;

/** The live connection status the hook renders from. */
export interface ConnectionState {
  readonly connected: boolean;
  readonly error: Error | null;
  /**
   * The interactions store is not configured on this deployment: the stream
   * answered with a terminal 501 `interactions-not-configured`. Reconnection is
   * abandoned (retrying would replay the same refusal forever) and the consumer
   * renders the muted OFF state instead of a red error or a floating badge.
   */
  readonly disabled: boolean;
}

/** Everything the driver reads or writes, supplied by the hook's render. */
export interface InteractionsStreamDeps {
  readonly api: ApiClient;
  readonly overlayRef: RefObject<LiveOverlay>;
  readonly seedRef: RefObject<readonly Interaction[]>;
  readonly totalRef: RefObject<number>;
  readonly onResyncRef: RefObject<() => void | Promise<void>>;
  readonly setConnectionState: Dispatch<SetStateAction<ConnectionState>>;
  readonly setPublished: Dispatch<SetStateAction<PublishedInteractions>>;
}

/** The driver's context: the deps plus the overlay this run folds into. */
interface StreamContext extends InteractionsStreamDeps {
  readonly overlay: LiveOverlay;
  /** The server refused to replay a gap: its events are lost once the next connect is made. */
  eventsLost: boolean;
}

function publish(ctx: StreamContext): void {
  ctx.setPublished(publishedOf(ctx.seedRef.current, ctx.overlay));
}

function surfaceMalformed(ctx: StreamContext, event: string): void {
  ctx.setConnectionState((prev) => ({
    ...prev,
    error: new Error(`malformed interaction frame: ${event}`),
  }));
}

/**
 * A successful data frame sweeps aged answered cards, republishes the merged list,
 * and clears any transient frame-parse error — one bad frame on a healthy stream
 * must not stick.
 */
function commit(ctx: StreamContext): void {
  sweepAnswered(ctx.overlay);
  ctx.setConnectionState((prev) => (prev.error === null ? prev : { ...prev, error: null }));
  publish(ctx);
}

/** Fold one event into the overlay. */
function applyEvent(ctx: StreamContext, { event, data }: InteractionEvent): void {
  switch (event) {
    case 'interaction.add':
      overlayApplyAdd(ctx.overlay, data);
      break;
    case 'interaction.answered':
      overlayApplyAnswered(ctx.overlay, data.interaction_id, ctx.seedRef.current);
      break;
    case 'interaction.removed':
      overlayApplyRemoved(ctx.overlay, data.interaction_id);
      break;
  }
  commit(ctx);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** On each connect, refetch the paged base: the tail carries no backlog. */
async function resync(ctx: StreamContext): Promise<void> {
  ctx.setConnectionState((prev) => ({ ...prev, connected: true, error: null, disabled: false }));
  if (ctx.eventsLost) {
    ctx.eventsLost = false;
    overlayDoubtPending(ctx.overlay, Date.now());
  }
  await ctx.onResyncRef.current();
}

/**
 * While pages are left to load, only the list read again says what an event for a question
 * no loaded page holds does to the pending total. This reads it once for a burst of such
 * events. One that comes while a read is in flight may be missing from its answer, so it
 * gets a read of its own after it. Whether pages are left is asked as the burst ends: the
 * host may not have rendered the connect's list when an event comes.
 */
function burstReader(ctx: StreamContext) {
  let requested = false;
  let running = false;
  let stopped = false;
  const run = async (): Promise<void> => {
    running = true;
    while (requested) {
      await wait(BURST_MS);
      if (stopped) return;
      requested = false;
      if (everyPageLoaded(ctx.seedRef.current, ctx.totalRef.current)) break;
      try {
        await ctx.onResyncRef.current();
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        ctx.setConnectionState((prev) => ({ ...prev, error }));
      }
    }
    running = false;
  };
  return {
    eventCame: ({ data }: InteractionEvent): void => {
      if (ctx.seedRef.current.some((item) => item.interaction_id === data.interaction_id)) return;
      requested = true;
      if (!running) void run();
    },
    stop: (): void => {
      stopped = true;
    },
  };
}

/**
 * Start the tail-only interactions stream and return the effect cleanup. The cleanup
 * stops the loop and resets the overlay, so a re-run never inherits the prior run's tail.
 */
export function startInteractionsStream(deps: InteractionsStreamDeps): () => void {
  const ctx: StreamContext = { ...deps, overlay: deps.overlayRef.current, eventsLost: false };
  const reader = burstReader(ctx);
  const stop = startResumableStream({
    open: (signal, lastEventId) => deps.api.streamInteractions(signal, lastEventId),
    onConnect: () => resync(ctx),
    onFrame: (frame) => {
      if (!frame.known) {
        surfaceMalformed(ctx, frame.raw.event);
        return;
      }
      applyEvent(ctx, frame.event);
      reader.eventCame(frame.event);
    },
    onDisconnect: (error) => {
      ctx.setConnectionState((prev) => ({
        ...prev,
        connected: false,
        error: error ?? prev.error,
      }));
    },
    onReplay: () => {
      ctx.eventsLost = true;
    },
    onDisabled: () => {
      ctx.setConnectionState((prev) => ({ ...prev, disabled: true }));
    },
  });
  return () => {
    stop();
    reader.stop();
    deps.overlayRef.current = emptyOverlay();
  };
}
