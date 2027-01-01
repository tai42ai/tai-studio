import type { ApiClient } from '@tai42/api-client';
import { describe, expect, it, vi } from 'vitest';

import {
  agentsListKey,
  agentVersionsKey,
  callerSessionsKey,
  membersKey,
  myLimitsKey,
  myThingsKey,
  principalsKey,
  publicationKey,
  publicationsListKey,
  publishingKey,
  storedFilesKey,
  variablesKey,
} from './query-keys';
import type { TargetedRecord } from './session-target';
import {
  agentPickerQuery,
  agentVersionsQuery,
  myLimitsQuery,
  ownSessionRowsQuery,
  principalsQuery,
  publicationQuery,
  publicationsQuery,
  publishingQuery,
  readAgainAfterPrincipalCreated,
  readAgainAfterPublicationWrite,
  sessionPickerQuery,
  storedFileIds,
  storedFilesQuery,
  teamThingsQuery,
  variablesQuery,
} from './shared-reads';

const signal = new AbortController().signal;

describe('agentPickerQuery', () => {
  it('reads the agents under the shared key only while the Agent kind is picked', () => {
    const api = {} as ApiClient;
    expect(agentPickerQuery(api, 'agent')).toMatchObject({
      queryKey: agentsListKey,
      enabled: true,
    });
    expect(agentPickerQuery(api, 'session').enabled).toBe(false);
    expect(agentPickerQuery(api, undefined).enabled).toBe(false);
  });
});

describe('agentVersionsQuery', () => {
  it("reads one agent's versions under its own shared key, passing the signal on", async () => {
    const listAgentVersions = vi.fn(() => Promise.resolve([]));
    const query = agentVersionsQuery({ listAgentVersions } as unknown as ApiClient, 'writer');
    expect(query.queryKey).toEqual(agentVersionsKey('writer'));
    expect(query.queryKey).not.toEqual(agentVersionsKey('reader'));
    await expect(query.queryFn({ signal })).resolves.toEqual([]);
    expect(listAgentVersions).toHaveBeenCalledWith('writer', signal);
  });
});

describe('myLimitsQuery', () => {
  it("reads the caller's limits under the shared key, passing the signal on", async () => {
    const getMyLimits = vi.fn(() => Promise.resolve({}));
    const query = myLimitsQuery({ getMyLimits } as unknown as ApiClient);
    expect(query.queryKey).toBe(myLimitsKey);
    await query.queryFn({ signal });
    expect(getMyLimits).toHaveBeenCalledWith(signal);
  });
});

describe('variablesQuery', () => {
  it("reads the variables in the caller's reach under the shared key, passing the signal on", async () => {
    const listVariables = vi.fn(() => Promise.resolve({ items: [] }));
    const query = variablesQuery({ listVariables } as unknown as ApiClient);
    expect(query.queryKey).toBe(variablesKey);
    await query.queryFn({ signal });
    expect(listVariables).toHaveBeenCalledWith(signal);
  });
});

describe('sessionPickerQuery', () => {
  it("reads the caller's sessions under the shared key only while the Session kind is picked", () => {
    const api = {} as ApiClient;
    expect(sessionPickerQuery(api, 'session')).toMatchObject({
      queryKey: callerSessionsKey,
      enabled: true,
    });
    expect(sessionPickerQuery(api, 'agent').enabled).toBe(false);
    expect(sessionPickerQuery(api, undefined).enabled).toBe(false);
  });
});

describe('ownSessionRowsQuery', () => {
  const row = (overrides: Partial<TargetedRecord> = {}): TargetedRecord => ({
    target_kind: 'session',
    target_name: 'ses-1',
    owner: 'u-test',
    ...overrides,
  });
  const ownedByCaller = (candidate: TargetedRecord): boolean => candidate.owner === 'u-test';

  it("reads the caller's sessions under the shared key while a row the caller owns targets a session", () => {
    const query = ownSessionRowsQuery(
      {} as ApiClient,
      [row({ target_kind: 'tool' }), row()],
      ownedByCaller,
    );
    expect(query).toMatchObject({ queryKey: callerSessionsKey, enabled: true });
  });

  it('reads nothing while no owned row targets a session', () => {
    const rows = [
      row({ owner: 'u-other' }),
      row({ target_kind: 'agent', target_name: 'assistant' }),
    ];
    expect(ownSessionRowsQuery({} as ApiClient, rows, ownedByCaller).enabled).toBe(false);
  });
});

describe('principalsQuery', () => {
  it('reads the principals under the shared key, passing the signal on', async () => {
    const listPrincipals = vi.fn(() => Promise.resolve([]));
    const query = principalsQuery({ listPrincipals } as unknown as ApiClient);
    expect(query.queryKey).toBe(principalsKey);
    await expect(query.queryFn({ signal })).resolves.toEqual([]);
    expect(listPrincipals).toHaveBeenCalledWith(signal);
  });
});

describe('the publications’ reads', () => {
  it('reads the list, one publication and the publishing facts under their shared keys', async () => {
    const api = {
      listPublications: vi.fn(() => Promise.resolve({ items: [] })),
      getPublication: vi.fn(() => Promise.resolve({})),
      getPublishing: vi.fn(() => Promise.resolve({})),
    };
    const client = api as unknown as ApiClient;
    expect(publicationsQuery(client).queryKey).toBe(publicationsListKey);
    expect(publicationQuery(client, 'notes').queryKey).toEqual(publicationKey('notes'));
    expect(publishingQuery(client).queryKey).toBe(publishingKey);
    await publicationsQuery(client).queryFn({ signal });
    await publicationQuery(client, 'notes').queryFn({ signal });
    await publishingQuery(client).queryFn({ signal });
    expect(api.listPublications).toHaveBeenCalledWith(signal);
    expect(api.getPublication).toHaveBeenCalledWith('notes', signal);
    expect(api.getPublishing).toHaveBeenCalledWith(signal);
  });

  it("reads again the list, the publication, the caller's counts and own things after a write", async () => {
    const queryClient = {
      cancelQueries: vi.fn(() => Promise.resolve()),
      invalidateQueries: vi.fn((_filters: { queryKey: readonly unknown[] }) => Promise.resolve()),
    };
    await readAgainAfterPublicationWrite(queryClient, 'notes');
    expect(queryClient.invalidateQueries.mock.calls.map(([filters]) => filters.queryKey)).toEqual([
      publicationsListKey,
      publicationKey('notes'),
      myLimitsKey,
      myThingsKey,
    ]);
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

describe('teamThingsQuery', () => {
  it("reads the first page without a cursor and the next from the page's `next`", async () => {
    const next = { kind: 'presets', name: 'digest' };
    const listTeamThings = vi.fn().mockResolvedValue({ items: [], next });
    const query = teamThingsQuery({ listTeamThings } as unknown as ApiClient, ['p-1', 'p-2']);

    const first = await query.queryFn({ pageParam: query.initialPageParam, signal });
    expect(listTeamThings).toHaveBeenLastCalledWith({ owner: ['p-1', 'p-2'] }, signal);

    const cursor = query.getNextPageParam(first);
    expect(cursor).toEqual(next);
    await query.queryFn({ pageParam: cursor ?? null, signal });
    expect(listTeamThings).toHaveBeenLastCalledWith(
      { owner: ['p-1', 'p-2'], after_kind: 'presets', after_name: 'digest' },
      signal,
    );
    expect(query.getNextPageParam({ items: [], next: null })).toBeUndefined();
  });
});
