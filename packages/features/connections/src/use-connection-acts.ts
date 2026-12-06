/**
 * The owner's acts on a listed connection — share with everyone, unshare, disconnect —
 * and who acts. Each act refreshes the connections the screen lists; a disconnect
 * drops its purged record's read, which the server no longer answers.
 */
import type { DisconnectResult } from '@tai42/api-client';
import { apiRoutes } from '@tai42/api-client';
import { useApi, useCanWrite, useCapabilities } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { connectionKey, CONNECTIONS_KEY } from './keys';
import type { Acting } from './services';

/** Who acts in this session (see {@link Acting}). */
export function useActing(): Acting {
  const { state } = useCapabilities();
  if (state.status !== 'ready') return { checked: true, principal: null };
  if (!state.projection.access_control_enabled) return { checked: false };
  return { checked: true, principal: state.projection.principal?.user_id ?? null };
}

/** Whether the session is an administrator: the share act is fenced. */
export function useIsConnectionsAdmin(): boolean {
  return useCanWrite(apiRoutes.post_api_connections_connection_id_share.path);
}

export function useConnectionActs() {
  const api = useApi();
  const queryClient = useQueryClient();
  const refresh = (id: string): void => {
    void queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
    void queryClient.invalidateQueries({ queryKey: connectionKey(id) });
  };
  const share = useMutation({
    mutationFn: (id: string) => api.shareConnection(id),
    onSuccess: (_record, id) => {
      refresh(id);
    },
  });
  const unshare = useMutation({
    mutationFn: (id: string) => api.unshareConnection(id),
    onSuccess: (_record, id) => {
      refresh(id);
    },
  });
  const disconnect = useMutation<DisconnectResult, Error, string>({
    mutationFn: (id: string) => api.disconnect(id),
    onSuccess: (_result, id) => {
      void queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      queryClient.removeQueries({ queryKey: connectionKey(id) });
    },
  });
  return { share, unshare, disconnect };
}
