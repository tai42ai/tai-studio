/** An act from its send to its outcome: each outcome that ends it, and its write's own failure. */
import type { ParsedSessionEvent } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { EMPTY_TIMELINE, foldSessionEvents, replayedTimeline, type Timeline } from '../fold';
import { sessionFrame as frame } from '../fold/test-utils';
import { type SentAct, usePendingActs } from './use-pending-acts';

const CLOSE: SentAct = { act: 'close' };
const MOVE: SentAct = { act: 'move', version: 4 };
const REWIND: SentAct = { act: 'rewind', turn: 2 };

const closed = frame('session.closed', { by: 'alice', forced: false });
const moved = frame('session.agent_version', { from: 3, to: 4 });
const rewound = frame('session.rewound', { turn: 2, files_restored: true });
const refused = (code: string) => frame('error', { code, message: 'a turn is running' });
const failed = (code: string) => frame('session.failed', { code, message: 'it stopped' });

function renderPending(initial: Timeline = EMPTY_TIMELINE) {
  let timeline = initial;
  const hook = renderHook((held: Timeline) => usePendingActs(held), { initialProps: timeline });
  const show = (next: Timeline): void => {
    timeline = next;
    hook.rerender(timeline);
  };
  return {
    pending: () => hook.result.current.pending,
    send: <Answer>(sent: SentAct, write: () => Promise<Answer>) =>
      hook.result.current.send(sent, write),
    receive: (...events: ParsedSessionEvent[]) => {
      show(foldSessionEvents(timeline, events));
    },
    replay: () => {
      show(replayedTimeline(timeline));
    },
  };
}

const answered = () => Promise.resolve('taken');

describe('a pending act', () => {
  it('is pending from its send, before the answer, and the answer comes through', async () => {
    const acts = renderPending();
    expect(acts.pending()).toEqual({});
    const write = deferred<string>();
    let answer: Promise<string> | undefined;
    act(() => {
      answer = acts.send(MOVE, () => write.promise);
    });
    expect(acts.pending()).toEqual({ move: MOVE });
    await act(async () => {
      write.resolve('taken');
      await answer;
    });
    await expect(answer).resolves.toBe('taken');
    expect(acts.pending()).toEqual({ move: MOVE });
  });

  it.each([
    ['close', CLOSE, 'session.closed', closed],
    ['close', CLOSE, 'close_refused', refused('close_refused')],
    ['close', CLOSE, 'session.failed', failed('start_failed')],
    ['move', MOVE, 'session.agent_version', moved],
    ['move', MOVE, 'agent_version_refused', refused('agent_version_refused')],
    ['move', MOVE, 'shutdown_failed', failed('shutdown_failed')],
    ['rewind', REWIND, 'session.rewound', rewound],
    ['rewind', REWIND, 'rewind_refused', refused('rewind_refused')],
    ['rewind', REWIND, 'wake_failed', failed('wake_failed')],
  ] as const)('%s: %o ends at %s', async (name, sent, _outcome, event) => {
    const acts = renderPending();
    await act(() => acts.send(sent, answered));
    expect(acts.pending()).toEqual({ [name]: sent });
    acts.receive(event);
    expect(acts.pending()).toEqual({});
  });

  it('stays through the outcomes of the other acts and any other event', async () => {
    const acts = renderPending();
    await act(() => acts.send(CLOSE, answered));
    await act(() => acts.send(REWIND, answered));
    acts.receive(moved, refused('sleep_failed'), frame('session.asleep', {}));
    expect(acts.pending()).toEqual({ close: CLOSE, rewind: REWIND });
    acts.receive(rewound);
    expect(acts.pending()).toEqual({ close: CLOSE });
  });

  it('ends at an outcome that lands before the answer', async () => {
    const acts = renderPending();
    const write = deferred<string>();
    let answer: Promise<string> | undefined;
    act(() => {
      answer = acts.send(CLOSE, () => write.promise);
    });
    acts.receive(closed);
    expect(acts.pending()).toEqual({});
    await act(async () => {
      write.resolve('taken');
      await answer;
    });
    expect(acts.pending()).toEqual({});
  });

  it('is not ended by an outcome older than its send, and is by one a replay delivers', async () => {
    const acts = renderPending(foldSessionEvents(EMPTY_TIMELINE, [moved]));
    await act(() => acts.send(MOVE, answered));
    expect(acts.pending()).toEqual({ move: MOVE });
    acts.replay();
    expect(acts.pending()).toEqual({ move: MOVE });
    acts.receive(moved);
    expect(acts.pending()).toEqual({});
  });
});

describe("a write's failure", () => {
  it('ends the act and comes through', async () => {
    const acts = renderPending();
    await act(() => acts.send(MOVE, answered));
    await act(() =>
      expect(acts.send(CLOSE, () => Promise.reject(new Error('no answer')))).rejects.toThrow(
        'no answer',
      ),
    );
    expect(acts.pending()).toEqual({ move: MOVE });
  });

  it('comes through where the write throws before it starts', async () => {
    const acts = renderPending();
    await act(() =>
      expect(
        acts.send(CLOSE, () => {
          throw new Error('not sent');
        }),
      ).rejects.toThrow('not sent'),
    );
    expect(acts.pending()).toEqual({});
  });

  it('leaves the same act sent again after an outcome pending', async () => {
    const acts = renderPending();
    const first = deferred<string>();
    let answer: Promise<string> | undefined;
    act(() => {
      answer = acts.send(REWIND, () => first.promise);
    });
    acts.receive(failed('wake_failed'));
    const again: SentAct = { act: 'rewind', turn: 1 };
    await act(() => acts.send(again, answered));
    await act(async () => {
      first.reject(new Error('too late'));
      await expect(answer).rejects.toThrow('too late');
    });
    expect(acts.pending()).toEqual({ rewind: again });
  });
});
