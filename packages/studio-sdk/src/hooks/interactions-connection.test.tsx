import type { ApiClient, ParsedInteractionEvent } from '@tai42/api-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { deadCredential } from './test-dead-credential';
import {
  add,
  answered,
  flush,
  iterate,
  malformed,
  removed,
  renderStream,
  scriptedClient,
  seedItem,
} from './test-interactions-stream';

beforeEach(() => {
  vi.useFakeTimers();
  // Pin the reconnect jitter to its midpoint so every backoff delay is EXACT and
  // each test advances by a known amount rather than padding past a random range.
  // The full-jitter delay is `Math.random() * ceiling`, so random=0.5 makes the
  // delay a deterministic `0.5 * ceiling` (e.g. 750 for the 1500ms base).
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('interactions-connection — resync and connection state', () => {
  it('re-merges a new seed reference WITHOUT reopening the stream', async () => {
    // A never-ending open connection: a seed change must re-merge over it, never
    // trigger a fresh open.
    const stream =
      vi.fn<(signal?: AbortSignal) => Promise<AsyncGenerator<ParsedInteractionEvent>>>();
    async function* open(): AsyncGenerator<ParsedInteractionEvent> {
      yield* iterate([]); // no frames…
      await new Promise<void>(() => {
        /* …then stays open forever */
      });
    }
    stream.mockImplementation(() => Promise.resolve(open()));
    const client = { streamInteractions: stream } as unknown as ApiClient;
    const { result, rerender } = renderStream(client, { seed: [seedItem('a')] });
    await flush();
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
    expect(stream).toHaveBeenCalledTimes(1);

    rerender({ seed: [seedItem('a'), seedItem('b')], total: 2 });
    await flush();
    expect(result.current.interactions.map((i) => i.interaction_id).sort()).toEqual(['a', 'b']);
    expect(stream).toHaveBeenCalledTimes(1);
  });

  it('calls onResync on connect (the tail carries no backlog to reconcile against)', async () => {
    // An empty connection: the connect fires onResync once, with no delta frames to
    // fire it again.
    const { onResync } = renderStream(scriptedClient([]), {});
    await flush();
    expect(onResync).toHaveBeenCalledTimes(1);
  });

  it('fires onResync once per connect, NOT on live deltas, with every page loaded', async () => {
    // The overlay updates the list and the derived count in place, so a live delta
    // refetches nothing: one connect + three deltas (add/answered/removed) → ONE call.
    const { onResync } = renderStream(scriptedClient([add('a'), answered('a'), removed('a')]), {});
    await flush();
    expect(onResync).toHaveBeenCalledTimes(1);
  });

  it('the removed-then-refetch repro: count stays 0 across the reconnect, never negative', async () => {
    // seed [X] total 1; removed(X) → 0. On reconnect the base refetches WITHOUT X
    // (fresh total 0). The persisted terminal must NOT be subtracted from the fresh
    // total a second time.
    const { result, rerender } = renderStream(scriptedClient([removed('X')], []), {
      seed: [seedItem('X')],
      total: 1,
    });
    await flush(); // conn1 connects, resync, removed(X) → 1 - 1 = 0
    expect(result.current.count).toBe(0);

    await flush(750); // conn2 (re)connects and resyncs
    rerender({ seed: [], total: 0 }); // the refetch dropped X: fresh total 0
    await flush();
    expect(result.current.count).toBe(0);
    expect(result.current.count).toBeGreaterThanOrEqual(0);
  });

  it('stays at 0 when the base refetch folds a terminal BEFORE its frame arrives', async () => {
    // The answer POST lands and the paged base refetches and drops X (fresh seed [] /
    // total 0) BEFORE the answered frame reaches this client: the frame names a question
    // the fresh total already lacks.
    let releaseAnswered!: () => void;
    const gate = new Promise<void>((resolve) => (releaseAnswered = resolve));
    async function* gatedFrames(): AsyncGenerator<ParsedInteractionEvent> {
      await gate;
      yield answered('X');
    }
    const stream =
      vi.fn<(signal?: AbortSignal) => Promise<AsyncGenerator<ParsedInteractionEvent>>>();
    stream.mockResolvedValueOnce(gatedFrames());
    stream.mockImplementation(() => Promise.resolve(iterate([])));
    const client = { streamInteractions: stream } as unknown as ApiClient;

    const { result, rerender } = renderStream(client, { seed: [seedItem('X')], total: 1 });
    await flush(); // conn1 connects, resync lands; frame still gated
    expect(result.current.count).toBe(1);

    rerender({ seed: [], total: 0 }); // the refetch already dropped answered X; no reconnect
    await flush();
    expect(result.current.count).toBe(0);

    releaseAnswered(); // now the answered(X) frame arrives — too late to promote
    await flush();
    expect(result.current.count).toBe(0);
    expect(result.current.count).toBeGreaterThanOrEqual(0);
  });

  it('holds the count when a reconnect’s read fails, then reconciles when a later one lands', async () => {
    // seed [a] total 2 (one more pending on an unloaded page); removed(a) → 1. The first
    // reconnect's read fails, so the caller holds the same list: the removal keeps
    // subtracting against its total. The next reconnect's read lands with total 1.
    const { result, rerender } = renderStream(scriptedClient([removed('a')]), {
      seed: [seedItem('a')],
      total: 2,
    });
    await flush();
    expect(result.current.count).toBe(1);

    await flush(750);
    expect(result.current.count).toBe(1);

    await flush(1500);
    rerender({ seed: [], total: 1 });
    await flush();
    expect(result.current.count).toBe(1);
  });

  it('subtracts five terminals once: after a reconnect refetch to total 2, count is 2', async () => {
    // Five seeded ids go terminal on conn1 (7 - 5 = 2). The reconnect refetch returns
    // the reduced total 2 (the five already dropped server-side); the persisted five
    // terminals are not re-subtracted, so the count holds at 2.
    const seed = Array.from({ length: 5 }, (_, i) => seedItem(`s${String(i)}`));
    const frames = seed.map((item) => removed(item.interaction_id));
    const { result, rerender } = renderStream(scriptedClient(frames, []), { seed, total: 7 });
    await flush(); // conn1: five removed → 7 - 5 = 2
    expect(result.current.count).toBe(2);

    await flush(750); // conn2 resyncs
    rerender({ seed: [], total: 2 }); // the five are gone from the base; two remain elsewhere
    await flush();
    expect(result.current.count).toBe(2); // NOT 2 - 5 = -3
  });

  it('counts a live add of the new connection once against the refetched total', async () => {
    // conn1 answers the only seeded id (count 0). On reconnect the base refetches
    // WITHOUT it (total 0) and a live add for a new id arrives on conn2: it is counted
    // once, while the prior terminal is not re-subtracted.
    const { result, rerender } = renderStream(scriptedClient([answered('a')], [add('z')]), {
      seed: [seedItem('a')],
      total: 1,
    });
    await flush(); // conn1: answered(a) → 1 - 1 = 0
    expect(result.current.count).toBe(0);

    await flush(750); // conn2: resync, then add(z)
    rerender({ seed: [], total: 0 }); // the refetch dropped the answered card
    await flush();
    expect(result.current.count).toBe(1); // z counted once; a not double-subtracted
  });

  it('lingers an answered seed card after the base refetch drops it while the count stays right', async () => {
    // The answered seed card is retained in the LIST unchanged (the door never lists
    // answered items, so promotion keeps it), while the count stays
    // correct across the reconnect — retention and counting are independent.
    const { result, rerender } = renderStream(scriptedClient([answered('a')], []), {
      seed: [seedItem('a')],
      total: 1,
    });
    await flush(); // conn1: a answered → lingers, count 0
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
    expect(result.current.interactions[0]?.answered).toBe(true);
    expect(result.current.count).toBe(0);

    await flush(750); // conn2 resyncs
    rerender({ seed: [], total: 0 }); // the door never lists the answered card
    await flush();
    // Retention unchanged: the answered card still lingers…
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
    expect(result.current.interactions[0]?.answered).toBe(true);
    // …while the count is right, never -1.
    expect(result.current.count).toBe(0);
    expect(result.current.count).toBeGreaterThanOrEqual(0);
  });

  it('does not refetch (onResync) on a malformed frame', async () => {
    // A malformed frame surfaces an error and does not touch the base — only the
    // connect refetch fired.
    const { onResync } = renderStream(scriptedClient([malformed('interaction.add')]), {});
    await flush();
    expect(onResync).toHaveBeenCalledTimes(1);
  });

  it('calls onResync again on reconnect', async () => {
    // conn1 opens+drains empty (< the healthy window, so the backoff is not reset)
    // and schedules a 750ms reconnect; conn2 opens then.
    const { onResync } = renderStream(scriptedClient([], []), {});
    await flush();
    expect(onResync).toHaveBeenCalledTimes(1);
    await flush(750);
    expect(onResync).toHaveBeenCalledTimes(2);
  });

  it('keeps a live add across a reconnect and a redelivery does not duplicate', async () => {
    // conn1 adds a (kept in the overlay across connections in one mount); conn2
    // redelivers a and adds b.
    const { result } = renderStream(scriptedClient([add('a')], [add('a'), add('b')]), {});
    await flush();
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
    await flush(750);
    expect(result.current.interactions.map((i) => i.interaction_id).sort()).toEqual(['a', 'b']);
  });

  it('heals a gap-answered card on reconnect via the resumed Last-Event-ID', async () => {
    // Composed path (the live report): the add lands (card pending) and the client
    // remembers the frame id; the connection drops; the answer happens during the gap;
    // the reconnect sends the last-seen id as Last-Event-ID so the server resumes AFTER
    // it and replays the gap `answered` frame. The card converges to answered instead
    // of vanishing (it is in neither the refetched pending base nor a from-tail stream).
    const stream =
      vi.fn<
        (
          signal?: AbortSignal,
          lastEventId?: string,
        ) => Promise<AsyncGenerator<ParsedInteractionEvent>>
      >();
    stream.mockResolvedValueOnce(iterate([add('a', '1-0')]));
    stream.mockResolvedValueOnce(iterate([answered('a', '2-0')]));
    stream.mockImplementation(() => Promise.resolve(iterate([])));
    const client = { streamInteractions: stream } as unknown as ApiClient;
    const { result } = renderStream(client, {});

    await flush(); // conn1: add('a') → pending; remembers id 1-0; drains → backoff
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
    expect(result.current.interactions[0]?.answered).toBe(false);
    expect(stream).toHaveBeenNthCalledWith(1, expect.anything(), undefined);

    await flush(750); // reconnect resumes AFTER 1-0 and replays the gap answered('a')
    expect(stream).toHaveBeenNthCalledWith(2, expect.anything(), '1-0');
    expect(result.current.interactions).toHaveLength(1);
    expect(result.current.interactions[0]?.answered).toBe(true);
  });

  it.each([
    ['every page loaded', 0],
    ['pages left to load', 57],
  ])('counts the questions answered during a gap off once: %s', async (_case, elsewhere) => {
    // The list read on the reconnect lacks a and b already; their replayed events follow it.
    const seed = [seedItem('a'), seedItem('b'), seedItem('c')];
    let land = (): void => undefined;
    const onResync = vi.fn(() => {
      land();
    });
    const { result, rerender } = renderStream(
      scriptedClient([answered('x', '1-0')], [answered('a', '2-0'), removed('b', '3-0')]),
      { seed, total: 3 + elsewhere, onResync },
    );
    await flush();
    land = () => {
      rerender({ seed: seed.slice(2), total: 1 + elsewhere });
    };
    await flush(750);
    land = () => undefined;
    expect(result.current.count).toBe(1 + elsewhere);
  });

  it('resumes after a malformed frame, so a reconnect never asks for it again', async () => {
    const client = scriptedClient([add('a', '1-0'), malformed('interaction.answered', '2-0')]);
    renderStream(client, {});
    await flush();
    await flush(750);
    expect(client.streamInteractions).toHaveBeenNthCalledWith(2, expect.anything(), '2-0');
  });

  it('surfaces a resync that raises as the connection error and resyncs on the next connect', async () => {
    const onResync = vi.fn<() => Promise<void>>();
    onResync.mockRejectedValueOnce(new Error('refetch failed'));
    onResync.mockResolvedValue(undefined);
    const { result } = renderStream(scriptedClient([add('a')], [add('b')]), { onResync });

    await flush();
    expect(result.current.error?.message).toBe('refetch failed');
    expect(result.current.connected).toBe(false);

    await flush(750);
    expect(onResync).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBeNull();
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['b']);
  });

  it('keeps a malformed frame’s error on show once the connection has ended', async () => {
    const { result } = renderStream(scriptedClient([malformed('interaction.add')]), {});
    await flush();
    expect(result.current.connected).toBe(false);
    expect(result.current.error?.message).toBe('malformed interaction frame: interaction.add');
  });

  it('shows the error of a 401, and is not disabled', async () => {
    const unauthorized = deadCredential();
    const stream =
      vi.fn<(signal?: AbortSignal) => Promise<AsyncGenerator<ParsedInteractionEvent>>>();
    stream.mockRejectedValue(unauthorized);
    const client = { streamInteractions: stream } as unknown as ApiClient;
    const { result } = renderStream(client, {});

    await flush();
    expect(result.current.error).toBe(unauthorized);
    expect(result.current.disabled).toBe(false);
  });

  it('flags the OFF state when the store is not configured', async () => {
    const notConfigured = Object.assign(new Error('interactions store not configured'), {
      name: 'ApiError',
      status: 501,
      code: 'interactions-not-configured',
    });
    const stream =
      vi.fn<(signal?: AbortSignal) => Promise<AsyncGenerator<ParsedInteractionEvent>>>();
    stream.mockRejectedValue(notConfigured);
    const client = { streamInteractions: stream } as unknown as ApiClient;
    const { result } = renderStream(client, {});

    await flush();
    expect(result.current.disabled).toBe(true);
    expect(result.current.connected).toBe(false);
    expect(result.current.error).toBe(notConfigured);
  });

  describe('after a gap that cannot be replayed', () => {
    /** A connection that carries nothing and never ends. */
    async function* openConnection(): AsyncGenerator<ParsedInteractionEvent> {
      yield* iterate([]);
      await new Promise<void>(() => undefined);
    }

    /** The first connection's frames, then a refused cursor, then the connection made again. */
    function refusedResume(
      frames: ParsedInteractionEvent[],
      again: AsyncGenerator<ParsedInteractionEvent> = iterate([]),
    ): ApiClient {
      const expired = Object.assign(new Error("Last-Event-ID '1-0' is no longer in the stream"), {
        name: 'ApiError',
        status: 410,
        code: 'interactions-resume-expired',
      });
      const stream =
        vi.fn<
          (
            signal?: AbortSignal,
            lastEventId?: string,
          ) => Promise<AsyncGenerator<ParsedInteractionEvent>>
        >();
      stream.mockResolvedValueOnce(iterate(frames));
      stream.mockRejectedValueOnce(expired);
      stream.mockResolvedValueOnce(again);
      stream.mockImplementation(() => Promise.resolve(iterate([])));
      return { streamInteractions: stream } as unknown as ApiClient;
    }

    const listed = (state: { readonly interactions: readonly { interaction_id: string }[] }) =>
      state.interactions.map((item) => item.interaction_id);

    it('ends on the fresh list alone, showing no error', async () => {
      // a ended during the gap: the fresh list, which the caller holds unchanged, lacks it.
      const seed = [seedItem('s')];
      const { result, rerender, onResync } = renderStream(refusedResume([add('a', '1-0')]), {
        seed,
        readAt: Date.now(),
      });
      await flush();
      expect(onResync).toHaveBeenCalledTimes(1);
      expect(result.current.count).toBe(2);

      await flush(750);
      expect(onResync).toHaveBeenCalledTimes(2);
      rerender({ seed, total: 1, readAt: Date.now() });
      await flush();
      expect(listed(result.current)).toEqual(['s']);
      expect(result.current.count).toBe(1);
      expect(result.current.error).toBeNull();
      expect(result.current.disabled).toBe(false);
    });

    it('keeps a card just answered', async () => {
      const { result, rerender } = renderStream(
        refusedResume([add('a', '1-0'), add('b', '2-0'), answered('b', '3-0')]),
      );
      await flush();
      await flush(750);
      rerender({ seed: [], total: 0, readAt: Date.now() });
      await flush();
      expect(result.current.interactions).toEqual([{ ...seedItem('b'), answered: true }]);
    });

    it('ends on a fresh list that comes late and by a read of the caller’s own', async () => {
      // The reconnect's own read fails; the connection stays open and nothing asks again.
      const { result, rerender, onResync } = renderStream(
        refusedResume([add('a', '1-0')], openConnection()),
        { seed: [seedItem('s')], readAt: Date.now() },
      );
      await flush();
      await flush(750);
      await flush(60_000);
      expect(onResync).toHaveBeenCalledTimes(2);
      expect(listed(result.current)).toEqual(['s', 'a']);

      rerender({ seed: [seedItem('s'), seedItem('t')], total: 2, readAt: Date.now() });
      await flush();
      expect(listed(result.current)).toEqual(['s', 't']);
      expect(result.current.count).toBe(2);
    });

    it('keeps the live questions through a list read before the connection was back', async () => {
      const { result, rerender } = renderStream(refusedResume([add('a', '1-0')]));
      await flush();
      const before = Date.now();
      await flush(750);
      rerender({ seed: [seedItem('s')], total: 1, readAt: before });
      await flush();
      expect(listed(result.current)).toEqual(['s', 'a']);
    });

    it('keeps a question that came on the new connection and that the list is too old to hold', async () => {
      const { result, rerender } = renderStream(
        refusedResume(
          [add('a', '1-0'), add('b', '2-0')],
          iterate([add('b', '3-0'), add('c', '4-0')]),
        ),
      );
      await flush();
      await flush(750);
      rerender({ seed: [], total: 0, readAt: Date.now() });
      await flush();
      expect(listed(result.current)).toEqual(['b', 'c']);
    });

    it('never takes a live question the fresh list holds off the screen', async () => {
      const shown: string[][] = [];
      const { result, rerender } = renderStream(refusedResume([add('a', '1-0')]), {
        onRender: (ids) => shown.push(ids),
      });
      await flush();
      expect(listed(result.current)).toEqual(['a']);
      shown.length = 0;
      await flush(750);
      const readAt = Date.now();
      await flush(50); // the caller renders the list as late as it likes
      rerender({ seed: [seedItem('a')], total: 1, readAt });
      await flush();
      expect(listed(result.current)).toEqual(['a']);
      expect(shown.every((ids) => ids.includes('a'))).toBe(true);
    });
  });
});
