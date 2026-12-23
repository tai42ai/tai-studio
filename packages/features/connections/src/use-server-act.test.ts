/** How an act on a server tells its end, and what its caller is left with where the end raises. */
import { describe, expect, it, vi } from 'vitest';

import type { ReloadShort } from './reload-outcome';
import { installReceipt } from './test-utils';
import { tellServerActEnd } from './use-server-act';

const CREDENTIALS = { act: 'client credentials', service: 'Remote files' } as const;
const REFUSED = new Error('the server refused it');
const RAISED = new Error('the end raised');

const SHORT: ReloadShort = {
  kind: 'reload-short',
  act: 'add server',
  service: 'Remote files',
  reload: installReceipt().reload,
};

function makeEnds() {
  return { act: { onDone: vi.fn(), onFailed: vi.fn() }, reload: { onFailed: vi.fn() } };
}

describe('the end of an act on a server', () => {
  it('is told of one that went through', async () => {
    const ends = makeEnds();
    await tellServerActEnd(ends, CREDENTIALS, Promise.resolve('saved'));
    expect(ends.act.onDone).toHaveBeenCalledOnce();
    expect(ends.act.onFailed).not.toHaveBeenCalled();
    expect(ends.reload.onFailed).not.toHaveBeenCalled();
  });

  it('is told what one that went through still leaves to say', async () => {
    const ends = makeEnds();
    await tellServerActEnd(ends, CREDENTIALS, Promise.resolve('added'), () => SHORT);
    expect(ends.act.onDone).toHaveBeenCalledOnce();
    expect(ends.reload.onFailed).toHaveBeenCalledExactlyOnceWith(SHORT);
    expect(ends.act.onFailed).not.toHaveBeenCalled();
  });

  it('is told of one the server refused', async () => {
    const ends = makeEnds();
    await tellServerActEnd(ends, CREDENTIALS, Promise.reject(REFUSED));
    expect(ends.act.onFailed).toHaveBeenCalledExactlyOnceWith({
      kind: 'server-refused',
      ...CREDENTIALS,
      error: REFUSED,
    });
    expect(ends.act.onDone).not.toHaveBeenCalled();
    expect(ends.reload.onFailed).not.toHaveBeenCalled();
  });
});

describe('an end that raises', () => {
  const raise = (): never => {
    throw RAISED;
  };

  it("leaves the caller the server's refusal, its own error coming out", async () => {
    const answer = Promise.reject(REFUSED);
    const told = tellServerActEnd(
      { ...makeEnds(), act: { onDone: vi.fn(), onFailed: raise } },
      CREDENTIALS,
      answer,
    );
    await expect(told).rejects.toBe(RAISED);
    await expect(answer).rejects.toBe(REFUSED);
  });

  it('of an act that went through is not told of a refusal, its own error coming out', async () => {
    const onFailed = vi.fn();
    const answer = Promise.resolve('saved');
    const told = tellServerActEnd(
      { ...makeEnds(), act: { onDone: raise, onFailed } },
      CREDENTIALS,
      answer,
    );
    await expect(told).rejects.toBe(RAISED);
    await expect(answer).resolves.toBe('saved');
    expect(onFailed).not.toHaveBeenCalled();
  });

  it("of a reload that fell short raises after the act's end was told", async () => {
    const { act } = makeEnds();
    const answer = Promise.resolve('added');
    const told = tellServerActEnd(
      { act, reload: { onFailed: raise } },
      CREDENTIALS,
      answer,
      () => SHORT,
    );
    await expect(told).rejects.toBe(RAISED);
    expect(act.onDone).toHaveBeenCalledOnce();
    await expect(answer).resolves.toBe('added');
  });
});
