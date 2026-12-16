import { describe, expect, it } from 'vitest';

import { dateRangePairs } from './date-range-field';
import type { JsonSchema } from './types';

const DATE: JsonSchema = { type: 'string', format: 'date' };
const TIME: JsonSchema = { type: 'string', format: 'time' };
const TIMED: Readonly<Record<string, JsonSchema>> = {
  start: DATE,
  end: { ...DATE, rangeStart: 'start' },
  start_time: { ...TIME, timeOf: 'start' },
  end_time: { ...TIME, timeOf: 'end' },
};

describe('dateRangePairs', () => {
  it("names each end's paired time", () => {
    const [pair] = dateRangePairs(Object.entries(TIMED));
    expect(pair?.startName).toBe('start');
    expect(pair?.endName).toBe('end');
    expect(pair?.startTimeName).toBe('start_time');
    expect(pair?.endTimeName).toBe('end_time');
  });

  it('names no time for an end without one', () => {
    const { end_time: _dropped, ...startTimeOnly } = TIMED;
    const [pair] = dateRangePairs(Object.entries(startTimeOnly));
    expect(pair?.startTimeName).toBe('start_time');
    expect(pair?.endTimeName).toBeUndefined();
  });
});
