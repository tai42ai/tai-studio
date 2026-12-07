/**
 * Cross-feature reads: the key and the fetch of a read more than one feature makes, as the
 * options a TanStack query takes, so every feature fetches and caches it the same way. The
 * SDK holds no query client; a feature passes these to its own `useQuery`.
 */
import type { ApiClient, StoredFileRow } from '@tai42/api-client';

import { principalsKey, storedFilesKey } from './query-keys';

/** The deployment's principals (`GET /api/auth/principals`, an administrator's read). */
export function principalsQuery(api: ApiClient) {
  return {
    queryKey: principalsKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listPrincipals(signal),
  };
}

/** The caller's stored files (`GET /api/storage/resources`), each with its owner and sharing. */
export function storedFilesQuery(api: ApiClient) {
  return {
    queryKey: storedFilesKey,
    queryFn: async ({ signal }: { readonly signal: AbortSignal }): Promise<StoredFileRow[]> =>
      (await api.listStorageResources(signal)).resources,
  };
}

/** The stored files' ids, a `select` over {@link storedFilesQuery}. */
export const storedFileIds = (rows: readonly StoredFileRow[]): string[] =>
  rows.map((row) => row.id);
