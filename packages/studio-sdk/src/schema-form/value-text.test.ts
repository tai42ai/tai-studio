import { describe, expect, it, vi } from 'vitest';

import { formatReadbackValue, slotValueText } from './value-text';

describe('formatReadbackValue', () => {
  it("reads a date and time back on the browser's clock", () => {
    vi.stubEnv('TZ', 'Asia/Jerusalem');
    const field = { type: 'string', format: 'date-time' } as const;
    expect(formatReadbackValue('2026-07-01T06:30:00Z', undefined, field)).toBe('2026-07-01 09:30');
    vi.unstubAllEnvs();
  });

  it('reads a choice back by its name, one or several', () => {
    const oneOf = [{ const: 'a', title: 'First', description: 'Start here' }, { const: 'b' }];
    expect(formatReadbackValue('a', undefined, { type: 'string', oneOf })).toBe('First');
    expect(formatReadbackValue(['a', 'b'], undefined, { type: 'array', items: { oneOf } })).toBe(
      'First, b',
    );
  });

  it('reads an unfilled value or an empty list as a dash', () => {
    expect(formatReadbackValue(undefined, undefined)).toBe('—');
    expect(formatReadbackValue(null, undefined)).toBe('—');
    expect(formatReadbackValue('', undefined)).toBe('—');
    expect(formatReadbackValue([], undefined)).toBe('—');
  });

  it("joins a list's entries and draws an object as JSON", () => {
    expect(formatReadbackValue(['a', 2, { k: 1 }], undefined)).toBe('a, 2, {"k":1}');
    expect(formatReadbackValue({ k: 1 }, undefined)).toBe('{"k":1}');
    expect(formatReadbackValue(3, undefined)).toBe('3');
  });

  it("reads a yes/no value in the field's words, else Yes / No", () => {
    expect(formatReadbackValue(true, undefined)).toBe('Yes');
    expect(formatReadbackValue(false, { trueLabel: 'Agreed', falseLabel: null })).toBe('No');
    expect(formatReadbackValue(true, { trueLabel: 'Agreed' })).toBe('Agreed');
    expect(formatReadbackValue(false, { falseLabel: 'Declined' })).toBe('Declined');
  });
});

describe('slotValueText', () => {
  it('draws a filled slot as text and an unfilled one as undefined', () => {
    expect(slotValueText('Total')).toBe('Total');
    expect(slotValueText(12.5)).toBe('12.5');
    expect(slotValueText(false)).toBe('false');
    expect(slotValueText(null)).toBeUndefined();
    expect(slotValueText(undefined)).toBeUndefined();
  });
});
