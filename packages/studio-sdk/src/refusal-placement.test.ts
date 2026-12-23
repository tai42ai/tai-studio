/** A refused save placed under its member's control, or under the form. */
import { describe, expect, it } from 'vitest';

import { placeRefusal, refusalUnder } from './refusal-placement';

describe('placeRefusal', () => {
  it('places nothing while there is no refusal', () => {
    expect(placeRefusal(null, null, ['input'])).toBeNull();
    expect(placeRefusal(undefined, null, ['input'])).toBeNull();
  });

  it('places a refusal under the on-screen member it names', () => {
    const placed = placeRefusal(new Error('session s-1 is not yours'), 'target_name', [
      'target_name',
      'input',
    ]);
    expect(placed).toEqual({ member: 'target_name', message: 'session s-1 is not yours' });
    expect(refusalUnder(placed, 'target_name')).toBe('session s-1 is not yours');
    expect(refusalUnder(placed, 'input')).toBeUndefined();
  });

  it('places a refusal naming an off-screen member, or none, under the form', () => {
    expect(placeRefusal(new Error('bad arguments'), 'tool_kwargs', ['input'])).toEqual({
      member: null,
      message: 'bad arguments',
    });
    expect(placeRefusal(new Error('offline'), null, ['input'])).toEqual({
      member: null,
      message: 'offline',
    });
    expect(refusalUnder(null, 'input')).toBeUndefined();
  });
});
