import { describe, expect, it } from 'vitest';

import { formatInstant } from './format-instant';

describe('formatInstant', () => {
  it('renders a parseable instant in the viewer locale', () => {
    const value = '2026-01-02T03:04:05Z';
    expect(formatInstant(value)).toBe(new Date(value).toLocaleString());
  });

  it('shows an unparseable value verbatim', () => {
    expect(formatInstant('not a date')).toBe('not a date');
  });
});
