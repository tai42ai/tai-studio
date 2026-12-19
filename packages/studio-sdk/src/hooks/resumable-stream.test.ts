import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type ResumableStreamDeps, startResumableStream } from './resumable-stream';
import { deadCredential } from './test-dead-credential';

interface Frame {
  readonly id?: string;
  readonly text: string;
}

type Open = ResumableStreamDeps<Frame>['open'];

async function* frames(...items: Frame[]): AsyncGenerator<Frame> {
  for (const item of items) yield await Promise.resolve(item);
}

/** Frames, then the connection stays open for `ms` before it ends. */
async function* held(ms: number, ...items: Frame[]): AsyncGenerator<Frame> {
  yield* frames(...items);
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function refusal(status: number, code?: string): Error {
  return Object.assign(new Error(`refused ${String(status)}`), { name: 'ApiError', status, code });
}

/** Start the loop over a scripted `open`, every host callback a spy. */
function start(open: Open, overrides: Partial<ResumableStreamDeps<Frame>> = {}) {
  const deps = {
    open: vi.fn<Open>(open),
    onConnect: vi.fn<ResumableStreamDeps<Frame>['onConnect']>(),
    onFrame: vi.fn<(frame: Frame) => void>(),
    onDisconnect: vi.fn<(error: Error | null) => void>(),
    onReplay: vi.fn<() => void>(),
    onUnauthorized: vi.fn<() => void>(),
    onDisabled: vi.fn<() => void>(),
  };
  const stop = startResumableStream<Frame>({ ...deps, ...overrides });
  const cursors = () => deps.open.mock.calls.map(([, lastEventId]) => lastEventId);
  return { ...deps, stop, cursors };
}

/** An `open` that answers each connect with the next step, then with empty streams. */
function script(...steps: (Error | AsyncIterable<Frame>)[]): Open {
  let next = 0;
  return () => {
    const step = steps[next++] ?? frames();
    return step instanceof Error ? Promise.reject(step) : Promise.resolve(step);
  };
}

const alwaysDown: Open = () => Promise.reject(new Error('network down'));

async function flush(ms = 0): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
  vi.useFakeTimers();
  // Pin the jitter to its midpoint: the delay of attempt n is exactly half its ceiling.
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('connect and consume', () => {
  it('awaits onConnect on each connect before it reads a frame', async () => {
    let land!: () => void;
    const landed = new Promise<void>((resolve) => (land = resolve));
    const onConnect = vi.fn(() => landed);
    const { onFrame, open } = start(script(frames({ text: 'a' })), { onConnect });

    await flush();
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(onFrame).not.toHaveBeenCalled();

    land();
    await flush();
    expect(onFrame).toHaveBeenCalledWith({ text: 'a' });

    await flush(750);
    expect(open).toHaveBeenCalledTimes(2);
    expect(onConnect).toHaveBeenCalledTimes(2);
  });

  it('resumes after the last id-bearing frame, a frame without an id leaving the cursor', async () => {
    const { cursors } = start(
      script(
        frames({ id: '1', text: 'a' }, { id: '2', text: 'b' }, { text: 'live only' }),
        new Error('network down'),
      ),
    );
    await flush();
    await flush(750);
    await flush(1500);
    expect(cursors()).toEqual([undefined, '2', '2']);
  });

  it('tells the host of an end by itself with null and of a failure with its error', async () => {
    const down = new Error('network down');
    const { onDisconnect } = start(script(frames(), down));
    await flush();
    expect(onDisconnect.mock.calls).toEqual([[null]]);
    await flush(750);
    expect(onDisconnect.mock.calls).toEqual([[null], [down]]);
  });

  it('reports a thrown value that is no Error as an Error holding its text', async () => {
    const onConnect = vi.fn<() => Promise<void>>().mockRejectedValue('plain text');
    const { onDisconnect } = start(script(), { onConnect });
    await flush();
    expect(onDisconnect).toHaveBeenCalledWith(new Error('plain text'));
  });
});

describe('backoff', () => {
  it('grows exponentially across failed connects', async () => {
    const { open } = start(alwaysDown);
    await flush(); // → 750
    expect(open).toHaveBeenCalledTimes(1);
    await flush(750); // → 1500
    expect(open).toHaveBeenCalledTimes(2);
    await flush(1500); // → 3000
    expect(open).toHaveBeenCalledTimes(3);
    await flush(2999);
    expect(open).toHaveBeenCalledTimes(3);
    await flush(1);
    expect(open).toHaveBeenCalledTimes(4);
  });

  it('grows across connections that open but drop before proving healthy', async () => {
    const { open } = start(script());
    await flush(); // → 750
    await flush(750); // → 1500
    await flush(1500); // → 3000
    expect(open).toHaveBeenCalledTimes(3);
    await flush(2999);
    expect(open).toHaveBeenCalledTimes(3);
    await flush(1);
    expect(open).toHaveBeenCalledTimes(4);
  });

  it('resets once a connection stayed open through the healthy window', async () => {
    const { open } = start(script(new Error('down'), new Error('down'), held(1500)));
    await flush(); // → 750
    await flush(750); // → 1500
    await flush(1500); // the third connection opens and holds
    expect(open).toHaveBeenCalledTimes(3);
    await flush(1500); // it ends healthy → 750, where a kept attempt would wait 3000
    expect(open).toHaveBeenCalledTimes(3);
    await flush(750);
    expect(open).toHaveBeenCalledTimes(4);
  });

  it('grows across connects that take longer than the healthy window to fail', async () => {
    const { open } = start(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      throw refusal(504);
    });
    await flush(2000); // refused → 750
    await flush(750 + 2000); // → 1500
    await flush(1500 + 2000); // → 3000
    expect(open).toHaveBeenCalledTimes(3);
    await flush(2999);
    expect(open).toHaveBeenCalledTimes(3);
    await flush(1);
    expect(open).toHaveBeenCalledTimes(4);
  });

  it('counts no time spent opening towards the healthy window', async () => {
    const { open } = start(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      return held(1499);
    });
    await flush(2000 + 1499); // dropped → 750
    await flush(750 + 2000 + 1499); // → 1500
    expect(open).toHaveBeenCalledTimes(2);
    await flush(1499);
    expect(open).toHaveBeenCalledTimes(2);
    await flush(1);
    expect(open).toHaveBeenCalledTimes(3);
  });

  it('caps the delay', async () => {
    const { open } = start(alwaysDown);
    await flush();
    for (const delay of [750, 1500, 3000, 6000, 12000]) await flush(delay);
    expect(open).toHaveBeenCalledTimes(6);
    await flush(14999); // half the 30000 cap, where the uncapped ceiling gives 24000
    expect(open).toHaveBeenCalledTimes(6);
    await flush(1);
    expect(open).toHaveBeenCalledTimes(7);
  });
});

describe('a refused cursor', () => {
  it.each([400, 409, 410])(
    '%i drops the cursor, replays and reconnects at once',
    async (status) => {
      const { cursors, onReplay, onDisconnect } = start(
        script(frames({ id: '1', text: 'a' }), refusal(status)),
      );
      await flush();
      expect(onDisconnect).toHaveBeenCalledTimes(1);

      await flush(750); // the refused connect, and with no wait the one that replays
      expect(cursors()).toEqual([undefined, '1', undefined]);
      expect(onReplay).toHaveBeenCalledTimes(1);
      // The refusal is not told as a failure: only the two ended streams are.
      expect(onDisconnect.mock.calls).toEqual([[null], [null]]);
    },
  );

  it('calls onReplay before the connect that replays', async () => {
    const order: string[] = [];
    const answers = script(frames({ id: '1', text: 'a' }), refusal(409));
    start(
      (signal, lastEventId) => {
        order.push(`open ${lastEventId ?? 'from the start'}`);
        return answers(signal, lastEventId);
      },
      { onReplay: () => order.push('replay') },
    );
    await flush();
    await flush(750);
    expect(order).toEqual(['open from the start', 'open 1', 'replay', 'open from the start']);
  });

  it.each([400, 409, 410])('%i to a connect with no cursor backs off', async (status) => {
    const error = refusal(status);
    const { open, onReplay, onDisconnect } = start(() => Promise.reject(error));
    await flush();
    expect(open).toHaveBeenCalledTimes(1);
    expect(onDisconnect).toHaveBeenCalledWith(error);
    await flush(749);
    expect(open).toHaveBeenCalledTimes(1);
    await flush(1);
    expect(open).toHaveBeenCalledTimes(2);
    expect(onReplay).not.toHaveBeenCalled();
  });

  it('keeps the cursor where the host’s own call answered the status after the open', async () => {
    const onConnect = vi.fn<() => Promise<void>>();
    onConnect.mockResolvedValue(undefined);
    onConnect.mockResolvedValueOnce(undefined).mockRejectedValueOnce(refusal(400));
    const { cursors, onReplay } = start(script(frames({ id: '1', text: 'a' })), { onConnect });
    await flush();
    await flush(750);
    await flush(1500);
    expect(cursors()).toEqual([undefined, '1', '1']);
    expect(onReplay).not.toHaveBeenCalled();
  });
});

describe('terminal answers', () => {
  it('stops on a 401 and hands off to onUnauthorized', async () => {
    const error = deadCredential();
    const { open, onDisconnect, onUnauthorized, onDisabled } = start(script(error));
    await flush(60000);
    expect(open).toHaveBeenCalledTimes(1);
    expect(onDisconnect.mock.calls).toEqual([[error]]);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onDisabled).not.toHaveBeenCalled();
  });

  it('stops on a 501 and tells the host the feature is off', async () => {
    const error = refusal(501);
    const { open, onDisconnect, onDisabled, onUnauthorized } = start(script(error));
    await flush(60000);
    expect(open).toHaveBeenCalledTimes(1);
    expect(onDisconnect.mock.calls).toEqual([[error]]);
    expect(onDisabled).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('stops on a -not-configured code whatever the status, a cursor sent or not', async () => {
    const { cursors, onDisabled, onReplay } = start(
      script(frames({ id: '1', text: 'a' }), refusal(400, 'events-not-configured')),
    );
    await flush(60000);
    expect(cursors()).toEqual([undefined, '1']);
    expect(onDisabled).toHaveBeenCalledTimes(1);
    expect(onReplay).not.toHaveBeenCalled();
  });
});

describe('stop', () => {
  it('aborts the signal and ends a wait for the next connect', async () => {
    const { open, stop } = start(alwaysDown);
    await flush();
    stop();
    expect(open.mock.calls[0]?.[0].aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    await flush(60000);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('calls nothing more when stopped while a connect is under way', async () => {
    let answer!: (stream: AsyncIterable<Frame>) => void;
    const pending = new Promise<AsyncIterable<Frame>>((resolve) => (answer = resolve));
    const { stop, onConnect, onDisconnect } = start(() => pending);
    stop();
    answer(frames({ text: 'a' }));
    await flush(60000);
    expect(onConnect).not.toHaveBeenCalled();
    expect(onDisconnect).not.toHaveBeenCalled();
  });

  it('delivers no frame after a stop between two frames', async () => {
    const onFrame = vi.fn(() => {
      stream.stop();
    });
    const stream = start(script(frames({ text: 'a' }, { text: 'b' })), { onFrame });
    await flush(60000);
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(stream.onDisconnect).not.toHaveBeenCalled();
    expect(stream.open).toHaveBeenCalledTimes(1);
  });

  it('makes no further connect when the host stops it on a disconnect', async () => {
    const onDisconnect = vi.fn(() => {
      stream.stop();
    });
    const stream = start(script(refusal(404)), { onDisconnect });
    await flush();
    expect(vi.getTimerCount()).toBe(0);
    await flush(60000);
    expect(stream.open).toHaveBeenCalledTimes(1);
  });
});

describe('a stop on the disconnect that ends the loop', () => {
  it.each([deadCredential(), refusal(501)])(
    'calls no terminal callback: $message',
    async (error) => {
      const onDisconnect = vi.fn(() => {
        stream.stop();
      });
      const stream = start(script(error), { onDisconnect });
      await flush();
      expect(onDisconnect).toHaveBeenCalledWith(error);
      expect(stream.onUnauthorized).not.toHaveBeenCalled();
      expect(stream.onDisabled).not.toHaveBeenCalled();
    },
  );
});

describe('a host callback that raises', () => {
  const raised = new Error('the host failed');
  const raise = () => {
    throw raised;
  };

  it('onConnect: reaches onDisconnect and the loop backs off', async () => {
    const { open, onDisconnect, onFrame } = start(script(frames({ text: 'a' })), {
      onConnect: raise,
    });
    await flush();
    expect(onDisconnect).toHaveBeenCalledWith(raised);
    expect(onFrame).not.toHaveBeenCalled();
    await flush(750);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('onFrame: reaches onDisconnect and the frame is asked for again', async () => {
    const { cursors, onDisconnect } = start(
      script(frames({ id: '1', text: 'a' }), frames({ id: '2', text: 'b' })),
      {
        onFrame: (frame) => {
          if (frame.id === '2') raise();
        },
      },
    );
    await flush();
    await flush(750);
    expect(onDisconnect).toHaveBeenLastCalledWith(raised);
    await flush(1500);
    expect(cursors()).toEqual([undefined, '1', '1']);
  });

  describe('outside a connection', () => {
    const unhandled = vi.fn<(reason: unknown) => void>();
    let runners: NodeJS.UnhandledRejectionListener[] = [];

    // The runner fails a test run on an unhandled rejection; here that rejection is the result.
    beforeEach(() => {
      unhandled.mockClear();
      runners = process.listeners('unhandledRejection');
      process.removeAllListeners('unhandledRejection');
      process.on('unhandledRejection', unhandled);
    });
    afterEach(() => {
      process.removeAllListeners('unhandledRejection');
      for (const listener of runners) process.on('unhandledRejection', listener);
    });

    /** Let the process report the rejections of the loop. */
    async function settle(): Promise<void> {
      await flush(60000);
      vi.useRealTimers();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    it('onDisconnect: surfaces and ends the loop', async () => {
      const { open } = start(alwaysDown, { onDisconnect: raise });
      await settle();
      expect(unhandled.mock.calls.map(([reason]) => reason)).toEqual([raised]);
      expect(open).toHaveBeenCalledTimes(1);
    });

    it('onReplay: surfaces and ends the loop', async () => {
      const { open } = start(script(frames({ id: '1', text: 'a' }), refusal(409)), {
        onReplay: raise,
      });
      await settle();
      expect(unhandled.mock.calls.map(([reason]) => reason)).toEqual([raised]);
      expect(open).toHaveBeenCalledTimes(2);
    });

    it('onUnauthorized: surfaces, the 401 already told', async () => {
      const error = deadCredential();
      const { open, onDisconnect } = start(script(error), { onUnauthorized: raise });
      await settle();
      expect(unhandled.mock.calls.map(([reason]) => reason)).toEqual([raised]);
      expect(onDisconnect.mock.calls).toEqual([[error]]);
      expect(open).toHaveBeenCalledTimes(1);
    });

    it('onDisabled: surfaces, the refusal already told', async () => {
      const error = refusal(501);
      const { open, onDisconnect } = start(script(error), { onDisabled: raise });
      await settle();
      expect(unhandled.mock.calls.map(([reason]) => reason)).toEqual([raised]);
      expect(onDisconnect.mock.calls).toEqual([[error]]);
      expect(open).toHaveBeenCalledTimes(1);
    });
  });
});
