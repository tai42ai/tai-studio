/**
 * `useInteractionsStream` — the live interactions inbox, a TAIL-ONLY SSE stream
 * (via the api-client's `streamInteractions`: fetch + ReadableStream, never
 * EventSource) laid over a PAGED base the caller supplies.
 *
 * The stream carries only the live tail: events `interaction.add` /
 * `interaction.answered` / `interaction.removed` (no backlog, no
 * `interaction.backlog_done`). The PENDING SET is not replayed on the stream — it
 * is the `seed` the caller passes from the paged `GET /api/interactions` door; this
 * hook overlays the live deltas onto it. The hook calls `onResync` on every
 * (re)connect, so the caller refetches that base to catch up anything missed while
 * disconnected, and once for a burst of events naming questions no loaded page holds
 * while pages are left to load. Any other live delta updates the list and the derived
 * `count` in place, with no refetch.
 *
 * The published list is `merge(seed, live)`: every seeded pending item, plus any
 * item added on the tail since connect, minus any removed on the tail, with the
 * client `answered` flag set on an item the tail reported answered. The published
 * `count` is the live PENDING tally, derived from the same overlay.
 *
 * The hook holds the React state of the stream and no rule of it: the overlay is a ref the
 * connection mutates in place, the published list is `merge(seed, overlay)` held in state
 * and recomputed on every overlay change and every seed change, and the count is derived on
 * render.
 *
 * The `Interaction` type is imported type-only (no runtime dep on api-client);
 * `answered` is not a wire field — it is a client flag flipped on an
 * `interaction.answered` event.
 */
import type { Interaction } from '@tai42/api-client';
import { useEffect, useRef, useState } from 'react';

import { type ConnectionState, startInteractionsStream } from './interactions-connection';
import {
  emptyOverlay,
  type LiveOverlay,
  merge,
  overlayApplyList,
  pendingCount,
  type StreamInteraction,
} from './interactions-stream';
import { useApi } from './useApi';

export type { StreamInteraction } from './interactions-stream';

/** The inputs the caller drives the tail-only stream with. */
export interface InteractionsStreamOptions {
  /**
   * The pending set from the paged `GET /api/interactions` door — the base the
   * live tail overlays. A stable reference between refetches (memoize it upstream);
   * a new reference re-merges but does NOT reopen the stream.
   */
  readonly seed: readonly Interaction[];
  /**
   * The pending TOTAL over every page, as the read of the first page of `seed` gave it;
   * `seed.length` where every page is loaded. A `total` above `seed.length` says that
   * pages are left to load.
   */
  readonly total: number;
  /**
   * When the read that gave `seed` began, by `Date.now()` (for a `seed` of several pages,
   * the read of its first page); `undefined` until one has landed. Whatever caused that
   * read and whenever it is rendered, a `seed` read after a gap whose events are lost
   * replaces the live questions that were pending before the gap.
   */
  readonly readAt: number | undefined;
  /**
   * Refetch `seed`. Called on every (re)connect, since the tail carries no backlog, and,
   * while pages are left to load, once for a burst of events naming questions no loaded
   * page holds. The connection's events wait until a (re)connect's refetch settles, not
   * a burst's. A failed refetch leaves `seed` and `readAt` as they are; a rejection
   * becomes the stream's `error`.
   */
  readonly onResync: () => void | Promise<void>;
}

export interface InteractionsStreamState {
  readonly interactions: StreamInteraction[];
  /**
   * The live pending count: with every page loaded, the pending questions of
   * `interactions`; otherwise `total` less the questions of `seed` that have ended since.
   */
  readonly count: number;
  readonly connected: boolean;
  readonly error: Error | null;
  /**
   * The interactions store is not configured on this deployment: the stream
   * answered with a terminal 501 `interactions-not-configured`. Reconnection is
   * abandoned and the consumer renders the muted OFF state instead of a red error.
   */
  readonly disabled: boolean;
}

export function useInteractionsStream(options: InteractionsStreamOptions): InteractionsStreamState {
  const { seed, total, readAt, onResync } = options;
  const api = useApi();

  const [connectionState, setConnectionState] = useState<ConnectionState>({
    connected: false,
    error: null,
    disabled: false,
  });

  // The live overlay is a ref (mutated in place by the connection driver); the
  // published list is `merge(seed, overlay)` held in state, recomputed on every
  // overlay change (the driver) and every seed change (a refetch of the paged base).
  const overlayRef = useRef<LiveOverlay>(emptyOverlay());
  const [interactions, setInteractions] = useState<StreamInteraction[]>(() =>
    merge(seed, overlayRef.current),
  );

  // The stream effect must not reopen when `seed`/`total`/`onResync` change, so they
  // are read through refs the render keeps current.
  const seedRef = useRef(seed);
  seedRef.current = seed;
  const totalRef = useRef(total);
  totalRef.current = total;
  const onResyncRef = useRef(onResync);
  onResyncRef.current = onResync;

  // A new paged base (initial load or a refetch) re-merges over the live overlay.
  useEffect(() => {
    if (readAt !== undefined) overlayApplyList(overlayRef.current, readAt);
    setInteractions(merge(seed, overlayRef.current));
  }, [seed, readAt]);

  useEffect(
    () =>
      startInteractionsStream({
        api,
        overlayRef,
        seedRef,
        totalRef,
        onResyncRef,
        setConnectionState,
        setInteractions,
      }),
    [api],
  );

  // Derived live, not stored: every overlay mutation republishes `interactions`, and every
  // seed/total change is itself a render, so this reads the current overlay ref.
  const count = pendingCount(interactions, seed, total, overlayRef.current);

  return {
    interactions,
    count,
    connected: connectionState.connected,
    error: connectionState.error,
    disabled: connectionState.disabled,
  };
}
