/**
 * The route rows' session targets: the caller's sessions, read only while a route the
 * caller owns targets a session, and each such row's target read against them.
 */
import type { ConversationRouteView } from '@tai42/api-client';
import { useApi } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

import { callerSessionsKey } from './keys';
import { type SessionTargetView, sessionTargetView } from './session-target';

/** A row's session target on a route the caller owns, once the sessions are read; else `null`. */
export type RouteSessionTarget = (route: ConversationRouteView) => SessionTargetView | null;

export function useRouteSessionTargets(
  routes: readonly ConversationRouteView[],
  owned: (route: ConversationRouteView) => boolean,
): RouteSessionTarget {
  const api = useApi();
  const targetsOwnSession = (route: ConversationRouteView): boolean =>
    route.target_kind === 'session' && owned(route);
  const sessions = useQuery({
    queryKey: callerSessionsKey,
    queryFn: ({ signal }) => api.listSessions(signal),
    enabled: routes.some(targetsOwnSession),
  });
  const now = Date.now();
  return (route) =>
    targetsOwnSession(route) && sessions.data !== undefined
      ? sessionTargetView(route.target_name, sessions.data.items, now)
      : null;
}
