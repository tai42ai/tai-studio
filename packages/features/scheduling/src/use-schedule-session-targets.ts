/**
 * The schedule rows' session targets: the caller's sessions, read only while a schedule the
 * caller owns targets a session, each such row's target read against them, and the opening
 * read's failure; a failed re-read keeps the targets and is the screen's line's.
 */
import type { ScheduleListRow } from '@tai42/api-client';
import {
  callerSessionsQuery,
  type SessionTargets,
  sessionTargetsOf,
  targetsOwnSession,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

export function useScheduleSessionTargets(
  schedules: readonly ScheduleListRow[],
  owned: (schedule: ScheduleListRow) => boolean,
): SessionTargets<ScheduleListRow> {
  const api = useApi();
  const sessions = useQuery({
    ...callerSessionsQuery(api),
    enabled: schedules.some((schedule) => targetsOwnSession(schedule, owned)),
  });
  useRegisterRefreshableRead(sessions);
  return sessionTargetsOf(owned, sessions, Date.now());
}
