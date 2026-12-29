/**
 * Human-readable instant formatting for the worker fleet: a relative "3 minutes ago"
 * seen-since label and a full absolute rendering for the tooltip. A value that does
 * not parse renders verbatim rather than collapsing into a placeholder that hides bad
 * data.
 */
import { formatRelativeTime } from '@tai42/studio-sdk';

/** "3 minutes ago" / "now" for an ISO instant. `nowMs` is injectable so a render is
 * deterministic under test. */
export function formatRelativeInstant(iso: string, nowMs: number = Date.now()): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return formatRelativeTime(ms, nowMs);
}

/** The full local rendering of an ISO instant — the seen-since / last-op tooltip. */
export function formatAbsoluteInstant(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms).toLocaleString();
}
