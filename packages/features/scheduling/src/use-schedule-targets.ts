/**
 * The reads the add-schedule dialog's agent and session pickers draw from, each under the
 * SDK's shared key and read only while its kind is picked: the agents the caller reads, and
 * the caller's sessions.
 */
import type { AgentListing, SessionListing } from '@tai42/api-client';
import { agentsQuery, callerSessionsQuery, type TargetKind, useApi } from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

export interface ScheduleTargetReads {
  readonly agents: UseQueryResult<AgentListing>;
  readonly sessions: UseQueryResult<SessionListing>;
}

export function useScheduleTargets(kind: TargetKind | undefined): ScheduleTargetReads {
  const api = useApi();
  const agents = useQuery({ ...agentsQuery(api), enabled: kind === 'agent' });
  const sessions = useQuery({ ...callerSessionsQuery(api), enabled: kind === 'session' });
  return { agents, sessions };
}
