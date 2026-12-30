/**
 * What an act on a connection does to the screen's reads. An act that changed a connection
 * reads the connections list, that connection's record and the open connector's detail, whose
 * tools a connection lists, again; a disconnect reads the list again, out of which its purged
 * record goes at once with that record's own read, which the server no longer answers.
 */
import type { ApiClient, ConnectionView } from '@tai42/api-client';
import { readAgain } from '@tai42/studio-sdk';
import type { QueryClient } from '@tanstack/react-query';

import { connectionKey, connectionsKey, connectorDetailsKey } from './keys';

type ConnectionsList = Awaited<ReturnType<ApiClient['listConnections']>>;

/** Replace the listed connections with what `change` makes of them, where they are read. */
function changeListed(
  queryClient: QueryClient,
  change: (items: ConnectionsList['items']) => ConnectionsList['items'],
): void {
  queryClient.setQueryData<ConnectionsList>(
    connectionsKey,
    (list) => list && { ...list, items: change(list.items) },
  );
}

/** Take what an act stored of a connection into its listed record, before it is read again. */
export function storeListed(
  queryClient: QueryClient,
  id: string,
  stored: Partial<ConnectionView>,
): void {
  changeListed(queryClient, (items) =>
    items.map((item) => (item.connection_id === id ? { ...item, ...stored } : item)),
  );
}

export function refreshConnection(queryClient: QueryClient, id: string): void {
  void readAgain(queryClient, connectionsKey);
  void readAgain(queryClient, connectionKey(id));
  void readAgain(queryClient, connectorDetailsKey);
}

export function dropConnection(queryClient: QueryClient, id: string): void {
  changeListed(queryClient, (items) => items.filter((item) => item.connection_id !== id));
  queryClient.removeQueries({ queryKey: connectionKey(id) });
  void readAgain(queryClient, connectionsKey);
}
