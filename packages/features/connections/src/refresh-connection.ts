/**
 * What an act on a connection does to the screen's reads. An act that changed a connection
 * reads the connections list and that connection's record again; a disconnect reads the list
 * again and drops its purged record's read, which the server no longer answers. A read that
 * began before the act cannot carry the act's result, so it is abandoned and the key read again.
 */
import type { QueryClient, QueryKey } from '@tanstack/react-query';

import { connectionKey, CONNECTIONS_KEY } from './keys';

async function readAgain(queryClient: QueryClient, queryKey: QueryKey): Promise<void> {
  await queryClient.cancelQueries({ queryKey });
  await queryClient.invalidateQueries({ queryKey });
}

export function refreshConnection(queryClient: QueryClient, id: string): void {
  void readAgain(queryClient, CONNECTIONS_KEY);
  void readAgain(queryClient, connectionKey(id));
}

export function dropConnection(queryClient: QueryClient, id: string): void {
  queryClient.removeQueries({ queryKey: connectionKey(id) });
  void readAgain(queryClient, CONNECTIONS_KEY);
}
