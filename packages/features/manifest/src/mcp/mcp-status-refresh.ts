import { mcpStatusKey, useApi } from '@tai42/studio-sdk';
import { type QueryClient, useQuery } from '@tanstack/react-query';

/** The MCP status, one cached read for every part of the block that asks it. */
export function useMcpStatus() {
  const api = useApi();
  return useQuery({
    queryKey: mcpStatusKey,
    queryFn: ({ signal }) => api.getMcpStatus(signal),
  });
}

/** Refreshes the mounted status and the unbound roster, each read once: the status key
 *  is a prefix of the roster's, so one invalidation covers both. Both refresh because a
 *  re-attached or newly failed server moves between the two views. */
export async function invalidateMcpStatus(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: mcpStatusKey });
}
