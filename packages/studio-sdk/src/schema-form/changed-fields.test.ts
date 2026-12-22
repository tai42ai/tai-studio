import { describe, expect, it } from 'vitest';

import { changedTopLevelKeys, withFieldsOf } from './changed-fields';

describe('changedTopLevelKeys', () => {
  it('reports the keys whose value differs, treating a non-object as empty', () => {
    expect(changedTopLevelKeys({ a: 1, b: 2 }, { a: 1, b: 3 })).toEqual(['b']);
    expect(changedTopLevelKeys(null, { a: 1 })).toEqual(['a']);
    expect(changedTopLevelKeys({ a: 1 }, 'x')).toEqual(['a']);
  });
});

describe('withFieldsOf', () => {
  it('takes the named fields as the next value holds them and leaves the others', () => {
    expect(withFieldsOf({ a: 1, b: 2 }, { a: 5, b: 6, c: 7 }, ['a', 'c'])).toEqual({
      a: 5,
      b: 2,
      c: 7,
    });
  });

  it('leaves out a named field the next value lacks', () => {
    expect(withFieldsOf({ a: 1, b: 2 }, { b: 2 }, ['a'])).toEqual({ b: 2 });
  });

  it('keeps a held field in its place and puts a new one last', () => {
    const held = { one: 1, two: 2, three: 3 };
    const next = { zero: 0, three: 3, two: 5 };
    expect(JSON.stringify(withFieldsOf(held, next, ['two', 'zero']))).toBe(
      '{"one":1,"two":5,"three":3,"zero":0}',
    );
  });

  it('reads a value that is not an object as empty', () => {
    expect(withFieldsOf(null, { a: 1 }, ['a'])).toEqual({ a: 1 });
    expect(withFieldsOf({ a: 1, b: 2 }, 'x', ['a'])).toEqual({ b: 2 });
  });

  it('takes a field of any name as an own field', () => {
    const next: unknown = JSON.parse('{"__proto__": "x"}');
    const merged = withFieldsOf({ a: 1 }, next, ['__proto__']);
    expect(Object.entries(merged)).toEqual([
      ['a', 1],
      ['__proto__', 'x'],
    ]);
  });
});
