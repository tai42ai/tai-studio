import type { RouteSearch } from './types';

/** The `agents` search that opens one session's page: the Sessions tab with that session. */
export function sessionSearch(session: string): RouteSearch<'agents'> {
  return { tab: 'sessions', session };
}
