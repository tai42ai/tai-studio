/**
 * What an act on a connection or on the installed servers does to the screen's reads. An act
 * that changed a connection reads the connections list and that connection's record again; a
 * disconnect reads the list again and drops its purged record's read, which the server no
 * longer answers; a server added or removed reads the services, the connections list and the
 * installed rows again.
 */
import { installedMarketplacePluginsKey, readAgain } from '@tai42/studio-sdk';
import type { QueryClient } from '@tanstack/react-query';

import { connectionKey, CONNECTIONS_KEY, CONNECTORS_KEY } from './keys';

export function refreshConnection(queryClient: QueryClient, id: string): void {
  void readAgain(queryClient, CONNECTIONS_KEY);
  void readAgain(queryClient, connectionKey(id));
}

export function dropConnection(queryClient: QueryClient, id: string): void {
  queryClient.removeQueries({ queryKey: connectionKey(id) });
  void readAgain(queryClient, CONNECTIONS_KEY);
}

export function refreshServers(queryClient: QueryClient): void {
  void readAgain(queryClient, CONNECTORS_KEY);
  void readAgain(queryClient, CONNECTIONS_KEY);
  void readAgain(queryClient, installedMarketplacePluginsKey);
}
