/**
 * Cross-feature reads: the key and the fetch of a read more than one feature makes, as the
 * options a TanStack query takes, so every feature fetches and caches it the same way, and
 * which of them a shared write changes. The SDK holds no query client; a feature passes these
 * to its own `useQuery`, and its query client to the read-again after a write.
 */
import type {
  ApiClient,
  Principal,
  StoredFileRow,
  TeamThingCursor,
  TeamThingPage,
} from '@tai42/api-client';

import type { TargetKind } from './components/target-fields';
import {
  agentsListKey,
  agentVersionsKey,
  callerSessionsKey,
  membersKey,
  myLimitsKey,
  myThingsKey,
  principalsKey,
  publicationKey,
  publicationsListKey,
  publishingKey,
  rolesKey,
  storedFilesKey,
  teamThingsKey,
  variablesKey,
} from './query-keys';
import { type QueryReads, readAgain } from './read-again';
import { type TargetedRecord, targetsOwnSession } from './session-target';

/** The agents the caller reads (`GET /api/agents`). */
export function agentsQuery(api: ApiClient) {
  return {
    queryKey: agentsListKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listAgents(signal),
  };
}

/** One agent's version history (`GET /api/agents/{name}/versions`), oldest first. */
export function agentVersionsQuery(api: ApiClient, name: string) {
  return {
    queryKey: agentVersionsKey(name),
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listAgentVersions(name, signal),
  };
}

/** The caller's limits in effect and its counts (`GET /api/me/limits`). */
export function myLimitsQuery(api: ApiClient) {
  return {
    queryKey: myLimitsKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.getMyLimits(signal),
  };
}

/** The caller's own sessions (`GET /api/sessions`). */
export function callerSessionsQuery(api: ApiClient) {
  return {
    queryKey: callerSessionsKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listSessions({}, signal),
  };
}

/** The agents an Agent target's picker offers, read only while the Agent kind is picked. */
export function agentPickerQuery(api: ApiClient, kind: TargetKind | undefined) {
  return { ...agentsQuery(api), enabled: kind === 'agent' };
}

/** The caller's sessions a Session target's picker offers, read only while the Session kind is picked. */
export function sessionPickerQuery(api: ApiClient, kind: TargetKind | undefined) {
  return { ...callerSessionsQuery(api), enabled: kind === 'session' };
}

/**
 * The caller's sessions a list's rows read their session targets against, read only while a
 * row the caller owns targets a session.
 */
export function ownSessionRowsQuery<R extends TargetedRecord>(
  api: ApiClient,
  rows: readonly R[],
  owned: (row: R) => boolean,
) {
  return {
    ...callerSessionsQuery(api),
    enabled: rows.some((row) => targetsOwnSession(row, owned)),
  };
}

/** The deployment's principals (`GET /api/auth/principals`, an administrator's read). */
export function principalsQuery(api: ApiClient) {
  return {
    queryKey: principalsKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listPrincipals(signal),
  };
}

/**
 * Read again what a landed principal create changes: the principals listing, and the directory
 * where the created principal is a person.
 */
export async function readAgainAfterPrincipalCreated(
  queryClient: QueryReads,
  created: Pick<Principal, 'kind'>,
): Promise<void> {
  await Promise.all([
    readAgain(queryClient, principalsKey),
    ...(created.kind === 'human' ? [readAgain(queryClient, membersKey)] : []),
  ]);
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
    }): Promise<TeamThingPage> =>
      api.listTeamThings(
        { owner: owners, after_kind: pageParam?.kind, after_name: pageParam?.name },
        signal,
      ),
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

/** The variables in the caller's reach (`GET /api/variables`). */
export function variablesQuery(api: ApiClient) {
  return {
    queryKey: variablesKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listVariables(signal),
  };
}

/** The publications the caller reads (`GET /api/publications`). */
export function publicationsQuery(api: ApiClient) {
  return {
    queryKey: publicationsListKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listPublications(signal),
  };
}

/** One publication with its live version and its settings (`GET /api/publications/{name}`). */
export function publicationQuery(api: ApiClient, name: string) {
  return {
    queryKey: publicationKey(name),
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.getPublication(name, signal),
  };
}

/** The publish domain in force and the page kinds (`GET /api/publishing`). */
export function publishingQuery(api: ApiClient) {
  return {
    queryKey: publishingKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.getPublishing(signal),
  };
}

/**
 * Read again what a landed write of the publication `name` changes: the publications' list, the
 * publication with the reads under it, and the caller's counts and own things, which a publish
 * under a new name adds to.
 */
export async function readAgainAfterPublicationWrite(
  queryClient: QueryReads,
  name: string,
): Promise<void> {
  await Promise.all(
    [publicationsListKey, publicationKey(name), myLimitsKey, myThingsKey].map((key) =>
      readAgain(queryClient, key),
    ),
  );
}

/** The stored files' ids, a `select` over {@link storedFilesQuery}. */
export const storedFileIds = (rows: readonly StoredFileRow[]): string[] =>
  rows.map((row) => row.id);
