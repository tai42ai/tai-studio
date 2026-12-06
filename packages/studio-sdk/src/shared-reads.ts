/**
 * Cross-feature reads: the key and the fetch of a read more than one feature makes, as the
 * options a TanStack query takes, so every feature fetches and caches it the same way. The
 * SDK holds no query client; a feature passes these to its own `useQuery`.
 */
import type { ApiClient } from '@tai42/api-client';

import { principalsKey, storedFileIdsKey } from './query-keys';

/** The deployment's principals (`GET /api/auth/principals`, an administrator's read). */
export function principalsQuery(api: ApiClient) {
  return {
    queryKey: principalsKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listPrincipals(signal),
  };
}

/** The ids of the caller's stored files (`GET /api/storage/resources`). */
export function storedFileIdsQuery(api: ApiClient) {
  return {
    queryKey: storedFileIdsKey,
    queryFn: async ({ signal }: { readonly signal: AbortSignal }): Promise<string[]> =>
      (await api.listStorageResources(signal)).resources.map((row) => row.id),
  };
}
