import type { ApiClient, Interaction, ParsedInteractionEvent } from '@tai42/api-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  add,
  answered,
  flush,
  iterate,
  malformed,
  openClient,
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

describe('interactions-stream — events, overlay and count', () => {
  it('publishes the paged base seed, each item pending', async () => {
    const { result } = renderStream(scriptedClient([]), { seed: [seedItem('a')] });
    await flush();
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
    expect(result.current.interactions[0]?.answered).toBe(false);
  });

  it('overlays a live interaction.add on top of the seed', async () => {
    const { result } = renderStream(scriptedClient([add('b')]), { seed: [seedItem('a')] });
    await flush();
    expect(result.current.interactions.map((i) => i.interaction_id).sort()).toEqual(['a', 'b']);
  });

  it.each<[string, Partial<Interaction>]>([
    [
      'a free question with its structured payload',
      { answer_format: 'free', question: 'Which one?', payload: { count: 7, names: ['a', 'b'] } },
    ],
    [
      'its typed blocks',
      {
        answer_format: 'form',
        wording: { malformed: false, value: { answer: { submit: 'Send' } } },
        data: { malformed: false, value: { values: { name: 'Alice' }, options: {} } },
        pages: { malformed: false, value: [] },
        reactions: {
          malformed: false,
          value: { field_changed: ['name'], page_advanced: [], submitted: true, choices: [] },
        },
        media: [
          {
            malformed: false,
            value: {
              kind: 'link',
              url: 'https://example.com',
              caption: null,
              filename: null,
              converted: null,
            },
          },
        ],
      },
    ],
    [
      'its malformed blocks, each with its reason',
      {
        answer_format: 'form',
        wording: { malformed: true, reason: 'answer: expected object' },
        data: { malformed: true, reason: 'values: expected record' },
        pages: { malformed: true, reason: 'expected array' },
        reactions: { malformed: true, reason: 'expected array' },
        media: [{ malformed: true, reason: 'kind: invalid option' }],
      },
    ],
  ])('publishes a live question whole: %s', async (_case, extra) => {
    const { result } = renderStream(scriptedClient([add('a', undefined, extra)]), {});
    await flush();
    expect(result.current.error).toBeNull();
    expect(result.current.interactions).toEqual([{ ...seedItem('a', extra), answered: false }]);
  });

  it('flips answered:true on interaction.answered for a seeded item', async () => {
    const { result } = renderStream(scriptedClient([answered('a')]), { seed: [seedItem('a')] });
    await flush();
    expect(result.current.interactions).toHaveLength(1);
    expect(result.current.interactions[0]?.answered).toBe(true);
  });

  it('drops a seeded item on interaction.removed', async () => {
    const { result } = renderStream(scriptedClient([removed('a')]), {
      seed: [seedItem('a'), seedItem('b')],
    });
    await flush();
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['b']);
  });

  it('de-duplicates a seeded id also delivered as a live add', async () => {
    const { result } = renderStream(scriptedClient([add('a')]), { seed: [seedItem('a')] });
    await flush();
    expect(result.current.interactions).toHaveLength(1);
  });

  it('bumps the derived count on a live add WITHOUT a refetch', async () => {
    // A live add for an id absent from the seed raises the pending count from the
    // door total (1) to 2, driven by the overlay alone — onResync fires only for the
    // connect, never for the delta.
    const { result, onResync } = renderStream(scriptedClient([add('b')]), {
      seed: [seedItem('a')],
      total: 1,
    });
    await flush();
    expect(result.current.count).toBe(2);
    expect(onResync).toHaveBeenCalledTimes(1);
  });

  it('drops the derived count when a seeded item is answered or removed', async () => {
    // An answered seeded id and a removed seeded id each leave the pending set, so
    // the count falls from the door total (2) to 0 without a refetch.
    const { result } = renderStream(scriptedClient([answered('a'), removed('b')]), {
      seed: [seedItem('a'), seedItem('b')],
      total: 2,
    });
    await flush();
    expect(result.current.count).toBe(0);
  });

  it('counts a question that came and was withdrawn as zero, before and after its card leaves', async () => {
    const { client, send } = openClient();
    const { result } = renderStream(client, { seed: [seedItem('a')], total: 1 });
    await flush();
    await send(add('b'));
    expect(result.current.count).toBe(2);
    await send(removed('b'));
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
    expect(result.current.count).toBe(1);
  });

  it('counts a question that came and was answered as zero, before and after its card ages out', async () => {
    const { client, send } = openClient();
    const { result } = renderStream(client, { seed: [seedItem('a')], total: 1 });
    await flush();
    await send(add('b'), answered('b'));
    expect(result.current.interactions).toHaveLength(2);
    expect(result.current.count).toBe(1);

    await flush(10 * 60 * 1000);
    await send(add('c'));
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a', 'c']);
    expect(result.current.count).toBe(2);
  });

  it.each([
    ['every page loaded', ['a', 'b', 'c'], 3],
    ['pages left to load', ['a', 'b', 'c'], 60],
  ])(
    'takes a withdrawn question off once, whichever lands first: %s',
    async (_case, ids, total) => {
      const seed = ids.map((id) => seedItem(id));
      const fresh = { seed: seed.slice(1), total: total - 1 };

      const eventFirst = openClient();
      const first = renderStream(eventFirst.client, { seed, total });
      await flush();
      await eventFirst.send(removed('a'));
      expect(first.result.current.count).toBe(total - 1);
      first.rerender(fresh);
      await flush();
      expect(first.result.current.count).toBe(total - 1);

      const listFirst = openClient();
      const second = renderStream(listFirst.client, { seed, total });
      await flush();
      second.rerender(fresh);
      await flush();
      expect(second.result.current.count).toBe(total - 1);
      await listFirst.send(removed('a'));
      expect(second.result.current.count).toBe(total - 1);
    },
  );

  describe('with pages left to load', () => {
    const seed = Array.from({ length: 50 }, (_, i) => seedItem(`s${String(i)}`));

    it('takes an ended question of a loaded page off once, however often it is told', async () => {
      const { client, send } = openClient();
      const { result, onResync } = renderStream(client, { seed, total: 60 });
      await flush();
      await send(answered('s1'), answered('s1'), removed('s1'), answered('s2'));
      expect(result.current.count).toBe(58);
      await flush(5000);
      expect(onResync).toHaveBeenCalledTimes(1); // the connect's alone
    });

    it('reads the list again for a new question, counted once by the fresh total', async () => {
      const { client, send } = openClient();
      const { result, rerender, onResync } = renderStream(client, { seed, total: 60 });
      await flush();
      await send(add('n'));
      expect(result.current.interactions).toHaveLength(51);
      expect(result.current.count).toBe(60); // nothing is guessed
      await flush(500);
      expect(onResync).toHaveBeenCalledTimes(2);

      rerender({ seed: [seedItem('n'), ...seed.slice(0, 49)], total: 61 });
      await flush();
      expect(result.current.count).toBe(61);
      await send(removed('n'));
      expect(result.current.count).toBe(60);
      await flush(5000);
      expect(onResync).toHaveBeenCalledTimes(2);
    });

    it('reads the list again for an ended question no loaded page holds', async () => {
      const { client, send } = openClient();
      const { result, rerender, onResync } = renderStream(client, { seed, total: 60 });
      await flush();
      await send(answered('u55'));
      expect(result.current.count).toBe(60);
      await flush(500);
      expect(onResync).toHaveBeenCalledTimes(2);
      rerender({ seed, total: 59 });
      await flush();
      expect(result.current.count).toBe(59);
    });

    it("reads the list again for an event that comes before the connect's list is rendered", async () => {
      const { client, send } = openClient();
      const { rerender, onResync } = renderStream(client, {});
      await flush();
      await send(add('n'));
      rerender({ seed, total: 60 });
      await flush(500);
      expect(onResync).toHaveBeenCalledTimes(2);
    });

    it('reads the list again once for a burst of events', async () => {
      const { client, send } = openClient();
      const { onResync } = renderStream(client, { seed, total: 60 });
      await flush();
      for (let i = 0; i < 8; i += 1) {
        await send(add(`n${String(i)}`), answered(`u${String(i)}`));
        await flush(50);
      }
      await flush(5000);
      expect(onResync).toHaveBeenCalledTimes(2);
    });

    it('reads once more for the events that came during the read', async () => {
      const { client, send } = openClient();
      const releases: (() => void)[] = [];
      const onResync = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            releases.push(resolve);
          }),
      );
      renderStream(client, { seed, total: 60, onResync });
      await flush();
      releases[0]?.(); // the connect's read
      await flush();
      await send(add('n'));
      await flush(500);
      expect(onResync).toHaveBeenCalledTimes(2);

      await send(add('o'), add('p'));
      await flush(5000);
      expect(onResync).toHaveBeenCalledTimes(2); // never a second read beside the first
      releases[1]?.();
      await flush(500);
      expect(onResync).toHaveBeenCalledTimes(3);
      releases[2]?.();
      await flush(5000);
      expect(onResync).toHaveBeenCalledTimes(3);
    });

    it('shows a read that raises as the error', async () => {
      const { client, send } = openClient();
      const onResync = vi.fn(() => Promise.resolve());
      const { result } = renderStream(client, { seed, total: 60, onResync });
      await flush();
      onResync.mockRejectedValueOnce(new Error('refetch failed'));
      await send(add('n'));
      await flush(500);
      expect(result.current.error?.message).toBe('refetch failed');
    });

    it('makes no read once unmounted', async () => {
      const { client, send } = openClient();
      const { unmount, onResync } = renderStream(client, { seed, total: 60 });
      await flush();
      await send(add('n'));
      unmount();
      await flush(5000);
      expect(onResync).toHaveBeenCalledTimes(1);
    });
  });

  it.each(['interaction.add', 'interaction.answered', 'interaction.removed'])(
    'surfaces a malformed %s frame as an error instead of dropping it silently',
    async (event) => {
      const { result } = renderStream(scriptedClient([malformed(event)]), {
        seed: [seedItem('a')],
      });
      await flush();
      expect(result.current.error?.message).toBe(`malformed interaction frame: ${event}`);
      expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
    },
  );

  it('preserves the answered flag when the same add is redelivered', async () => {
    const { result } = renderStream(scriptedClient([add('a'), answered('a'), add('a')]), {});
    await flush();
    expect(result.current.interactions).toHaveLength(1);
    expect(result.current.interactions[0]?.answered).toBe(true);
  });

  it('ages an answered card out after the retention window', async () => {
    // The server sends no removal for an answered card, so the client ages it out.
    // a is answered at t0; b arrives only AFTER the 10-minute retention window, and
    // its frame is the lazy tick on which the now-aged a is swept away (tombstoned).
    async function* laterTick(): AsyncGenerator<ParsedInteractionEvent> {
      yield add('a');
      yield answered('a');
      // Suspend the OPEN connection past the retention window (no reconnect timer
      // is pending while the generator is mid-await), then emit the sweeping tick.
      await new Promise<void>((resolve) => setTimeout(resolve, 10 * 60 * 1000 + 1000));
      yield add('b');
    }
    const stream =
      vi.fn<(signal?: AbortSignal) => Promise<AsyncGenerator<ParsedInteractionEvent>>>();
    stream.mockResolvedValueOnce(laterTick());
    stream.mockImplementation(() => Promise.resolve(iterate([])));
    const client = { streamInteractions: stream } as unknown as ApiClient;
    const { result } = renderStream(client, {});

    await flush();
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
    expect(result.current.interactions[0]?.answered).toBe(true);

    await flush(10 * 60 * 1000 + 1000);
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['b']);
    expect(result.current.interactions[0]?.answered).toBe(false);
  });

  it('tombstones an aged answered id so a still-stale seed cannot resurrect it', async () => {
    // a is seeded (pending) AND answered on the tail; after the retention window a
    // sweeping tick tombstones it. A seed that still lists a (stale, pre-refetch)
    // must NOT bring the retired card back.
    async function* laterTick(): AsyncGenerator<ParsedInteractionEvent> {
      yield answered('a');
      await new Promise<void>((resolve) => setTimeout(resolve, 10 * 60 * 1000 + 1000));
      yield add('b');
    }
    const stream =
      vi.fn<(signal?: AbortSignal) => Promise<AsyncGenerator<ParsedInteractionEvent>>>();
    stream.mockResolvedValueOnce(laterTick());
    stream.mockImplementation(() => Promise.resolve(iterate([])));
    const client = { streamInteractions: stream } as unknown as ApiClient;
    const { result } = renderStream(client, { seed: [seedItem('a')] });

    await flush();
    expect(result.current.interactions[0]?.answered).toBe(true);

    await flush(10 * 60 * 1000 + 1000);
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['b']);
  });

  it('lingers an answered seed card after the base drops it, then ages it out like a live one', async () => {
    // A seed-origin card is answered on the tail, then the paged base refetches
    // WITHOUT it (the door never lists answered items). Promotion into the overlay
    // keeps it lingering exactly like a live-add card; the retention sweep then
    // ages it out uniformly.
    async function* laterTick(): AsyncGenerator<ParsedInteractionEvent> {
      yield answered('a');
      await new Promise<void>((resolve) => setTimeout(resolve, 10 * 60 * 1000 + 1000));
      yield add('b');
    }
    const stream =
      vi.fn<(signal?: AbortSignal) => Promise<AsyncGenerator<ParsedInteractionEvent>>>();
    stream.mockResolvedValueOnce(laterTick());
    stream.mockImplementation(() => Promise.resolve(iterate([])));
    const client = { streamInteractions: stream } as unknown as ApiClient;
    const { result, rerender } = renderStream(client, { seed: [seedItem('a')], total: 1 });

    await flush();
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
    expect(result.current.interactions[0]?.answered).toBe(true);

    // The base refetches and no longer lists the answered card — it must STILL linger.
    rerender({ seed: [], total: 0 });
    await flush();
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
    expect(result.current.interactions[0]?.answered).toBe(true);

    // Past the retention window the sweeping tick ages it out.
    await flush(10 * 60 * 1000 + 1000);
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['b']);
  });

  it('drops a seed-only id when a later seed omits it (not a live add)', async () => {
    // A pending item carried only by the seed (no overlay entry) vanishes when a
    // refetched seed no longer lists it — merge is seed ∪ live-adds − removed.
    const { result, rerender } = renderStream(scriptedClient([]), {
      seed: [seedItem('a'), seedItem('b')],
      total: 2,
    });
    await flush();
    expect(result.current.interactions.map((i) => i.interaction_id).sort()).toEqual(['a', 'b']);

    rerender({ seed: [seedItem('a')], total: 1 });
    await flush();
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
  });

  it('caps retained answered items at the newest ANSWERED_CAP, evicting the oldest', async () => {
    // 201 interactions are added and answered on one connection (arrival order is
    // age order). The hard cap (200) keeps only the newest 200: the earliest is
    // evicted as the flood backstop, the latest is kept.
    const frames: ParsedInteractionEvent[] = [];
    for (let i = 0; i <= 200; i += 1) {
      const id = `i${String(i)}`;
      frames.push(add(id), answered(id));
    }
    const { result } = renderStream(scriptedClient(frames), {});
    await flush();

    expect(result.current.interactions).toHaveLength(200);
    const ids = new Set(result.current.interactions.map((it) => it.interaction_id));
    expect(ids.has('i0')).toBe(false); // oldest-answered evicted by the cap
    expect(ids.has('i200')).toBe(true); // newest-answered kept
  });

  it('clears a transient malformed-frame error on the next good frame', async () => {
    const { result } = renderStream(scriptedClient([malformed('interaction.add'), add('a')]), {});
    await flush();
    expect(result.current.error).toBeNull();
    expect(result.current.interactions.map((i) => i.interaction_id)).toEqual(['a']);
  });
});
