/**
 * A pending save's age as an operator reads it: "3 minutes ago" for an ISO instant. A value
 * that does not parse renders verbatim rather than collapsing into a placeholder that hides it.
 */
import { formatRelativeTime } from '@tai42/studio-sdk';

/** "3 minutes ago" / "now" for an ISO instant; `nowMs` is injectable so a render is deterministic. */
export function formatAge(iso: string, nowMs: number = Date.now()): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return formatRelativeTime(ms, nowMs);
}
