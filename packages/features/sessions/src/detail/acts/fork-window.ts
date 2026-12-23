/** Until when an expired session can be forked, in the words both fork dialogs end on. */
import type { schemas } from '@tai42/api-client';
import { formatTimestamp } from '@tai42/studio-sdk';

const earlier = (a: string, b: string): string => (Date.parse(b) < Date.parse(a) ? b : a);

/** `null` in any state but `expired`. The server alone refuses a fork past the date. */
export function forkWindowLine({
  state,
  removal_at,
  kind_state_until,
}: Pick<schemas.Session, 'state' | 'removal_at' | 'kind_state_until'>): string | null {
  if (state !== 'expired') return null;
  const expired = 'This session has expired: it can be forked until';
  if (removal_at !== null) {
    const end = kind_state_until === null ? removal_at : earlier(removal_at, kind_state_until);
    return `${expired} ${formatTimestamp(end)}.`;
  }
  return kind_state_until === null
    ? `${expired} it is removed.`
    : `${expired} it is removed, and no later than ${formatTimestamp(kind_state_until)}.`;
}
