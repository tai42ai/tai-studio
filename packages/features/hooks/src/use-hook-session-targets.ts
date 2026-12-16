/**
 * The hook rows' session targets: the caller's sessions, read only while a hook the caller
 * owns targets a session, each such row's target read against them, and the opening read's
 * failure; a failed re-read keeps the targets and is the screen's line's.
 */
import type { HookParams } from '@tai42/api-client';
import {
  callerSessionsQuery,
  type SessionTargets,
  sessionTargetsOf,
  targetsOwnSession,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

export function useHookSessionTargets(
  hooks: readonly HookParams[],
  owned: (hook: HookParams) => boolean,
): SessionTargets<HookParams> {
  const api = useApi();
  const sessions = useQuery({
    ...callerSessionsQuery(api),
    enabled: hooks.some((hook) => targetsOwnSession(hook, owned)),
  });
  useRegisterRefreshableRead(sessions);
  return sessionTargetsOf(owned, sessions, Date.now());
}
