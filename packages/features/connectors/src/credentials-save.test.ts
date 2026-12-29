/** How a save of client credentials tells its end, and what its caller is left with where the end raises. */
import { describe, expect, it, vi } from 'vitest';

import { tellCredentialsSaveEnd } from './credentials-save';

const SERVICE = 'Remote files';
const REFUSED = new Error('the server refused it');
const RAISED = new Error('the end raised');

describe('the end of a save', () => {
  it('is told of one that went through', async () => {
    const end = { onDone: vi.fn(), onFailed: vi.fn() };
    await tellCredentialsSaveEnd(end, SERVICE, Promise.resolve('saved'));
    expect(end.onDone).toHaveBeenCalledOnce();
    expect(end.onFailed).not.toHaveBeenCalled();
  });

  it('is told of one the server refused', async () => {
    const end = { onDone: vi.fn(), onFailed: vi.fn() };
    await tellCredentialsSaveEnd(end, SERVICE, Promise.reject(REFUSED));
    expect(end.onFailed).toHaveBeenCalledExactlyOnceWith({
      kind: 'credentials-refused',
      service: SERVICE,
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
    const told = tellCredentialsSaveEnd({ onDone: vi.fn(), onFailed: raise }, SERVICE, answer);
    await expect(told).rejects.toBe(RAISED);
    await expect(answer).rejects.toBe(REFUSED);
  });

  it('of a save that went through is not told of a refusal, its own error coming out', async () => {
    const onFailed = vi.fn();
    const answer = Promise.resolve('saved');
    const told = tellCredentialsSaveEnd({ onDone: raise, onFailed }, SERVICE, answer);
    await expect(told).rejects.toBe(RAISED);
    await expect(answer).resolves.toBe('saved');
    expect(onFailed).not.toHaveBeenCalled();
  });
});
