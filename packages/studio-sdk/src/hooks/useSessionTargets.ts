/**
 * A list's session targets: each owned row's read against the caller's sessions, and the
 * opening read's failure; the read is registered with the nearest refresh boundary, so a
 * failed re-read keeps the targets and is the screen's line.
 */
import {
  type RefreshableRead,
  useRegisterRefreshableRead,
} from '../components/failed-refresh-notice';
import {
  type CallerSessionsRead,
  type SessionTargets,
  sessionTargetsOf,
  type TargetedRecord,
} from '../session-target';
import { useNow } from './useNow';

/** The caller's-sessions read a list makes, as its query returns it. */
export type SessionsRead = CallerSessionsRead & RefreshableRead;

export function useSessionTargets<R extends TargetedRecord>(
  owned: (row: R) => boolean,
  sessions: SessionsRead,
): SessionTargets<R> {
  useRegisterRefreshableRead(sessions);
  return sessionTargetsOf(owned, sessions, useNow());
}
