import { describe, expect, it } from 'vitest';

import { pickerFieldState, pickerReadState } from './skill-and-folder-picker-state';

const WORDS = { placeholder: 'Add…', everyAdded: 'All added', noItem: 'Nothing here' };

describe('the skill-and-folder picker state', () => {
  it.each([
    { read: { data: [], isFetching: true, isError: false }, state: 'loaded' },
    { read: { data: undefined, isFetching: true, isError: false }, state: 'loading' },
    { read: { data: undefined, isFetching: true, isError: true }, state: 'loading' },
    { read: { data: undefined, isFetching: false, isError: true }, state: 'failed' },
  ] as const)('a read $read is $state', ({ read, state }) => {
    expect(pickerReadState(read)).toBe(state);
  });

  it.each([
    {
      case: 'an option to add, another read loading',
      groups: [
        { read: 'loaded', items: 1, options: 1 },
        { read: 'loading', items: 0, options: 0 },
      ],
      field: { text: 'Add…', enabled: true },
    },
    {
      case: 'nothing to add, a read failed',
      groups: [
        { read: 'loaded', items: 1, options: 0 },
        { read: 'failed', items: 0, options: 0 },
      ],
      field: { text: 'Add…', enabled: false },
    },
    {
      case: 'every read loaded, every item added',
      groups: [
        { read: 'loaded', items: 1, options: 0 },
        { read: 'loaded', items: 0, options: 0 },
      ],
      field: { text: 'All added', enabled: true },
    },
    {
      case: 'every read loaded, no item',
      groups: [
        { read: 'loaded', items: 0, options: 0 },
        { read: 'loaded', items: 0, options: 0 },
      ],
      field: { text: 'Nothing here', enabled: false },
    },
  ] as const)('the field with $case', ({ groups, field }) => {
    expect(pickerFieldState(groups, WORDS)).toEqual(field);
  });
});
