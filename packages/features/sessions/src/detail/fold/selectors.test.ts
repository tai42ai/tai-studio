/** What is read off a folded timeline. */
import { describe, expect, it } from 'vitest';

import { droppedTurns, newestFailure, pendingQuestions, sessionClose } from './selectors';
import { sessionFrame as frame } from './test-utils';
import { EMPTY_TIMELINE, foldSessionEvents } from './timeline';

const TURN_1 = { turn: 1 };

const ask = (id: string) =>
  frame(
    'ask',
    { ask_id: id, question: id, answer_format: 'text', expiry_at: '2026-12-08T09:00:00Z' },
    TURN_1,
  );
const failed = (message: string) => frame('session.failed', { code: 'start_failed', message });

describe('the pending questions', () => {
  it('are those no event has ended, in log order', () => {
    const timeline = foldSessionEvents(EMPTY_TIMELINE, [
      ask('a'),
      ask('b'),
      ask('c'),
      frame('ask.answered', { ask_id: 'b', by: 'alice' }, TURN_1),
    ]);
    expect(pendingQuestions(timeline).map((row) => row.ask.ask_id)).toEqual(['a', 'c']);
  });
});

describe("the session's failure", () => {
  it('is the newest, and none before one arrives', () => {
    expect(newestFailure(EMPTY_TIMELINE)).toBeUndefined();
    const timeline = foldSessionEvents(EMPTY_TIMELINE, [failed('first'), failed('second')]);
    expect(newestFailure(timeline)).toEqual({ code: 'start_failed', message: 'second' });
  });
});

describe("the session's close", () => {
  it('says who closed it and whether with force, and nothing before it arrives', () => {
    expect(sessionClose(EMPTY_TIMELINE)).toBeUndefined();
    const closed = frame('session.closed', { by: 'alice', forced: true });
    expect(sessionClose(foldSessionEvents(EMPTY_TIMELINE, [closed]))).toEqual({
      by: 'alice',
      forced: true,
    });
  });
});

describe('the dropped turns', () => {
  it('are those a rewind took out', () => {
    const start = (turn: number) =>
      frame('turn.started', { input_id: `in-${String(turn)}` }, { turn });
    const rewound = frame('session.rewound', { turn: 2, files_restored: false });
    const timeline = foldSessionEvents(EMPTY_TIMELINE, [
      start(1),
      start(2),
      start(3),
      rewound,
      start(4),
    ]);
    expect([...droppedTurns(timeline)]).toEqual([2, 3]);
  });
});
