import { describe, expect, it } from 'vitest';

import { formatAge } from './formatAge';

const NOW_MS = Date.parse('2026-06-15T12:00:00Z');

describe('formatAge', () => {
  it('counts days and never names one', () => {
    expect(formatAge('2026-06-14T01:00:00Z', NOW_MS)).toBe('1 day ago');
  });

  it('defaults to the current clock when no instant is supplied', () => {
    expect(formatAge(new Date().toISOString())).toBe('now');
  });

  it('shows a value that does not parse verbatim', () => {
    expect(formatAge('not-a-date', NOW_MS)).toBe('not-a-date');
  });
});
