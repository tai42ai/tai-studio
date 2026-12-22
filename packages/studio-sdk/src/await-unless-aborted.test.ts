import { describe, expect, it } from 'vitest';

import { awaitUnlessAborted } from './await-unless-aborted';

describe('awaitUnlessAborted', () => {
  const never = new Promise<never>(() => undefined);

  it('settles with the promise, with or without a signal', async () => {
    const { signal } = new AbortController();
    const failure = new Error('failed');

    await expect(awaitUnlessAborted(Promise.resolve('done'), undefined)).resolves.toBe('done');
    await expect(awaitUnlessAborted(Promise.resolve('done'), signal)).resolves.toBe('done');
    await expect(awaitUnlessAborted(Promise.reject(failure), signal)).rejects.toBe(failure);
  });

  it('rejects with the signal’s reason once it aborts, or where it already has', async () => {
    const controller = new AbortController();
    const reason = new Error('stopped');
    const waiting = awaitUnlessAborted(never, controller.signal);

    controller.abort(reason);

    await expect(waiting).rejects.toBe(reason);
    await expect(awaitUnlessAborted(never, controller.signal)).rejects.toBe(reason);
  });
});
