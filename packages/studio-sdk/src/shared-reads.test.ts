import type { ApiClient } from '@tai42/api-client';
import { describe, expect, it, vi } from 'vitest';

import { principalsKey, storedFileIdsKey } from './query-keys';
import { principalsQuery, storedFileIdsQuery } from './shared-reads';

const signal = new AbortController().signal;

describe('principalsQuery', () => {
  it('reads the principals under the shared key, passing the signal on', async () => {
    const listPrincipals = vi.fn(() => Promise.resolve([]));
    const query = principalsQuery({ listPrincipals } as unknown as ApiClient);
    expect(query.queryKey).toBe(principalsKey);
    await expect(query.queryFn({ signal })).resolves.toEqual([]);
    expect(listPrincipals).toHaveBeenCalledWith(signal);
  });
});

describe('storedFileIdsQuery', () => {
  it("reads the stored files' ids under the shared key", async () => {
    const listStorageResources = vi.fn(() =>
      Promise.resolve({ resources: [{ id: 'skills/a.md' }, { id: 'notes/b.md' }] }),
    );
    const query = storedFileIdsQuery({ listStorageResources } as unknown as ApiClient);
    expect(query.queryKey).toBe(storedFileIdsKey);
    await expect(query.queryFn({ signal })).resolves.toEqual(['skills/a.md', 'notes/b.md']);
    expect(listStorageResources).toHaveBeenCalledWith(signal);
  });
});
