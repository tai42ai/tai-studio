/**
 * Cross-feature reads: the key and the fetch of a read more than one feature makes, as the
 * options a TanStack query takes, so every feature fetches and caches it the same way. The
 * SDK holds no query client; a feature passes these to its own `useQuery`.
 */
import type { ApiClient, StoredFileRow, TeamThingCursor, TeamThingPage } from '@tai42/api-client';

import { membersKey, principalsKey, rolesKey, storedFilesKey, teamThingsKey } from './query-keys';

/** The deployment's principals (`GET /api/auth/principals`, an administrator's read). */
export function principalsQuery(api: ApiClient) {
  return {
    queryKey: principalsKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listPrincipals(signal),
  };
}

/** The directory of every person (`GET /api/auth/members`, an administrator's read). */
export function membersQuery(api: ApiClient) {
  return {
    queryKey: membersKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listMembers(signal),
  };
}

/** The deployment's roles (`GET /api/auth/roles`, an administrator's read). */
export function rolesQuery(api: ApiClient) {
  return {
    queryKey: rolesKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listRoles(signal),
  };
}

/**
 * The team-things view over `owners` (`GET /api/ownership/team-things`), as the options an
 * infinite query takes: one page at a time, the next while the server answers a `next`, the
 * view dropped from the cache once its dialog closes.
 */
export function teamThingsQuery(api: ApiClient, owners: readonly string[]) {
  return {
    queryKey: teamThingsKey(owners),
    queryFn: ({
      pageParam,
      signal,
    }: {
      readonly pageParam: TeamThingCursor | null;
      readonly signal: AbortSignal;
    }): Promise<TeamThingPage> => api.listTeamThings(owners, pageParam, signal),
    initialPageParam: null as TeamThingCursor | null,
    getNextPageParam: (page: TeamThingPage): TeamThingCursor | undefined => page.next ?? undefined,
    gcTime: 0,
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
