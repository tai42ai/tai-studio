/**
 * Display formatters for the conversation monitor. The wire carries FLOAT EPOCH
 * SECONDS (not ISO strings), so every timestamp on screen goes through these:
 * a relative label for scanning a list, and the absolute local rendering as the
 * title beside it. A non-finite value is shown verbatim rather than swallowed
 * into a placeholder that hides bad data.
 */
import { formatRelativeTime } from '@tai42/studio-sdk';

/** Shown where a value is genuinely absent (an unanswered exchange, no address). */
export const EMPTY_PLACEHOLDER = '—';

/**
 * "3 minutes ago" / "in 2 hours" / "now" for an epoch-seconds instant. `nowMs`
 * is injectable so a render is deterministic under test.
 */
export function formatRelativeEpoch(seconds: number, nowMs: number = Date.now()): string {
  if (!Number.isFinite(seconds)) return String(seconds);
  return formatRelativeTime(seconds * 1000, nowMs);
}

/**
 * Pinned to `en`, unlike the relative label above: the nouns handed to
 * {@link countOf} are English literals written in the calling component, so the
 * category must be chosen by English's rules whatever locale the browser runs in.
 */
const PLURAL = new Intl.PluralRules('en');

/**
 * "1 thread" / "2 threads" — a count with its noun agreeing. Announcements are
 * SPOKEN, where a mismatched noun is heard rather than skimmed past.
 */
export function countOf(count: number, singular: string, plural: string): string {
  return `${String(count)} ${PLURAL.select(count) === 'one' ? singular : plural}`;
}

/** The full local rendering of an epoch-seconds instant — the relative label's title. */
export function formatAbsoluteEpoch(seconds: number): string {
  if (!Number.isFinite(seconds)) return String(seconds);
  return new Date(seconds * 1000).toLocaleString();
}
