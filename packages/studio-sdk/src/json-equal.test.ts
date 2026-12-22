import { describe, expect, it } from 'vitest';

import { jsonEqual } from './json-equal';

describe('jsonEqual', () => {
  it('compares arrays by position', () => {
    expect(jsonEqual([1, { a: [2] }], [1, { a: [2] }])).toBe(true);
    expect(jsonEqual([1, 2], [2, 1])).toBe(false);
    expect(jsonEqual([1], [1, undefined])).toBe(false);
  });

  it('compares objects by key, in any order', () => {
    expect(jsonEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(jsonEqual({ a: 1 }, { a: 1, b: null })).toBe(false);
  });

  it('takes an undefined member as an absent one', () => {
    expect(jsonEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(jsonEqual({ a: 1 }, { a: 1, b: undefined })).toBe(true);
  });

  it('tells an array, an object, null and a scalar apart', () => {
    expect(jsonEqual([], {})).toBe(false);
    expect(jsonEqual({}, null)).toBe(false);
    expect(jsonEqual('1', 1)).toBe(false);
  });

  it('reads own members alone, `__proto__` as any other key', () => {
    const own = (text: string): unknown => JSON.parse(text);
    expect(jsonEqual(own('{"__proto__": {"a": 1}}'), own('{"__proto__": {"a": 1}}'))).toBe(true);
    expect(jsonEqual(own('{"__proto__": {"a": 1}}'), own('{"__proto__": {"a": 2}}'))).toBe(false);
    expect(jsonEqual(own('{"__proto__": {}}'), {})).toBe(false);
    expect(jsonEqual({ toString: undefined }, {})).toBe(true);
  });
});
