/** Counts every unit: a rounded count worded by the calendar ("yesterday") can name a wrong day. */
const COUNTED = new Intl.RelativeTimeFormat(undefined, { numeric: 'always' });
/** Words the zero gap, which a counted format reads as "in 0 seconds". */
const WORDED = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/** Largest-first, in milliseconds: the first unit whose span the gap reaches is the one used. */
const UNITS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [
  ['year', 31_536_000_000],
  ['month', 2_592_000_000],
  ['week', 604_800_000],
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

/** "3 minutes ago" / "in 2 hours", and "now" under a minute, for the epoch instant `ms` read at `nowMs`. */
export function formatRelativeTime(ms: number, nowMs: number): string {
  const gap = ms - nowMs;
  for (const [unit, span] of UNITS) {
    if (Math.abs(gap) >= span) return COUNTED.format(Math.round(gap / span), unit);
  }
  return WORDED.format(0, 'second');
}
