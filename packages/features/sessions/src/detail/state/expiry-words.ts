/** Why a session expired, in words: the one wording of the cause on the detail. */
import type { schemas } from '@tai42/api-client';

const MINUTE_MS = 60_000;

/** Largest first, each with its length in minutes. */
const UNITS = [
  ['day', 1440],
  ['hour', 60],
] as const;

/** The largest unit that divides the length evenly: "2 days", "36 hours", "90 minutes". */
function lengthWords(from: string, to: string): string {
  const minutes = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / MINUTE_MS));
  const [unit, span] = UNITS.find(([, length]) => minutes % length === 0) ?? ['minute', 1];
  const count = minutes / span;
  return `${String(count)} ${unit}${count === 1 ? '' : 's'}`;
}

export interface Expiry {
  readonly cause: schemas.Session['expiry_cause'];
  readonly openedAt: string;
  readonly expiresAt: string;
}

/** The words of `cause`, with no full stop. */
export function expiryWords({ cause, openedAt, expiresAt }: Expiry): string {
  switch (cause) {
    case 'lifetime':
      return `the session reached its longest session of ${lengthWords(openedAt, expiresAt)}`;
    case 'kind_state':
      return "Its agent kind keeps a session's state only until then";
    case 'account_ended':
      return 'Your account was ended by an administrator';
  }
}
