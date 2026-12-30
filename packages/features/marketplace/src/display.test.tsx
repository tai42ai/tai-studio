/** The listing display helpers: the title fallback, the display name or the name titleized. */
import { describe, expect, it } from 'vitest';

import { listingTitle } from './display';

describe('listingTitle', () => {
  it('uses the display name when present', () => {
    expect(listingTitle('Toolbox Pro', 'toolbox')).toBe('Toolbox Pro');
  });

  it('titleizes the name when the display name is null', () => {
    expect(listingTitle(null, 'my-great_plugin')).toBe('My Great Plugin');
  });

  it('titleizes when the display name is blank', () => {
    expect(listingTitle('   ', 'toolbox')).toBe('Toolbox');
  });

  it('falls back to the raw name when it has no word characters', () => {
    expect(listingTitle(null, '---')).toBe('---');
  });
});
