/**
 * The pure reducer behind the live interactions inbox: the live overlay accumulated
 * over the paged base, and the two derived projections (`merge` → the published list,
 * `pendingCount` → the live badge tally). No React, no I/O — the connection driver owns
 * the SSE loop and folds its events in here.
 */
import type { Interaction } from '@tai42/api-client';

/** A live interaction plus the client-maintained `answered` flag. */
export type StreamInteraction = Interaction & { readonly answered: boolean };

// The server emits no removal for an answered card — only `interaction.answered`,
// never `interaction.removed` for it — and the paged base never carries answered
// items, so answered cards would otherwise pile up unbounded in the always-mounted
// badge/inbox. The client ages them out: drop an answered card
// ANSWERED_RETENTION_MS after its answered frame, keeping at most ANSWERED_CAP as a
// hard flood backstop. Swept lazily on frame/reconnect ticks (the stream carries no
// idle heartbeat frame), never a per-item timer.
const ANSWERED_RETENTION_MS = 10 * 60 * 1000;
const ANSWERED_CAP = 200;

/**
 * The live overlay a connection accumulates over the paged base: the tail's own
 * adds (kept whether or not the base already lists them, so a fresher add wins),
 * the answered stamps (wall-clock ms, for the aging sweep), and the tombstones for
 * ids removed on the tail OR aged out of the answered window (a tombstone stops a
 * still-stale seed from re-showing a gone card; ids are never reused).
 *
 * `doubted` holds the pending adds that may have ended in a gap whose events are lost, each
 * with the moment from which a read of the list tells: one begun earlier may still list a
 * question that ended, or lack one that stands.
 */
export interface LiveOverlay {
  readonly adds: Map<string, Interaction>;
  readonly answeredAt: Map<string, number>;
  readonly removed: Set<string>;
  readonly doubted: Map<string, number>;
}

export function emptyOverlay(): LiveOverlay {
  return { adds: new Map(), answeredAt: new Map(), removed: new Set(), doubted: new Map() };
}

/** Record an `interaction.add`: a live add overwrites any prior copy in place. */
export function overlayApplyAdd(overlay: LiveOverlay, interaction: Interaction): void {
  overlay.adds.set(interaction.interaction_id, interaction);
  overlay.doubted.delete(interaction.interaction_id);
}

/**
 * Record an `interaction.answered`. The answered time is stamped on the FIRST answered
 * frame only, so a redelivery does not extend the retention window. A seed-origin card is
 * promoted into the overlay so it lingers uniformly with a live-add card, since the paged
 * base never carries answered items and a refetch would otherwise drop it before its
 * window elapses.
 */
export function overlayApplyAnswered(
  overlay: LiveOverlay,
  id: string,
  seed: readonly Interaction[],
): void {
  if (!overlay.answeredAt.has(id)) overlay.answeredAt.set(id, Date.now());
  overlay.doubted.delete(id);
  if (!overlay.adds.has(id)) {
    const seeded = seed.find((item) => item.interaction_id === id);
    if (seeded !== undefined) overlay.adds.set(id, seeded);
  }
}

/** Record an `interaction.removed`: tombstone the id. */
export function overlayApplyRemoved(overlay: LiveOverlay, id: string): void {
  overlay.adds.delete(id);
  overlay.answeredAt.delete(id);
  overlay.doubted.delete(id);
  overlay.removed.add(id);
}

/** Events were lost up to `since`: every live add still pending may have ended unseen. */
export function overlayDoubtPending(overlay: LiveOverlay, since: number): void {
  for (const id of overlay.adds.keys()) {
    if (!overlay.answeredAt.has(id)) overlay.doubted.set(id, since);
  }
}

/** Fold in a list whose read began at `readAt`: it alone says which doubted adds still stand. */
export function overlayApplyList(overlay: LiveOverlay, readAt: number): void {
  for (const [id, since] of overlay.doubted) {
    if (readAt < since) continue;
    overlay.doubted.delete(id);
    overlay.adds.delete(id);
  }
}

/**
 * Age answered cards out (the server sends no removal for them): tombstone any past
 * the retention window, then — as a flood backstop — the oldest beyond the count
 * cap. A tombstone (not a bare delete) so a still-stale seed cannot resurrect a card
 * the client has retired.
 */
export function sweepAnswered(overlay: LiveOverlay): void {
  const now = Date.now();
  for (const [id, at] of overlay.answeredAt) {
    if (now - at >= ANSWERED_RETENTION_MS) overlayApplyRemoved(overlay, id);
  }
  if (overlay.answeredAt.size > ANSWERED_CAP) {
    const oldest = [...overlay.answeredAt.entries()].sort((a, b) => a[1] - b[1]);
    for (const [id] of oldest.slice(0, oldest.length - ANSWERED_CAP))
      overlayApplyRemoved(overlay, id);
  }
}

/** Fold the paged base and the live overlay into the published, ordered list. */
export function merge(seed: readonly Interaction[], live: LiveOverlay): StreamInteraction[] {
  const out = new Map<string, StreamInteraction>();
  for (const item of seed) {
    if (live.removed.has(item.interaction_id)) continue;
    out.set(item.interaction_id, { ...item, answered: live.answeredAt.has(item.interaction_id) });
  }
  for (const [id, item] of live.adds) {
    if (live.removed.has(id)) continue;
    out.set(id, { ...item, answered: live.answeredAt.has(id) });
  }
  return Array.from(out.values());
}

/** The published list, and the ids of the questions the tail has ended so far. */
export interface PublishedInteractions {
  readonly interactions: StreamInteraction[];
  readonly ended: ReadonlySet<string>;
}

/** What is published of the paged base and the live overlay as they stand. */
export function publishedOf(
  seed: readonly Interaction[],
  live: LiveOverlay,
): PublishedInteractions {
  return {
    interactions: merge(seed, live),
    ended: new Set([...live.answeredAt.keys(), ...live.removed]),
  };
}

/** Whether the seed is the whole pending set, no page of it left to load. */
export function everyPageLoaded(seed: readonly Interaction[], total: number): boolean {
  return seed.length >= total;
}

/**
 * The live pending tally. With every page loaded it is the pending questions of the
 * published list. Otherwise it is the `total` less the questions of the seed that the tail
 * has ended: the seed holds them as pending, so the total counts them. An event for a
 * question the seed does not hold moves nothing here, since nothing tells whether the total
 * already reflects it; the list read again does.
 */
export function pendingCount(
  { interactions, ended }: PublishedInteractions,
  seed: readonly Interaction[],
  total: number,
): number {
  if (everyPageLoaded(seed, total)) return interactions.filter((item) => !item.answered).length;
  return total - seed.filter(({ interaction_id: id }) => ended.has(id)).length;
}
