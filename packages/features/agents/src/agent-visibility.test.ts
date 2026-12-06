import { describe, expect, it } from 'vitest';

import { visibilityLabel } from './agent-visibility';

describe('visibilityLabel', () => {
  it('reads private, shared with everyone and shared with named people', () => {
    expect(visibilityLabel({ shared_with: null })).toBe('Private');
    expect(visibilityLabel({ shared_with: '*' })).toBe('Shared');
    expect(visibilityLabel({ shared_with: ['a', 'b', 'c'] })).toBe('Shared with 3');
  });
});
