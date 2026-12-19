/** How an act on a server tells its end, and what its caller is left with where the end raises. */
import { describe, expect, it, vi } from 'vitest';

import { installReceipt } from './test-utils';
import { type ServerActFailure, tellServerActEnd } from './use-server-act';

const CREDENTIALS = { act: 'client credentials', service: 'Remote files' } as const;
const REFUSED = new Error('the server refused it');
const RAISED = new Error('the end raised');

const SHORT: ServerActFailure = {
  kind: 'reload-short',
  act: 'add server',
  service: 'Remote files',
  reload: installReceipt().reload,
};

function makeEnd() {
  return { onDone: vi.fn(), onFailed: vi.fn() };
}

describe('the end of an act on a server', () => {
  it('is told of one that went through', async () => {
    const end = makeEnd();
    await tellServerActEnd(end, CREDENTIALS, Promise.resolve('saved'));
    expect(end.onDone).toHaveBeenCalledOnce();
    expect(end.onFailed).not.toHaveBeenCalled();
  });

  it('is told what one that went through still leaves to say', async () => {
    const end = makeEnd();
    await tellServerActEnd(end, CREDENTIALS, Promise.resolve('added'), () => SHORT);
    expect(end.onFailed).toHaveBeenCalledExactlyOnceWith(SHORT);
    expect(end.onDone).not.toHaveBeenCalled();
  });

  it('is told of one the server refused', async () => {
    const end = makeEnd();
    await tellServerActEnd(end, CREDENTIALS, Promise.reject(REFUSED));
    expect(end.onFailed).toHaveBeenCalledExactlyOnceWith({
      kind: 'refused',
      ...CREDENTIALS,
      error: REFUSED,
    });
    expect(end.onDone).not.toHaveBeenCalled();
  });
});

describe('an end that raises', () => {
  const raise = (): never => {
    throw RAISED;
  };

  it("leaves the caller the server's refusal, its own error coming out", async () => {
    const answer = Promise.reject(REFUSED);
    const told = tellServerActEnd({ onDone: vi.fn(), onFailed: raise }, CREDENTIALS, answer);
    await expect(told).rejects.toBe(RAISED);
    await expect(answer).rejects.toBe(REFUSED);
  });

  it('of an act that went through is not told of a refusal, its own error coming out', async () => {
    const onFailed = vi.fn();
    const answer = Promise.resolve('saved');
    const told = tellServerActEnd({ onDone: raise, onFailed }, CREDENTIALS, answer);
    await expect(told).rejects.toBe(RAISED);
    await expect(answer).resolves.toBe('saved');
    expect(onFailed).not.toHaveBeenCalled();
  });
});
