import { describe, expect, it } from 'vitest';

import { inexactNumberError, inexactNumbers, parseExactJson } from './exact-json';

describe('inexactNumbers', () => {
  it.each([
    '0',
    '-0',
    '0.0',
    '0e99999999999999999999',
    '8',
    '1.50',
    '0.1',
    '-12.5e-3',
    '1e21',
    '100E+2',
    '9007199254740991',
    '1e308',
    '5e-324',
  ])('finds nothing in %s, which is read as that number', (text) => {
    expect(inexactNumbers(text)).toEqual([]);
  });

  it.each([
    '9007199254740993',
    '-123456789012345678',
    '1152921504606846976',
    '0.12345678901234567890123',
    '1e400',
    '1e-400',
  ])('finds %s, which would be read as another number', (text) => {
    expect(inexactNumbers(text)).toEqual([text]);
  });

  it('finds each one inside an object or a list, and none inside a text or a key', () => {
    const text = String.raw`{"123456789012345678": [1, 123456789012345679], "a\"": "\\", "b": "123456789012345678", "c": {"d": -1e999}}`;
    expect(inexactNumbers(text)).toEqual(['123456789012345679', '-1e999']);
  });
});

describe('parseExactJson', () => {
  it('reads a number that would change as the text of its digits, and the rest as JSON', () => {
    expect(parseExactJson('{"id": 123456789012345678, "n": 1.5, "s": "x"}')).toEqual({
      id: '123456789012345678',
      n: 1.5,
      s: 'x',
    });
  });

  it('refuses what JSON refuses, a long number as a key among it', () => {
    expect(() => parseExactJson('{123456789012345678: 1}')).toThrow(SyntaxError);
    expect(() => parseExactJson('0123456789012345678')).toThrow(SyntaxError);
  });
});

describe('inexactNumberError', () => {
  it('names the first number that cannot be held exactly', () => {
    expect(inexactNumberError('[1, 1e999, 123456789012345679]')).toBe(
      'The number 1e999 cannot be kept exactly, so another one would be sent.',
    );
  });

  it('is undefined where every number holds', () => {
    expect(inexactNumberError('{"a": 1.5}')).toBeUndefined();
  });
});
