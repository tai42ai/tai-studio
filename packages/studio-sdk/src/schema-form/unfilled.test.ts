import { describe, expect, it } from 'vitest';

import type { JsonSchema } from './types';
import { isUnfilled } from './unfilled';

const line: JsonSchema = { type: 'string' };

describe('isUnfilled', () => {
  it('takes a field hidden through its controller for one that fills in nothing', () => {
    const group: JsonSchema = {
      type: 'object',
      properties: {
        top: line,
        middle: { ...line, visibleWhen: { field: 'top', equals: 'a' } },
        last: { ...line, visibleWhen: { field: 'middle', equals: '' } },
      },
    };
    expect(isUnfilled({ top: '', middle: '', last: 'x' }, group, true, group)).toBe(true);
    const shown: JsonSchema = { ...group, properties: { ...group.properties, middle: line } };
    expect(isUnfilled({ top: '', middle: '', last: 'x' }, shown, true, shown)).toBe(false);
  });
});
