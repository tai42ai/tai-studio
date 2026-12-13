import type { ApiClient } from '@tai42/api-client';
import { describe, expect, it, vi } from 'vitest';

import { membersKey, principalsKey, storedFilesKey } from './query-keys';
import {
  principalsQuery,
  readAgainAfterPrincipalCreated,
  storedFileIds,
  storedFilesQuery,
} from './shared-reads';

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

describe('readAgainAfterPrincipalCreated', () => {
  /** A query client that records the key of every read it is asked to make again. */
  function queryClient() {
    const readAgainKeys: (readonly unknown[])[] = [];
    return {
      readAgainKeys,
      cancelQueries: () => Promise.resolve(),
      invalidateQueries: ({ queryKey }: { queryKey: readonly unknown[] }) => {
        readAgainKeys.push(queryKey);
        return Promise.resolve();
      },
    };
  }

  it('reads the principals listing again after a service principal is created', async () => {
    const client = queryClient();
    await readAgainAfterPrincipalCreated(client, { kind: 'service' });
    expect(client.readAgainKeys).toEqual([principalsKey]);
  });

  it('reads the principals listing and the directory again after a person is created', async () => {
    const client = queryClient();
    await readAgainAfterPrincipalCreated(client, { kind: 'human' });
    expect(client.readAgainKeys).toEqual([principalsKey, membersKey]);
  });
});
