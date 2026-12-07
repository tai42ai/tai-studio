/**
 * What an act on a connection does to the screen's reads. An act that changed a connection
 * reads the connections list and that connection's record again; a disconnect reads the list
 * again and drops its purged record's read, which the server no longer answers.
 */
import { readAgain } from '@tai42/studio-sdk';
import type { QueryClient } from '@tanstack/react-query';

import { connectionKey, CONNECTIONS_KEY } from './keys';

export function refreshConnection(queryClient: QueryClient, id: string): void {
  void readAgain(queryClient, CONNECTIONS_KEY);
  void readAgain(queryClient, connectionKey(id));
}

export function dropConnection(queryClient: QueryClient, id: string): void {
  queryClient.removeQueries({ queryKey: connectionKey(id) });
  void readAgain(queryClient, CONNECTIONS_KEY);
}
