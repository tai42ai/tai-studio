import { describe, expect, it } from 'vitest';

import { keyValueRowsToObject, objectToKeyValueRows } from './key-value-rows';

describe('key/value rows', () => {
  it.each([
    ['plain text', 'x y', 'x y'],
    ['empty text', '', ''],
    ['a number', 7, '7'],
    ['a truth value', true, 'true'],
    ['null', null, 'null'],
    ['a list', [1, '2'], '[1,"2"]'],
    ['an object', { a: '1' }, '{"a":"1"}'],
    ['text that reads as a number', '7', '"7"'],
    ['text that reads as a number, spaced', ' 7 ', '" 7 "'],
    ['text that reads as a truth value', 'true', '"true"'],
    ['text that reads as null', 'null', '"null"'],
    ['text that reads as an object', '{"a":1}', String.raw`"{\"a\":1}"`],
    ['text in quotes', '"a"', String.raw`"\"a\""`],
    ['blank text', '  ', '"  "'],
    ['text of two lines', 'a\nb', String.raw`"a\nb"`],
  ])('shows %s as text that is read back as the same value', (_kind, stored, shown) => {
    const rows = objectToKeyValueRows({ name: stored });
    expect(rows.map((row) => row.value)).toEqual([shown]);
    expect(keyValueRowsToObject(rows)).toEqual({ name: stored });
  });
});
