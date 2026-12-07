/** What an act that changed a connection refreshes: the connections list and that connection's record. */
import type { QueryClient } from '@tanstack/react-query';

import { connectionKey, CONNECTIONS_KEY } from './keys';

export function refreshConnection(queryClient: QueryClient, id: string): void {
  void queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
  void queryClient.invalidateQueries({ queryKey: connectionKey(id) });
}
