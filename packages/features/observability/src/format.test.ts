import { describe, expect, it } from 'vitest';

import { formatMetricValue } from './format';

describe('formatMetricValue', () => {
  it('routes each metric to its matching formatter', () => {
    expect(formatMetricValue('cost', 0)).toBe('$0');
    expect(formatMetricValue('cost', 12.4)).toBe('$12.40');
    expect(formatMetricValue('avgLatencyMs', 1500)).toBe('1.5s');
    expect(formatMetricValue('totalTokens', 1234)).toBe((1234).toLocaleString());
    expect(formatMetricValue('runs', 5)).toBe((5).toLocaleString());
  });

  it('falls back to a token count for an unknown metric', () => {
    expect(formatMetricValue('unknown', 1234)).toBe((1234).toLocaleString());
  });
});
