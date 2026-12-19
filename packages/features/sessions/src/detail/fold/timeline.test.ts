/** The fold: every event to its row, the rows' ends, and the history read again. */
import { type ParsedSessionEvent, sessionEvent } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { makeSession } from '../../test-utils';
import type { CallRow, MessageRow, ReasoningRow, TimelineRow, TurnRow } from './rows';
import { sessionFrame as frame } from './test-utils';
import { EMPTY_TIMELINE, foldSessionEvents, replayedTimeline } from './timeline';

const ECHO = { input_id: 'in-1', text: 'hello', attachments: [], door: 'api:sessions' };
const EXPIRES_AT = '2026-12-08T09:00:00Z';
const TURN_1 = { turn: 1 };
const TURN_2 = { turn: 2 };
const WORK_1 = { turn: 1, work: 'w-1' };

const fold = (...events: readonly ParsedSessionEvent[]) =>
  foldSessionEvents(EMPTY_TIMELINE, events);
const rowsOf = (...events: readonly ParsedSessionEvent[]) => fold(...events).rows;

const isKind =
  <Kind extends TimelineRow['kind']>(kind: Kind) =>
  (row: TimelineRow): row is Extract<TimelineRow, { kind: Kind }> =>
    row.kind === kind;

const messagesOf = (rows: readonly TimelineRow[]): readonly MessageRow[] =>
  rows.filter(isKind('message'));
const reasoningOf = (rows: readonly TimelineRow[]): readonly ReasoningRow[] =>
  rows.filter(isKind('reasoning'));
const turnsOf = (rows: readonly TimelineRow[]): readonly TurnRow[] => rows.filter(isKind('turn'));
const callsOf = (rows: readonly TimelineRow[]): readonly CallRow[] => rows.filter(isKind('call'));
const outcomesOf = (rows: readonly TimelineRow[]) => callsOf(rows).map((row) => row.outcome);

const delta = (text: string, owner = TURN_1) => frame('message.delta', { text }, owner);
const thought = (text: string, owner = TURN_1) => frame('reasoning.delta', { text }, owner);
const final = (text: string, owner = TURN_1) => frame('message.final', { text }, owner);
const startTurn = (turn: number) =>
  frame('turn.started', { input_id: `in-${String(turn)}` }, { turn });
const endTurn = (turn: number) =>
  frame('turn.ended', { stopped: false, duration_ms: 1200 }, { turn });
const call = (callId: string, owner = TURN_1) =>
  frame('tool.call', { call_id: callId, name: 'search', arguments: { q: 'x' } }, owner);
const result = (callId: string, owner = TURN_1) =>
  frame('tool.result', { call_id: callId, name: 'search', ok: true, result: 'found' }, owner);
const startWork = (id: string, owner = TURN_1) =>
  frame('background.started', { work_id: id, label: 'index' }, owner);
const loseWork = (id: string, cause: 'failed' | 'closed' = 'failed') =>
  frame('background.lost', { work_id: id, cause }, { turn: 1, work: id });
const fail = frame('session.failed', { code: 'engine_error', message: 'no engine' });
const ask = frame(
  'ask',
  {
    ask_id: 'ask-1',
    question: 'Which one?',
    answer_format: 'text',
    expiry_at: EXPIRES_AT,
    on_expiry: 'kill',
  },
  TURN_1,
);

const RUNNING = { state: 'running' };
const TURN_ENDED = { state: 'unanswered', ended: 'turn' };
const WORK_ENDED = { state: 'unanswered', ended: 'work' };

describe('an event of a row of its own', () => {
  const single = [
    frame('session.opened', makeSession()),
    frame('session.agent_version', { from: 1, to: 2 }),
    frame('session.asleep', {}),
    frame('session.woke', {}),
    frame('session.expired', { expires_at: EXPIRES_AT, cause: 'lifetime' }),
    fail,
    frame('kind.shutdown_failed', { cause: 'the engine did not stop' }),
    frame('session.closed', { by: 'alice', forced: true }),
    frame('session.forked', { session: 'ses-2', turn: null }),
    frame('session.rewound', { turn: 3, files_restored: false }),
    frame('tools.changed', { added: ['search'], removed: [] }),
    frame('usage', { input_tokens: null, output_tokens: null, cost_usd: null }, TURN_1),
    frame('turn.ended', { stopped: true, duration_ms: 340, cause: 'worker lost' }, TURN_1),
    frame('error', { code: 'sleep_failed', message: 'busy' }),
  ];

  it('holds the event whole, in log order', () => {
    expect(rowsOf(...single)).toEqual(
      single.map((parsed) =>
        parsed.known ? { kind: 'event', turn: parsed.event.turn, event: parsed.event } : parsed,
      ),
    );
  });

  it('keeps an engine shutdown failure written twice as two rows above the end', () => {
    const failure = frame('kind.shutdown_failed', { cause: 'the engine did not stop' });
    const rows = rowsOf(failure, failure, frame('session.closed', { by: 'alice', forced: false }));
    expect(rows.map((row) => row.kind === 'event' && row.event.event)).toEqual([
      'kind.shutdown_failed',
      'kind.shutdown_failed',
      'session.closed',
    ]);
  });

  it('names the work it is an act of', () => {
    const usage = { input_tokens: 5, output_tokens: 2, cost_usd: 0.1 };
    expect(rowsOf(frame('usage', usage, WORK_1))).toMatchObject([{ turn: 1, workId: 'w-1' }]);
  });
});

describe('a frame outside the vocabulary', () => {
  it('is a row holding the frame whole', () => {
    const raw = { event: 'session.paused', data: '{"turn":1}', id: '4' };
    expect(rowsOf({ known: false, id: '4', raw })).toEqual([{ kind: 'unknown', raw }]);
  });
});

describe('an input', () => {
  it('is one row its echoes change, queued until a turn starts on it', () => {
    const received = frame('input.received', ECHO);
    const queued = frame('input.queued', ECHO);
    expect(rowsOf(received)).toMatchObject([{ kind: 'input', queued: false }]);
    expect(rowsOf(received, queued)).toMatchObject([{ kind: 'input', queued: true }]);
    expect(rowsOf(received, queued, startTurn(1))).toMatchObject([
      { kind: 'input', queued: false },
      { kind: 'turn', turn: 1 },
    ]);
  });

  it('holds the cause it was dropped for', () => {
    const rows = rowsOf(
      frame('input.received', ECHO),
      frame('input.queued', ECHO),
      frame('input.dropped', { ...ECHO, cause: 'superseded' }),
    );
    expect(rows).toMatchObject([
      { kind: 'input', queued: false, echo: { data: { text: 'hello', cause: 'superseded' } } },
    ]);
  });

  it('is a row apart from another input', () => {
    const other = { ...ECHO, input_id: 'in-2' };
    const rows = rowsOf(frame('input.queued', ECHO), frame('input.queued', other), startTurn(1));
    expect(rows).toMatchObject([{ queued: false }, { queued: true }, { kind: 'turn' }]);
  });
});

describe("a turn's divider", () => {
  const engineTurn = (kind: string | null) =>
    frame('turn.started', { origin: { source: 'engine', kind } }, TURN_1);

  it('has no origin where an input started the turn', () => {
    expect(rowsOf(startTurn(1))).toEqual([{ kind: 'turn', turn: 1 }]);
  });

  it('names the origin the engine gave at the open', () => {
    expect(turnsOf(rowsOf(engineTurn('timer'), endTurn(1)))[0]?.origin).toEqual({ kind: 'timer' });
  });

  it("takes the origin's kind its turn's end names", () => {
    const ended = frame(
      'turn.ended',
      { stopped: false, duration_ms: 5, origin: { source: 'engine', kind: 'timer' } },
      TURN_1,
    );
    expect(turnsOf(rowsOf(engineTurn(null)))[0]?.origin).toEqual({ kind: null });
    expect(turnsOf(rowsOf(engineTurn(null), ended))[0]?.origin).toEqual({ kind: 'timer' });
  });

  it('keeps an origin never named without a kind', () => {
    expect(turnsOf(rowsOf(engineTurn(null), endTurn(1)))[0]?.origin).toEqual({ kind: null });
  });

  it('is marked by the first rewind at or below its turn, its rows staying', () => {
    const rewind = (turn: number) => frame('session.rewound', { turn, files_restored: true });
    const rows = rowsOf(
      startTurn(1),
      startTurn(2),
      final('two', TURN_2),
      startTurn(3),
      rewind(3),
      rewind(2),
      startTurn(4),
    );
    expect(turnsOf(rows).map((row) => [row.turn, row.droppedBefore])).toEqual([
      [1, undefined],
      [2, 2],
      [3, 3],
      [4, undefined],
    ]);
    expect(messagesOf(rows)).toHaveLength(1);
  });
});

describe('a message', () => {
  it('grows by its deltas across a row of another kind and settles with the final text', () => {
    const growing = [delta('Hel'), frame('input.received', ECHO), delta('lo')];
    expect(rowsOf(...growing)).toMatchObject([
      { kind: 'message', text: 'Hello', settled: false },
      { kind: 'input' },
    ]);
    expect(messagesOf(rowsOf(...growing, final('Hello there')))).toEqual([
      { kind: 'message', turn: 1, text: 'Hello there', settled: true },
    ]);
  });

  it('is a settled row of its own for a final with none growing', () => {
    expect(rowsOf(final('one'), final('two'))).toMatchObject([
      { text: 'one', settled: true },
      { text: 'two', settled: true },
    ]);
  });

  it('opens another row after a final of the same turn', () => {
    expect(rowsOf(delta('a'), final('one'), delta('b'), final('two'))).toMatchObject([
      { text: 'one', settled: true },
      { text: 'two', settled: true },
    ]);
  });

  it('holds a structured value, and none where the wire says null', () => {
    const [valued, unvalued] = messagesOf(
      rowsOf(
        frame('message.final', { text: '', structured: { score: 1 } }, TURN_1),
        frame('message.final', { text: 'plain', structured: null }, TURN_1),
      ),
    );
    expect(valued?.structured).toEqual({ score: 1 });
    expect(unvalued).not.toHaveProperty('structured');
  });

  it("of a work of the running turn grows beside the turn's own", () => {
    expect(
      rowsOf(delta('own '), delta('work ', WORK_1), delta('text'), delta('text', WORK_1)),
    ).toEqual([
      { kind: 'message', turn: 1, text: 'own text', settled: false },
      { kind: 'message', turn: 1, workId: 'w-1', text: 'work text', settled: false },
    ]);
  });

  it("of a work of an earlier turn grows beside a later turn's", () => {
    const rows = rowsOf(
      delta('late ', TURN_2),
      delta('work ', WORK_1),
      delta('turn', TURN_2),
      final('work done', WORK_1),
    );
    expect(rows).toMatchObject([
      { turn: 2, text: 'late turn', settled: false },
      { turn: 1, workId: 'w-1', text: 'work done', settled: true },
    ]);
  });

  it("settles as it stands at its turn's end, a work's own staying open", () => {
    const rows = messagesOf(rowsOf(delta('own'), delta('work', WORK_1), endTurn(1)));
    expect(rows.map((row) => [row.text, row.settled])).toEqual([
      ['own', true],
      ['work', false],
    ]);
  });

  it.each([
    ['lost', loseWork('w-1')],
    [
      'finished',
      frame('background.finished', { work_id: 'w-1', ok: true, result: 'done' }, WORK_1),
    ],
  ])("of a work opened after its turn's end settles when the work is %s", (_, ending) => {
    const rows = messagesOf(rowsOf(startWork('w-1'), endTurn(1), delta('part', WORK_1), ending));
    expect(rows).toMatchObject([{ text: 'part', settled: true }]);
  });

  it.each([
    ['failed', fail],
    ['closed', frame('session.closed', { by: 'alice', forced: false })],
    ['expired', frame('session.expired', { expires_at: EXPIRES_AT, cause: 'lifetime' })],
  ])('settles with every other when the session is %s', (_, ending) => {
    const rows = messagesOf(rowsOf(delta('own'), delta('work', WORK_1), ending));
    expect(rows.map((row) => row.settled)).toEqual([true, true]);
  });

  it("of a failed turn stays apart from the retry's", () => {
    const rows = messagesOf(rowsOf(delta('part'), fail, startTurn(2), delta('again', TURN_2)));
    expect(rows).toMatchObject([
      { turn: 1, text: 'part', settled: true },
      { turn: 2, text: 'again', settled: false },
    ]);
  });
});

describe('the reasoning', () => {
  it('grows in one row that settles at the next event of its turn', () => {
    expect(rowsOf(thought('so '), thought('then'))).toEqual([
      { kind: 'reasoning', turn: 1, text: 'so then', settled: false },
    ]);
    const rows = reasoningOf(rowsOf(thought('so'), call('c-1'), thought('next')));
    expect(rows).toMatchObject([
      { text: 'so', settled: true },
      { text: 'next', settled: false },
    ]);
  });

  it("of a work grows beside the turn's", () => {
    const rows = rowsOf(thought('own '), thought('work', WORK_1), thought('too'));
    expect(rows).toMatchObject([
      { text: 'own too', settled: false },
      { workId: 'w-1', text: 'work', settled: false },
    ]);
  });

  it('among the deltas of a message leaves one message', () => {
    expect(rowsOf(delta('Hel'), thought('hm'), delta('lo'))).toMatchObject([
      { kind: 'message', text: 'Hello', settled: false },
      { kind: 'reasoning', text: 'hm', settled: true },
    ]);
  });

  it("settles at its turn's end, its work's end and the session's end", () => {
    expect(reasoningOf(rowsOf(thought('a'), endTurn(1)))[0]?.settled).toBe(true);
    expect(reasoningOf(rowsOf(thought('a', WORK_1), loseWork('w-1')))[0]?.settled).toBe(true);
    expect(reasoningOf(rowsOf(thought('a'), fail))[0]?.settled).toBe(true);
  });
});

describe('a call', () => {
  it('takes the result of its id, whichever comes first', () => {
    const rows = callsOf(rowsOf(call('c-1'), call('c-2'), result('c-1')));
    expect(rows.map((row) => [row.call.data.call_id, row.outcome.state])).toEqual([
      ['c-1', 'answered'],
      ['c-2', 'running'],
    ]);
  });

  it('of a platform tool takes its own result, its error and cost whole', () => {
    const data = { call_id: 'c-1', name: 'fetch' };
    const failed = { ...data, ok: false as const, error: 'refused', cost_usd: 0.2 };
    const rows = rowsOf(
      frame('bridge.call', { ...data, arguments: {} }, TURN_1),
      call('c-1'),
      frame('bridge.result', failed, TURN_1),
    );
    expect(callsOf(rows)).toMatchObject([
      { call: { event: 'bridge.call' }, outcome: { state: 'answered', result: { data: failed } } },
      { call: { event: 'tool.call' }, outcome: RUNNING },
    ]);
  });

  it("of the turn ends unanswered with the turn, a work's running on to its result", () => {
    const ended = [startWork('w-1'), call('own'), call('work', WORK_1), endTurn(1)];
    expect(outcomesOf(rowsOf(...ended))).toEqual([TURN_ENDED, RUNNING]);
    expect(outcomesOf(rowsOf(...ended, result('work', WORK_1)))).toMatchObject([
      TURN_ENDED,
      { state: 'answered' },
    ]);
  });

  it('of the turn runs on when a work of the turn ends', () => {
    const lost = [startWork('w-1'), call('own'), loseWork('w-1')];
    expect(outcomesOf(rowsOf(...lost))).toEqual([RUNNING]);
    expect(outcomesOf(rowsOf(...lost, endTurn(1)))).toEqual([TURN_ENDED]);
  });

  it("of a work opened after the turn's end ends unanswered with the work", () => {
    const rows = rowsOf(startWork('w-1'), endTurn(1), call('work', WORK_1), loseWork('w-1'));
    expect(outcomesOf(rows)).toEqual([WORK_ENDED]);
  });

  it("ends unanswered at a failed session, a work's at its work's loss after it", () => {
    const failed = [startWork('w-1'), call('own'), call('work', WORK_1), fail];
    expect(outcomesOf(rowsOf(...failed))).toEqual([TURN_ENDED, RUNNING]);
    expect(outcomesOf(rowsOf(...failed, loseWork('w-1')))).toEqual([TURN_ENDED, WORK_ENDED]);
  });

  it('that ended unanswered still takes a later result', () => {
    expect(outcomesOf(rowsOf(call('c-1'), endTurn(1), result('c-1')))).toMatchObject([
      { state: 'answered', result: { data: { result: 'found' } } },
    ]);
  });
});

describe('a question', () => {
  it.each([
    frame('ask.answered', { ask_id: 'ask-1', by: 'alice' }, TURN_1),
    frame('ask.expired', { ask_id: 'ask-1', on_expiry: 'kill' }, TURN_1),
    frame('ask.withdrawn', { ask_id: 'ask-1', cause: 'stopped' }, TURN_1),
  ])('is pending until its own ending, %#', (ending) => {
    expect(rowsOf(ask)[0]).not.toHaveProperty('ending');
    expect(rowsOf(ask, ending)).toMatchObject([
      { kind: 'question', ask: { question: 'Which one?' }, ending: ending.known && ending.event },
    ]);
  });
});

describe('a background work', () => {
  it('runs until its own ending, its parent the work on the envelope', () => {
    const child = [startWork('w-1'), startWork('w-2', WORK_1), loseWork('w-1')];
    expect(rowsOf(...child)).toMatchObject([
      { kind: 'background', work: { work_id: 'w-1' }, ending: { data: { cause: 'failed' } } },
      { kind: 'background', workId: 'w-1', work: { work_id: 'w-2' } },
    ]);
    expect(rowsOf(...child)[1]).not.toHaveProperty('ending');
  });

  it('holds its result', () => {
    const data = { work_id: 'w-1', ok: false, result: 'cut', result_path: 'out/w-1.txt' };
    expect(rowsOf(startWork('w-1'), frame('background.finished', data, WORK_1))).toMatchObject([
      { kind: 'background', ending: { data } },
    ]);
  });

  it('and a question outlive a failed session until their own endings', () => {
    const failed = rowsOf(startWork('w-1'), ask, fail);
    expect(failed[0]).not.toHaveProperty('ending');
    expect(failed[1]).not.toHaveProperty('ending');
    const withdrawn = frame('ask.withdrawn', { ask_id: 'ask-1', cause: 'failed' }, TURN_1);
    expect(rowsOf(startWork('w-1'), ask, fail, withdrawn, loseWork('w-1'))).toMatchObject([
      { ending: { event: 'background.lost' } },
      { ending: { event: 'ask.withdrawn' } },
      { kind: 'event' },
    ]);
  });
});

describe('an ending whose opening the log does not hold', () => {
  it.each([
    result('c-1'),
    frame('ask.answered', { ask_id: 'ask-1', by: 'alice' }, TURN_1),
    loseWork('w-1'),
  ])('is a row of its own, %#', (ending) => {
    expect(rowsOf(ending)).toMatchObject([
      { kind: 'unpaired', event: ending.known && ending.event },
    ]);
  });
});

describe('the fold', () => {
  it('has a row for every event of the vocabulary', () => {
    const data = { call_id: 'c-1', name: 'search', arguments: {} };
    const every = [
      frame('session.opened', makeSession()),
      frame('session.agent_version', { from: 1, to: 2 }),
      frame('session.asleep', {}),
      frame('session.woke', {}),
      frame('input.received', ECHO),
      frame('input.queued', ECHO),
      frame('input.dropped', { ...ECHO, cause: 'closed' }),
      startTurn(1),
      thought('hm'),
      delta('a'),
      final('b'),
      call('c-1'),
      result('c-1'),
      frame('bridge.call', data, TURN_1),
      frame('bridge.result', { call_id: 'c-1', name: 'search', ok: true, result: 1 }, TURN_1),
      ask,
      frame('ask.answered', { ask_id: 'ask-1', by: 'alice' }, TURN_1),
      frame('ask.expired', { ask_id: 'ask-1' }, TURN_1),
      frame('ask.withdrawn', { ask_id: 'ask-1', cause: 'stopped' }, TURN_1),
      startWork('w-1'),
      frame('background.finished', { work_id: 'w-1', ok: true, result: '' }, WORK_1),
      loseWork('w-1'),
      frame('usage', { input_tokens: 1, output_tokens: 1, cost_usd: 0 }, TURN_1),
      endTurn(1),
      frame('session.forked', { session: 'ses-2', turn: 1 }),
      frame('session.rewound', { turn: 1, files_restored: true }),
      frame('tools.changed', { added: [], removed: ['search'] }),
      frame('error', { code: 'close_refused', message: 'busy' }),
      fail,
      frame('session.expired', { expires_at: EXPIRES_AT, cause: 'kind_state' }),
      frame('kind.shutdown_failed', { cause: 'late' }),
      frame('session.closed', { by: 'alice', forced: false }),
    ];
    const names = every.map((parsed) => parsed.known && parsed.event.event);
    expect(new Set(names)).toEqual(
      new Set(sessionEvent.options.map((option) => option.shape.event.value)),
    );
    for (const parsed of every) expect(rowsOf(parsed)).toHaveLength(1);
  });

  it('leaves the timeline it folds onto as it was and keeps the rows no event changed', () => {
    const before = fold(startTurn(1), delta('a'));
    const after = foldSessionEvents(before, [delta('b')]);
    expect(before.rows[1]).toMatchObject({ text: 'a' });
    expect(after.rows[1]).toMatchObject({ text: 'ab' });
    expect(after.rows[0]).toBe(before.rows[0]);
  });

  it('gives one timeline however the events are grouped', () => {
    const events = [startTurn(1), thought('a'), delta('b'), call('c-1'), result('c-1'), endTurn(1)];
    const oneByOne = events.reduce(
      (timeline, event) => foldSessionEvents(timeline, [event]),
      EMPTY_TIMELINE,
    );
    expect(oneByOne).toEqual(fold(...events));
  });
});

describe('a history read again from its start', () => {
  it('opens with its own row and holds nothing of the rows before', () => {
    const before = fold(startTurn(1), thought('hm'), delta('part'), call('c-1'));
    const replayed = foldSessionEvents(replayedTimeline(before), [startTurn(1), final('whole')]);
    expect(replayed.rows).toMatchObject([
      { kind: 'replayed' },
      { kind: 'turn', turn: 1 },
      { kind: 'message', text: 'whole', settled: true },
    ]);
    expect(replayed.open).toEqual([]);
  });

  it('counts the readings from the start, over what each adds', () => {
    const before = fold(startTurn(1));
    expect(before.replays).toBe(0);
    const replayed = foldSessionEvents(replayedTimeline(before), [startTurn(1)]);
    expect(replayed.replays).toBe(1);
    expect(replayedTimeline(replayed).replays).toBe(2);
  });
});

describe('the outcomes of the acts', () => {
  const refusal = (code: string) => frame('error', { code, message: 'no' });

  it.each([
    ['close', frame('session.closed', { by: 'alice', forced: false })],
    ['close', refusal('close_refused')],
    ['move', frame('session.agent_version', { from: 1, to: 2 })],
    ['move', refusal('agent_version_refused')],
    ['rewind', frame('session.rewound', { turn: 1, files_restored: true })],
    ['rewind', refusal('rewind_refused')],
  ] as const)('count an event that ends a %s for it alone, %#', (act, event) => {
    expect(fold(event).outcomes).toEqual({ close: 0, move: 0, rewind: 0, [act]: 1 });
  });

  it.each(['shutdown_failed', 'wake_failed'])('count a session failed by %s for each', (code) => {
    const failed = frame('session.failed', { code, message: 'no' });
    expect(fold(failed).outcomes).toEqual({ close: 1, move: 1, rewind: 1 });
  });

  it('count no other error', () => {
    expect(fold(refusal('sleep_failed')).outcomes).toEqual(EMPTY_TIMELINE.outcomes);
  });

  it('count on through a replay', () => {
    const moved = frame('session.agent_version', { from: 1, to: 2 });
    const replayed = foldSessionEvents(replayedTimeline(fold(moved)), [moved]);
    expect(replayed.outcomes.move).toBe(2);
  });
});
