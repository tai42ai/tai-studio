import { describe, expect, it } from 'vitest';

import { formatRelativeTime } from './format-relative-time';

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('formatRelativeTime', () => {
  it('counts a gap of thirty-five hours as a day and never names one', () => {
    expect(formatRelativeTime(NOW - 35 * HOUR, NOW)).toBe('1 day ago');
    expect(formatRelativeTime(NOW + 35 * HOUR, NOW)).toBe('in 1 day');
  });

  it.each([
    ['minute', MINUTE, 'now'],
    ['hour', HOUR, '60 minutes ago'],
    ['day', DAY, '24 hours ago'],
    ['week', 7 * DAY, '7 days ago'],
    ['month', 30 * DAY, '4 weeks ago'],
    ['year', 365 * DAY, '12 months ago'],
  ])('takes the unit %s from its whole span on', (unit, span, under) => {
    expect(formatRelativeTime(NOW - span, NOW)).toBe(`1 ${unit} ago`);
    expect(formatRelativeTime(NOW - span + 1, NOW)).toBe(under);
  });

  it('reads now within a minute on either side', () => {
    expect(formatRelativeTime(NOW, NOW)).toBe('now');
    expect(formatRelativeTime(NOW + MINUTE - 1, NOW)).toBe('now');
  });
});
