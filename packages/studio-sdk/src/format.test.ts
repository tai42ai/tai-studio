import { describe, expect, it } from 'vitest';

import {
  EMPTY_PLACEHOLDER,
  formatBytes,
  formatCost,
  formatLatencyMs,
  formatTimestamp,
  formatTokenCount,
} from './format';

describe('EMPTY_PLACEHOLDER', () => {
  it('is the em dash', () => {
    expect(EMPTY_PLACEHOLDER).toBe('—');
  });
});

describe('formatLatencyMs', () => {
  it('renders sub-second values in whole milliseconds', () => {
    expect(formatLatencyMs(0)).toBe('0ms');
    expect(formatLatencyMs(500)).toBe('500ms');
    expect(formatLatencyMs(999.6)).toBe('1000ms');
  });

  it('renders values from one second up as one-decimal seconds', () => {
    expect(formatLatencyMs(1000)).toBe('1.0s');
    expect(formatLatencyMs(1234)).toBe('1.2s');
    expect(formatLatencyMs(1500)).toBe('1.5s');
  });

  it('shows the placeholder for missing values, never a misleading zero', () => {
    expect(formatLatencyMs(null)).toBe(EMPTY_PLACEHOLDER);
    expect(formatLatencyMs(undefined)).toBe(EMPTY_PLACEHOLDER);
    expect(formatLatencyMs(Number.NaN)).toBe(EMPTY_PLACEHOLDER);
  });
});

describe('formatCost', () => {
  it('treats an exact zero as a real "$0", not the placeholder', () => {
    expect(formatCost(0)).toBe('$0');
  });

  it('widens precision for cents-level costs', () => {
    expect(formatCost(0.0042)).toBe('$0.0042');
    expect(formatCost(0.009)).toBe('$0.0090');
    expect(formatCost(0.84)).toBe('$0.840');
    expect(formatCost(12.4)).toBe('$12.40');
  });

  it('shows the placeholder for missing values', () => {
    expect(formatCost(null)).toBe(EMPTY_PLACEHOLDER);
    expect(formatCost(undefined)).toBe(EMPTY_PLACEHOLDER);
    expect(formatCost(Number.NaN)).toBe(EMPTY_PLACEHOLDER);
  });
});

describe('formatTokenCount', () => {
  it('delegates to the locale group formatter for real numbers', () => {
    expect(formatTokenCount(0)).toBe((0).toLocaleString());
    expect(formatTokenCount(1234)).toBe((1234).toLocaleString());
  });

  it('shows the placeholder for missing values', () => {
    expect(formatTokenCount(null)).toBe(EMPTY_PLACEHOLDER);
    expect(formatTokenCount(undefined)).toBe(EMPTY_PLACEHOLDER);
    expect(formatTokenCount(Number.NaN)).toBe(EMPTY_PLACEHOLDER);
  });
});

describe('formatTimestamp', () => {
  it('shows the placeholder for null, undefined, and empty string', () => {
    expect(formatTimestamp(null)).toBe(EMPTY_PLACEHOLDER);
    expect(formatTimestamp(undefined)).toBe(EMPTY_PLACEHOLDER);
    expect(formatTimestamp('')).toBe(EMPTY_PLACEHOLDER);
  });

  it('returns an unparseable value verbatim rather than swallowing it', () => {
    expect(formatTimestamp('not-a-date')).toBe('not-a-date');
  });

  it('renders a parseable ISO value through the locale formatter', () => {
    const iso = '2026-01-02T03:04:05Z';
    expect(formatTimestamp(iso)).toBe(new Date(iso).toLocaleString());
  });
});

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [5, '5 B'],
    [1023, '1023 B'],
    [1024, '1.0 KB'],
    [1536, '1.5 KB'],
    [1024 * 1024, '1.0 MB'],
    [2.5 * 1024 * 1024, '2.5 MB'],
  ])('reads %d bytes as %s', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });
});
