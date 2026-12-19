/** The driver: the cursor, how the connection stands, the replay, the folding and the record's reads. */
import {
  ApiConflictError,
  ApiError,
  ApiUnauthorizedError,
  type ParsedSessionEvent,
} from '@tai42/api-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { sessionFrame } from '../fold/test-utils';
import { type SessionStream, type SessionStreamDeps, startSessionStream } from './session-stream';
import {
  collectUnhandled,
  connection,
  droppedConnection,
  heldReads,
  openConnection,
  withId,
} from './test-utils';

const ASLEEP = withId('1', sessionFrame('session.asleep', {}));
const WOKE = withId('2', sessionFrame('session.woke', {}));
const CLOSED = withId('3', sessionFrame('session.closed', { by: 'person', forced: false }));
const delta = (text: string) => sessionFrame('message.delta', { text }, { turn: 1 });
const DROP = new Error('network down');

type Step = Error | AsyncIterable<ParsedSessionEvent>;

/** Start the driver over one scripted answer per connect; past the script a connect stays open. */
function start(steps: readonly Step[], overrides: Partial<SessionStreamDeps> = {}) {
  let next = 0;
  const open = vi.fn<SessionStreamDeps['open']>(() => {
    const step = steps[next++] ?? openConnection();
    return step instanceof Error ? Promise.reject(step) : Promise.resolve(step);
  });
  const published: SessionStream[] = [];
  const readRecord = vi.fn<SessionStreamDeps['readRecord']>(() => Promise.resolve());
  const onUnauthorized = vi.fn<() => void>();
  const stop = startSessionStream({
    open,
    readRecord,
    onUnauthorized,
    publish: (stream) => published.push(stream),
    ...overrides,
  });
  return {
    open,
    published,
    readRecord,
    onUnauthorized,
    stop,
    cursors: () => open.mock.calls.map(([, lastEventId]) => lastEventId),
    connection: () => published.at(-1)?.connection,
    kinds: () => published.at(-1)?.timeline.rows.map((row) => row.kind),
  };
}

async function pass(ms = 0): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}
/** Long enough for any paint, shorter than any reconnect. */
const PAINT = 50;
/** Long enough for the first reconnects. */
const RECONNECT = 5000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the connection', () => {
  it('opens the log from its start and is live once connected', async () => {
    const { cursors, connection: stands } = start([openConnection()]);
    await pass();
    expect(cursors()).toEqual([undefined]);
    expect(stands()).toEqual({ state: 'live' });
  });

  it('reconnects after the last event that carries an id, its rows kept', async () => {
    const {
      cursors,
      connection: stands,
      kinds,
    } = start([droppedConnection(DROP, ASLEEP, WOKE, delta('a'))]);
    await pass(PAINT);
    expect(stands()).toEqual({ state: 'reconnecting', error: DROP });
    expect(kinds()).toEqual(['event', 'event', 'message']);
    await pass(RECONNECT);
    expect(cursors()).toEqual([undefined, '2']);
    expect(stands()).toEqual({ state: 'live' });
    expect(kinds()).toEqual(['event', 'event', 'message']);
  });

  it('reconnects with no error where an open session’s stream ends by itself', async () => {
    const { open, connection: stands } = start([connection(ASLEEP)]);
    await pass(PAINT);
    expect(stands()).toEqual({ state: 'reconnecting', error: null });
    await pass(RECONNECT);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('ends for good once a closed session’s log was read', async () => {
    const { open, connection: stands, kinds } = start([connection(ASLEEP, CLOSED)]);
    await pass(RECONNECT);
    expect(stands()).toEqual({ state: 'ended' });
    expect(kinds()).toEqual(['event', 'event']);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('reconnects where a closed session’s log was cut short', async () => {
    const { cursors, connection: stands } = start([droppedConnection(DROP, CLOSED), connection()]);
    await pass(RECONNECT);
    expect(cursors()).toEqual([undefined, '3']);
    expect(stands()).toEqual({ state: 'ended' });
  });

  it.each([
    ['a session that is not there', new ApiError('no such session', 404)],
    ['a deployment without sessions', new ApiError('off', 501, 'sessions-not-configured')],
  ])('stops on %s, the server’s error kept', async (_, error) => {
    const { open, connection: stands } = start([error]);
    await pass(RECONNECT);
    expect(stands()).toEqual({ state: 'refused', error });
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('hands a dead credential to the sign-in path and stops', async () => {
    const { open, onUnauthorized } = start([new ApiUnauthorizedError()]);
    await pass(RECONNECT);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe('a refused cursor', () => {
  it.each([
    ['409', new ApiConflictError('not in this session’s log')],
    ['400', new ApiError('not a sequence number', 400)],
  ])('on a %s clears the rows and reads the history from its start', async (_, refusal) => {
    const { cursors, published, kinds } = start([
      droppedConnection(DROP, ASLEEP, WOKE),
      refusal,
      openConnection(ASLEEP),
    ]);
    await pass(RECONNECT);
    expect(cursors()).toEqual([undefined, '2', undefined]);
    expect(kinds()).toEqual(['replayed', 'event']);
    expect(published.map(({ timeline }) => timeline.rows.map((row) => row.kind))).toContainEqual([
      'replayed',
    ]);
  });

  it('keeps counting the outcomes of the acts', async () => {
    const refused = withId('1', sessionFrame('error', { code: 'close_refused', message: 'busy' }));
    const { published } = start([
      droppedConnection(DROP, refused),
      new ApiConflictError('gone'),
      openConnection(refused),
    ]);
    await pass(RECONNECT);
    expect(published.at(-1)?.timeline.outcomes.close).toBe(2);
  });
});

describe('the timeline', () => {
  it('publishes the frames that arrive together once', async () => {
    const { published, kinds } = start([openConnection(ASLEEP, delta('a'), delta('b'), WOKE)]);
    await pass(PAINT);
    expect(published).toHaveLength(2);
    expect(kinds()).toEqual(['event', 'message', 'event']);
  });

  it('publishes nothing once stopped, the frames that wait for a paint among them', async () => {
    const { published, stop } = start([openConnection(ASLEEP)]);
    await pass();
    const before = published.length;
    stop();
    await pass(RECONNECT);
    expect(published).toHaveLength(before);
  });
});

describe('the record', () => {
  it('is read for an event that is no content of a turn, and not for one that is', async () => {
    const { readRecord } = start([
      openConnection(sessionFrame('reasoning.delta', { text: 'a' }, { turn: 1 }), delta('a')),
    ]);
    await pass(PAINT);
    expect(readRecord).not.toHaveBeenCalled();

    const other = start([openConnection(ASLEEP)]);
    await pass(PAINT);
    expect(other.readRecord).toHaveBeenCalledTimes(1);
  });

  it('is read at most twice over a history that arrives within one read', async () => {
    const { read: readRecord, land } = heldReads();
    start([openConnection(ASLEEP, WOKE, ASLEEP, WOKE)], { readRecord });
    await pass(PAINT);
    expect(readRecord).toHaveBeenCalledTimes(1);
    land();
    await pass();
    expect(readRecord).toHaveBeenCalledTimes(2);
  });

  it('is read after the close that ends the stream', async () => {
    const { read: readRecord, land } = heldReads();
    start([connection(ASLEEP, CLOSED)], { readRecord });
    await pass(PAINT);
    land();
    await pass();
    expect(readRecord).toHaveBeenCalledTimes(2);
  });

  it('is not read again once stopped', async () => {
    const { read: readRecord, land } = heldReads();
    const { stop } = start([openConnection(ASLEEP, WOKE)], { readRecord });
    await pass(PAINT);
    stop();
    land();
    await pass();
    expect(readRecord).toHaveBeenCalledTimes(1);
  });
});

describe('a callback that raises', () => {
  const unhandled = collectUnhandled();
  const raised = new Error('the host failed');
  const raise = () => {
    throw raised;
  };

  it('readRecord: surfaces, and the stream goes on', async () => {
    const { connection: stands, kinds } = start([openConnection(ASLEEP)], { readRecord: raise });
    await pass(PAINT);
    expect(stands()).toEqual({ state: 'live' });
    expect(kinds()).toEqual(['event']);
    expect(await unhandled()).toEqual([raised]);
  });

  it('onUnauthorized: surfaces', async () => {
    start([new ApiUnauthorizedError()], { onUnauthorized: raise });
    await pass(PAINT);
    expect(await unhandled()).toEqual([raised]);
  });

  it('publish: surfaces and ends the stream', async () => {
    const { open } = start([openConnection(ASLEEP)], { publish: raise });
    await pass(RECONNECT);
    expect(await unhandled()).toEqual([raised]);
    expect(open).toHaveBeenCalledTimes(1);
  });
});
