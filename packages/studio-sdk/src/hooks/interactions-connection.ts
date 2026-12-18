/**
 * The interactions driver behind `useInteractionsStream`: it runs the api-client's
 * `streamInteractions` under the resumable stream loop, resyncs the paged base on each
 * (re)connect, folds each event through the pure overlay reducer and republishes the
 * merged list. React state flows in as the dispatchers the hook passes; this file holds
 * no React.
 */
import type { ApiClient, Interaction, InteractionEvent } from '@tai42/api-client';
import type { Dispatch, RefObject, SetStateAction } from 'react';

import {
  emptyOverlay,
  type LiveOverlay,
  merge,
  overlayApplyAdd,
  overlayApplyAnswered,
  overlayApplyRemoved,
  type StreamInteraction,
  sweepAnswered,
} from './interactions-stream';
import { startResumableStream } from './resumable-stream';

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
  readonly epochRef: RefObject<number>;
  readonly seedRef: RefObject<readonly Interaction[]>;
  readonly onResyncRef: RefObject<() => boolean | Promise<boolean>>;
  readonly onUnauthorized: () => void;
  readonly setConnectionState: Dispatch<SetStateAction<ConnectionState>>;
  readonly setInteractions: Dispatch<SetStateAction<StreamInteraction[]>>;
  readonly setCountEpoch: Dispatch<SetStateAction<number>>;
}

/** The driver's context: the deps plus the overlay this run folds into. */
interface StreamContext extends InteractionsStreamDeps {
  readonly overlay: LiveOverlay;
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
 * must not stick. It does NOT refetch: the overlay already updated the list and the
 * derived count, and the resync fires on (re)connect only.
 */
function commit(ctx: StreamContext): void {
  sweepAnswered(ctx.overlay);
  ctx.setConnectionState((prev) => (prev.error === null ? prev : { ...prev, error: null }));
  ctx.setInteractions(merge(ctx.seedRef.current, ctx.overlay));
}

/** Fold one event into the overlay under the current epoch. */
function applyEvent(ctx: StreamContext, { event, data }: InteractionEvent): void {
  const epoch = ctx.epochRef.current;
  switch (event) {
    case 'interaction.add':
      overlayApplyAdd(ctx.overlay, data, epoch);
      break;
    case 'interaction.answered':
      overlayApplyAnswered(ctx.overlay, data.interaction_id, epoch, ctx.seedRef.current);
      break;
    case 'interaction.removed':
      overlayApplyRemoved(ctx.overlay, data.interaction_id, epoch);
      break;
  }
  commit(ctx);
}

/**
 * On each connect, refetch the paged base under a fresh epoch (the tail carries no
 * backlog) and record that epoch as `countEpoch` only once the refetch LANDED, so the
 * count applies only deltas not yet folded into the fresh `total`.
 */
async function resync(ctx: StreamContext, signal: AbortSignal): Promise<void> {
  ctx.setConnectionState((prev) => ({ ...prev, connected: true, error: null, disabled: false }));
  const epoch = (ctx.epochRef.current += 1);
  const landed = await ctx.onResyncRef.current();
  if (landed && !signal.aborted) ctx.setCountEpoch(epoch);
}

/**
 * Start the tail-only interactions stream and return the effect cleanup. The cleanup
 * stops the loop and resets the overlay and its epochs, so a re-run never inherits the
 * prior run's tail or its epoch stamps.
 */
export function startInteractionsStream(deps: InteractionsStreamDeps): () => void {
  const ctx: StreamContext = { ...deps, overlay: deps.overlayRef.current };
  const stop = startResumableStream({
    open: (signal, lastEventId) => deps.api.streamInteractions(signal, lastEventId),
    onConnect: (signal) => resync(ctx, signal),
    onFrame: (frame) => {
      if (frame.known) applyEvent(ctx, frame.event);
      else surfaceMalformed(ctx, frame.raw.event);
    },
    onDisconnect: (error) => {
      ctx.setConnectionState((prev) => ({
        ...prev,
        connected: false,
        error: error ?? prev.error,
      }));
    },
    // Nothing to clear: the overlay stands, and the next connect refetches the paged base.
    onReplay: () => undefined,
    onUnauthorized: deps.onUnauthorized,
    onDisabled: () => {
      ctx.setConnectionState((prev) => ({ ...prev, disabled: true }));
    },
  });
  return () => {
    stop();
    deps.overlayRef.current = emptyOverlay();
    deps.epochRef.current = 0;
    deps.setCountEpoch(0);
  };
}
