/** TanStack Query keys for the sessions feature. */
import { agentVersionsKey, callerSessionsKey, type RouteSearch } from '@tai42/studio-sdk';

/** What narrows the sessions listing: the two filters of the screen's search. */
export type SessionsFilter = Pick<RouteSearch<'sessions'>, 'state' | 'agent'>;

/**
 * The sessions listing under a filter. It sits under the shared key of the caller's sessions, so
 * one read-again after a write reaches every listing.
 */
export function filteredSessionsKey({ state, agent }: SessionsFilter) {
  return [...callerSessionsKey, { state, agent }] as const;
}

/**
 * One version of an agent (`GET /api/agents/{name}/versions/{version}`), under the agent's
 * version history: what drops the history drops it too.
 */
export function agentVersionKey(name: string, version: number) {
  return [...agentVersionsKey(name), version] as const;
}

/** One session's record, its compute and its usage (`GET /api/sessions/{id}`). */
export function sessionDetailKey(id: string) {
  return ['sessions', 'detail', id] as const;
}

/** Every listing of a session's workspace; a directory's own adds its path. */
export function workspaceFilesKey(sessionId: string) {
  return ['sessions', 'files', sessionId] as const;
}

/** The caller's pending questions (`GET /api/interactions`), as one session's screen reads them. */
export function sessionQuestionsKey(sessionId: string) {
  return ['sessions', 'questions', sessionId] as const;
}

/** The installed agent kinds (`GET /api/agent-kinds`), under the key every screen reads them by. */
export const agentKindsKey = ['agents', 'kinds'] as const;

/** The caller's connections (`GET /api/connections`), under the key every screen reads them by. */
export const connectionsKey = ['connections'] as const;

/** The sandbox's resolved policy (`GET /api/sandbox`), under the key every screen reads it by. */
export const sandboxKey = ['sandbox'] as const;
