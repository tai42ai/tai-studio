/**
 * What an act on a connection or on the installed servers does to the screen's reads,
 * whatever each read is doing when the act lands: on its first answer, or loaded and being
 * read again.
 */
import { installedMarketplacePluginsKey } from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import { QueryClient, type QueryKey, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it } from 'vitest';

import { connectionKey, CONNECTIONS_KEY, CONNECTORS_KEY } from './keys';
import { dropConnection, refreshConnection, refreshServers } from './refresh-connection';
import { readsDelivered } from './test-utils';

const BEFORE = 'before the act';
const AFTER = 'after the act';

const stops: (() => void)[] = [];

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

function makeQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

/**
 * A screen's read of `queryKey`. Each call takes what the server holds as it is made, and
 * answers it when the test calls its `answer`.
 */
function watchRead(queryClient: QueryClient, queryKey: QueryKey) {
  const server = { holds: BEFORE };
  const calls: { readonly signal: AbortSignal; readonly answer: () => Promise<void> }[] = [];
  const observer = new QueryObserver(queryClient, {
    queryKey,
    queryFn: ({ signal }) => {
      const loaded = server.holds;
      const response = deferred<string>();
      calls.push({
        signal,
        answer: () => {
          response.resolve(loaded);
          return readsDelivered();
        },
      });
      return response.promise;
    },
  });
  const errors: boolean[] = [];
  stops.push(
    observer.subscribe((result) => {
      errors.push(result.isError);
    }),
  );
  return {
    server,
    calls,
    data: () => observer.getCurrentResult().data,
    refetch: () => {
      void observer.refetch();
    },
    everFailed: () => errors.includes(true),
  };
}

describe.each([
  { read: "the connection's record", queryKey: connectionKey('conn-1') },
  { read: 'the connections list', queryKey: CONNECTIONS_KEY },
])('an act that changed a connection, on $read', ({ queryKey }) => {
  it('abandons its first read and reads again', async () => {
    const queryClient = makeQueryClient();
    const read = watchRead(queryClient, queryKey);
    expect(read.calls).toHaveLength(1);

    read.server.holds = AFTER;
    refreshConnection(queryClient, 'conn-1');
    await readsDelivered();
    expect(read.calls).toHaveLength(2);
    expect(read.calls[0]?.signal.aborted).toBe(true);

    await read.calls[1]?.answer();
    expect(read.data()).toBe(AFTER);

    await read.calls[0]?.answer();
    expect(read.data()).toBe(AFTER);
    expect(read.calls).toHaveLength(2);
    expect(read.everFailed()).toBe(false);
  });

  it('abandons its refetch in flight, keeping what is shown until the new answer', async () => {
    const queryClient = makeQueryClient();
    const read = watchRead(queryClient, queryKey);
    await read.calls[0]?.answer();
    read.refetch();
    expect(read.calls).toHaveLength(2);

    read.server.holds = AFTER;
    refreshConnection(queryClient, 'conn-1');
    await readsDelivered();
    expect(read.calls).toHaveLength(3);
    expect(read.calls[1]?.signal.aborted).toBe(true);
    expect(read.data()).toBe(BEFORE);

    await read.calls[2]?.answer();
    expect(read.data()).toBe(AFTER);
    expect(read.calls).toHaveLength(3);
    expect(read.everFailed()).toBe(false);
  });
});

describe('a disconnect', () => {
  it("drops the purged record's read, and abandons the list's first read and reads it again", async () => {
    const queryClient = makeQueryClient();
    const record = watchRead(queryClient, connectionKey('conn-1'));
    await record.calls[0]?.answer();
    const list = watchRead(queryClient, CONNECTIONS_KEY);
    expect(list.calls).toHaveLength(1);

    list.server.holds = AFTER;
    dropConnection(queryClient, 'conn-1');
    await readsDelivered();
    expect(queryClient.getQueryState(connectionKey('conn-1'))).toBeUndefined();
    expect(record.calls).toHaveLength(1);
    expect(list.calls).toHaveLength(2);
    expect(list.calls[0]?.signal.aborted).toBe(true);

    await list.calls[1]?.answer();
    await list.calls[0]?.answer();
    expect(list.data()).toBe(AFTER);
    expect(list.everFailed()).toBe(false);
  });
});

describe('a server added or removed', () => {
  it.each([
    { read: 'the services', queryKey: CONNECTORS_KEY },
    { read: 'the connections list', queryKey: CONNECTIONS_KEY },
    { read: 'the installed rows', queryKey: installedMarketplacePluginsKey },
  ])('reads $read again', async ({ queryKey }) => {
    const queryClient = makeQueryClient();
    const read = watchRead(queryClient, queryKey);
    await read.calls[0]?.answer();

    read.server.holds = AFTER;
    refreshServers(queryClient);
    await readsDelivered();
    expect(read.calls).toHaveLength(2);
    await read.calls[1]?.answer();
    expect(read.data()).toBe(AFTER);
  });
});
