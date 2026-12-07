/** `readAgain` over the real query client: what each state of the key's read becomes. */
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { readAgain } from './read-again';

const KEY = ['record'] as const;

interface HeldRead {
  readonly signal: AbortSignal;
  answer(value: string): void;
  fail(): void;
}

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

/** An observed key whose every read is held until the test settles it. */
function observe() {
  const onError = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.getQueryCache().config.onError = onError;
  const reads: HeldRead[] = [];
  const observer = new QueryObserver(queryClient, {
    queryKey: KEY,
    queryFn: ({ signal }) =>
      new Promise<string>((resolve, reject) => {
        reads.push({
          signal,
          answer: resolve,
          fail: () => {
            reject(new Error('read failed'));
          },
        });
      }),
  });
  cleanups.push(
    observer.subscribe(() => undefined),
    () => {
      queryClient.clear();
    },
  );
  const read = (index: number): HeldRead => {
    const held = reads[index];
    if (held === undefined) throw new Error(`read ${String(index)} was never made`);
    return held;
  };
  return { queryClient, observer, reads, read, onError };
}

describe('readAgain', () => {
  it('abandons a first read in flight and shows the new answer alone', async () => {
    const { queryClient, observer, reads, read, onError } = observe();

    const done = readAgain(queryClient, KEY);
    expect(read(0).signal.aborted).toBe(true);
    expect(observer.getCurrentResult().status).toBe('pending');
    read(1).answer('after');
    await done;
    read(0).answer('before');
    await Promise.resolve();

    expect(observer.getCurrentResult().data).toBe('after');
    expect(reads).toHaveLength(2);
    expect(onError).not.toHaveBeenCalled();
  });

  it('keeps the data it holds while it reads again, a refetch in flight abandoned', async () => {
    const { queryClient, observer, read, reads } = observe();
    read(0).answer('held');
    await vi.waitFor(() => {
      expect(observer.getCurrentResult().data).toBe('held');
    });
    void observer.refetch();

    const done = readAgain(queryClient, KEY);
    expect(read(1).signal.aborted).toBe(true);
    expect(observer.getCurrentResult().data).toBe('held');
    read(2).answer('after');
    await done;

    expect(observer.getCurrentResult().data).toBe('after');
    expect(reads).toHaveLength(3);
  });

  it.each([
    ['a key with no data', false],
    ['a loaded key', true],
  ])('settles a replaced call with the read that replaced it, on %s', async (_, loaded) => {
    const { queryClient, observer, read } = observe();
    if (loaded) {
      read(0).answer('held');
      await vi.waitFor(() => {
        expect(observer.getCurrentResult().data).toBe('held');
      });
    }

    const settled = vi.fn();
    const first = readAgain(queryClient, KEY, { throwOnError: true });
    first.then(settled, settled);
    const second = readAgain(queryClient, KEY, { throwOnError: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).not.toHaveBeenCalled();

    read(2).fail();
    await expect(first).rejects.toThrow('read failed');
    await expect(second).rejects.toThrow('read failed');
  });

  it('resolves on a failed read unless told to throw, the failure on the query', async () => {
    const { queryClient, observer, read } = observe();

    const done = readAgain(queryClient, KEY);
    read(1).fail();
    await done;

    expect(observer.getCurrentResult().error).toEqual(new Error('read failed'));
  });
});
