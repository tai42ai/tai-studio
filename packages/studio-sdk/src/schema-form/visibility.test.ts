import { describe, expect, it } from 'vitest';

import type { JsonSchema } from './types';
import { isFieldVisible } from './visibility';

const shownBy = (field: string, equals: unknown): JsonSchema => ({
  type: 'string',
  visibleWhen: { field, equals },
});

/** The names of `properties` shown for `values`. */
function shown(properties: Record<string, JsonSchema>, values: Record<string, unknown>): string[] {
  return Object.keys(properties).filter((name) => isFieldVisible(name, properties, values));
}

describe('isFieldVisible', () => {
  const chain: Record<string, JsonSchema> = {
    last: shownBy('middle', 'y'),
    middle: shownBy('first', 'x'),
    first: shownBy('top', 'a'),
    top: { type: 'string' },
  };

  it('hides every field of a chain below the condition that fails', () => {
    const filled = { first: 'x', middle: 'y', last: 'z' };
    expect(shown(chain, { ...filled, top: 'a' })).toEqual(['last', 'middle', 'first', 'top']);
    expect(shown(chain, { ...filled, top: 'b' })).toEqual(['top']);
    expect(shown(chain, { ...filled, top: 'a', first: 'w' })).toEqual(['first', 'top']);
  });

  it('hides a pair naming each other only when one of its conditions fails', () => {
    const pair = { one: shownBy('two', 'b'), two: shownBy('one', 'a') };
    expect(shown(pair, { one: 'a', two: 'b' })).toEqual(['one', 'two']);
    expect(shown(pair, { one: 'a', two: 'c' })).toEqual([]);
  });

  it('judges a field that names itself by its own value', () => {
    const own = { one: shownBy('one', 'a') };
    expect(shown(own, { one: 'a' })).toEqual(['one']);
    expect(shown(own, { one: 'b' })).toEqual([]);
  });

  it('judges a controller the group does not declare by its value alone', () => {
    const lone = { one: shownBy('elsewhere', 'a') };
    expect(shown(lone, { elsewhere: 'a' })).toEqual(['one']);
    expect(shown(lone, {})).toEqual([]);
  });

  const group = { x: 'q', y: [1] };

  it.each<[rule: object, holdsFor: readonly unknown[], failsFor: readonly unknown[]]>([
    [{ equals: 'a' }, ['a'], ['A', 'a ', '', ['a'], null, undefined]],
    [{ equals: '' }, [''], [' ', [], {}, 0, false, null, undefined]],
    [{ equals: '1' }, ['1'], [1, true]],
    [{ equals: null }, [null, undefined], ['', 0, false, [], {}]],
    [{ equals: 1 }, [1], [0, '1', true, false, [1]]],
    [{ equals: 0 }, [0], ['', false, null, undefined, []]],
    [{ equals: true }, [true], ['true', 1, 2, false, undefined]],
    [{ equals: false }, [false], ['', 0, null, undefined]],
    [{ equals: ['a', 'b'] }, [['a', 'b']], [['b', 'a'], ['a'], 'a', [], undefined]],
    [{ equals: [] }, [[]], [{}, '', null, undefined]],
    [
      { equals: [1, { on: true }] },
      [[1, { on: true }]],
      [
        [true, { on: true }],
        [1, { on: 1 }],
        [1, { on: '1' }],
      ],
    ],
    [
      { equals: group },
      [
        { y: [1], x: 'q' },
        { ...group, z: undefined },
      ],
      [{ x: 'q' }, { ...group, z: null }, {}],
    ],
    [{ equals: {} }, [{}, { x: undefined }], [[], null, undefined, { x: '' }]],
    [{ in: ['a', null] }, ['a', null, undefined], ['', 'b', ['a']]],
    [{ in: [['a'], ['b']] }, [['a'], ['b']], ['a', ['a', 'b'], []]],
    [{ in: [group, 2] }, [{ y: [1], x: 'q' }, 2], [{ x: 'q' }, '2']],
    [{ in: [1] }, [1], ['1', true, false]],
    [{ in: [] }, [], ['a', null, undefined, []]],
    [
      { notEmpty: true },
      ['a', ' ', 0, 1, false, true, [''], [null], { x: '' }, { x: null }],
      ['', null, undefined, [], {}, { x: undefined }],
    ],
  ])('judges %j by the value of its controller', (rule, holdsFor, failsFor) => {
    const pair: Record<string, JsonSchema> = {
      first: {},
      second: { type: 'string', visibleWhen: { field: 'first', ...rule } },
    };
    const holds = (first: unknown) => isFieldVisible('second', pair, { first });
    expect(holdsFor.filter((value) => !holds(value))).toEqual([]);
    expect(failsFor.filter(holds)).toEqual([]);
    expect(isFieldVisible('second', pair, {})).toBe(holds(undefined));
  });

  it.each([{ in: 'a' }, { equals: 'a', in: 'b' }, { equals: 'a', notEmpty: false }])(
    'shows a field whose condition states %j',
    (rule) => {
      const pair = {
        first: {},
        second: { type: 'string', visibleWhen: { field: 'first', ...rule } },
      } as Record<string, JsonSchema>;
      expect(shown(pair, { first: 'z' })).toEqual(['first', 'second']);
    },
  );

  it('shows a field whose condition does not read, and a name the group does not declare', () => {
    const unread = {
      hidden: shownBy('top', 'a'),
      one: { type: 'string', visibleWhen: { field: 'hidden' } },
    } as Record<string, JsonSchema>;
    expect(shown(unread, { top: 'b' })).toEqual(['one']);
    expect(isFieldVisible('toString', unread, {})).toBe(true);
  });
});
