/**
 * The route rows' session targets: the caller's sessions, read only while a route the
 * caller owns targets a session, each such row's target read against them, and the
 * opening read's failure; a failed re-read keeps the targets and is the screen's line's.
 */
import type { ConversationRouteView } from '@tai42/api-client';
import { useApi, useRegisterRefreshableRead } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

import { callerSessionsKey } from './keys';
import { type SessionTargetView, sessionTargetView } from './session-target';

/** A row's session target on a route the caller owns, once the sessions are read; else `null`. */
export type RouteSessionTarget = (route: ConversationRouteView) => SessionTargetView | null;

export interface RouteSessionTargets {
  readonly targetOf: RouteSessionTarget;
  /** The sessions read's opening failure and its retry; `null` while it has not failed so. */
  readonly failure: { readonly error: unknown; readonly retry: () => void } | null;
}

export function useRouteSessionTargets(
  routes: readonly ConversationRouteView[],
  owned: (route: ConversationRouteView) => boolean,
): RouteSessionTargets {
  const api = useApi();
  const targetsOwnSession = (route: ConversationRouteView): boolean =>
    route.target_kind === 'session' && owned(route);
  const sessions = useQuery({
    queryKey: callerSessionsKey,
    queryFn: ({ signal }) => api.listSessions(signal),
    enabled: routes.some(targetsOwnSession),
  });
  useRegisterRefreshableRead(sessions);
  const now = Date.now();
  return {
    targetOf: (route) =>
      targetsOwnSession(route) && sessions.data !== undefined
        ? sessionTargetView(route, sessions.data.items, now)
        : null,
    failure: sessions.isLoadingError
      ? {
          error: sessions.error,
          retry: () => {
            void sessions.refetch();
          },
        }
      : null,
  };
}
