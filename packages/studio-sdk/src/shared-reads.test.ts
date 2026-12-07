import type { ApiClient } from '@tai42/api-client';
import { describe, expect, it, vi } from 'vitest';

import { principalsKey, storedFilesKey } from './query-keys';
import { principalsQuery, storedFileIds, storedFilesQuery } from './shared-reads';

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

describe('storedFilesQuery', () => {
  it("reads the stored files' rows under the shared key, and their ids through the select", async () => {
    const rows = [
      { id: 'skills/a.md', owner: 'alice', shared_with: null, enabled: true },
      { id: 'notes/b.md', owner: 'alice', shared_with: '*', enabled: true },
    ];
    const listStorageResources = vi.fn(() => Promise.resolve({ resources: rows }));
    const query = storedFilesQuery({ listStorageResources } as unknown as ApiClient);
    expect(query.queryKey).toBe(storedFilesKey);
    const read = await query.queryFn({ signal });
    expect(read).toEqual(rows);
    expect(storedFileIds(read)).toEqual(['skills/a.md', 'notes/b.md']);
    expect(listStorageResources).toHaveBeenCalledWith(signal);
  });
});
