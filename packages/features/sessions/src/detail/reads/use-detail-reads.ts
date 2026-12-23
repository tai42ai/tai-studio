/**
 * The reads a session's detail opens on, each made once as the detail opens and again as the
 * window regains focus. One call serves the whole screen: its parts take the reads they show.
 */
import type {
  AgentKindListing,
  AgentTemplateVersion,
  ApiClient,
  SandboxInfo,
  SessionDetail,
} from '@tai42/api-client';
import { agentVersionsQuery, type RefreshableRead, useApi } from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { agentKindsKey, connectionsKey, sandboxKey, sessionDetailKey } from '../../keys';

/** The caller's private connections and the shared ones, as the connections route lists them. */
export type ConnectionListing = Awaited<ReturnType<ApiClient['listConnections']>>;

export interface DetailReads {
  readonly session: UseQueryResult<SessionDetail>;
  readonly kinds: UseQueryResult<AgentKindListing>;
  readonly connections: UseQueryResult<ConnectionListing>;
  readonly sandbox: UseQueryResult<SandboxInfo>;
  /** The versions of the session's agent, read once the record names it. */
  readonly versions: UseQueryResult<AgentTemplateVersion[]>;
  /** All five, for the screen's one line of failed re-reads. */
  readonly refreshReads: readonly RefreshableRead[];
}

export function useDetailReads(sessionId: string): DetailReads {
  const api = useApi();
  const session = useQuery({
    queryKey: sessionDetailKey(sessionId),
    queryFn: ({ signal }) => api.getSession(sessionId, signal),
  });
  const kinds = useQuery({
    queryKey: agentKindsKey,
    queryFn: ({ signal }) => api.listAgentKinds(signal),
  });
  const connections = useQuery({
    queryKey: connectionsKey,
    queryFn: ({ signal }) => api.listConnections(signal),
  });
  const sandbox = useQuery({
    queryKey: sandboxKey,
    queryFn: ({ signal }) => api.getSandbox(signal),
  });
  const agent = session.data?.agent;
  const versions = useQuery({
    ...agentVersionsQuery(api, agent ?? ''),
    enabled: agent !== undefined,
  });
  return {
    session,
    kinds,
    connections,
    sandbox,
    versions,
    refreshReads: [session, kinds, connections, sandbox, versions],
  };
}
