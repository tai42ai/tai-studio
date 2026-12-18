/**
 * The sessions feature's own reads, as the options a TanStack query takes, and which reads an
 * open or a close of a session changes.
 */
import type { ApiClient } from '@tai42/api-client';
import {
  callerSessionsKey,
  callerSessionsQuery,
  myLimitsKey,
  type QueryReads,
  readAgain,
} from '@tai42/studio-sdk';

import { agentVersionKey, filteredSessionsKey, type SessionsFilter } from './keys';

interface ReadContext {
  readonly signal: AbortSignal;
}

/** The caller's sessions the filter admits; with none, the read every feature shares. */
export function sessionsQuery(
  api: ApiClient,
  filter: SessionsFilter,
): {
  readonly queryKey: readonly unknown[];
  readonly queryFn: (context: ReadContext) => ReturnType<ApiClient['listSessions']>;
} {
  const { state, agent } = filter;
  if (state === undefined && agent === undefined) return callerSessionsQuery(api);
  return {
    queryKey: filteredSessionsKey(filter),
    queryFn: ({ signal }: ReadContext) => api.listSessions({ state, agent }, signal),
  };
}

/** One version of an agent: the document a session of that version runs on. */
export function agentVersionQuery(api: ApiClient, name: string, version: number) {
  return {
    queryKey: agentVersionKey(name, version),
    queryFn: ({ signal }: ReadContext) => api.getAgentVersion(name, version, signal),
  };
}

/** Read again what an open or a close changes: every sessions listing and the caller's counts. */
export async function readAgainAfterSessionWrite(queryClient: QueryReads): Promise<void> {
  await Promise.all([
    readAgain(queryClient, callerSessionsKey),
    readAgain(queryClient, myLimitsKey),
  ]);
}
