/** The sessions feature's reads: what each asks, under which key, and what a write reads again. */
import type { ApiClient } from '@tai42/api-client';
import { agentVersionsKey, callerSessionsKey, myLimitsKey } from '@tai42/studio-sdk';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

import { agentVersionQuery, readAgainAfterSessionWrite, sessionsQuery } from './session-reads';

const { signal } = new AbortController();

describe('sessionsQuery', () => {
  it('is the read every feature shares while no filter is set', () => {
    expect(sessionsQuery({} as ApiClient, {}).queryKey).toBe(callerSessionsKey);
  });

  it('sends the filter to the server, each under its own key', async () => {
    const listSessions = vi.fn(() => Promise.resolve({ items: [], total: 0 }));
    const api = { listSessions } as unknown as ApiClient;
    const query = sessionsQuery(api, { state: 'idle', agent: 'writer' });
    await query.queryFn({ signal });
    expect(listSessions).toHaveBeenCalledWith({ state: 'idle', agent: 'writer' }, signal);
    const keys = [{}, { state: 'idle' }, { agent: 'idle' }, { state: 'idle', agent: 'writer' }].map(
      (filter) => JSON.stringify(sessionsQuery(api, filter as { agent?: string }).queryKey),
    );
    expect(new Set(keys).size).toBe(4);
  });
});

describe('agentVersionQuery', () => {
  it("reads one version under the agent's version history", async () => {
    const getAgentVersion = vi.fn(() => Promise.resolve({}));
    const query = agentVersionQuery({ getAgentVersion } as unknown as ApiClient, 'writer', 2);
    await query.queryFn({ signal });
    expect(getAgentVersion).toHaveBeenCalledWith('writer', 2, signal);
    expect(query.queryKey).toEqual([...agentVersionsKey('writer'), 2]);
  });
});

describe('readAgainAfterSessionWrite', () => {
  it("makes every sessions listing and the caller's counts stale, and nothing else", async () => {
    const queryClient = new QueryClient();
    const api = {} as ApiClient;
    const filtered = sessionsQuery(api, { state: 'idle' }).queryKey;
    for (const key of [callerSessionsKey, filtered, myLimitsKey, agentVersionsKey('writer')]) {
      queryClient.setQueryData(key, {});
    }
    await readAgainAfterSessionWrite(queryClient);
    const stale = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated;
    expect(stale(callerSessionsKey)).toBe(true);
    expect(stale(filtered)).toBe(true);
    expect(stale(myLimitsKey)).toBe(true);
    expect(stale(agentVersionsKey('writer'))).toBe(false);
  });
});
