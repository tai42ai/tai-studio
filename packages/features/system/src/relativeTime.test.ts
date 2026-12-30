import { describe, expect, it } from 'vitest';

import { formatRelativeInstant } from './relativeTime';

const NOW_MS = Date.parse('2026-06-15T12:00:00Z');

describe('formatRelativeInstant', () => {
  it('counts days and never names one', () => {
    expect(formatRelativeInstant('2026-06-14T01:00:00Z', NOW_MS)).toBe('1 day ago');
  });

  it('defaults to the current clock when no instant is supplied', () => {
    expect(formatRelativeInstant(new Date().toISOString())).toBe('now');
  });

  it('shows a value that does not parse verbatim', () => {
    expect(formatRelativeInstant('not-a-date', NOW_MS)).toBe('not-a-date');
  });
});
