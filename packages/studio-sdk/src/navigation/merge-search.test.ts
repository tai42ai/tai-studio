import { describe, expect, it } from 'vitest';

import { mergeSearch } from './merge-search';
import type { RouteSearch } from './types';

describe('mergeSearch', () => {
  const browse: RouteSearch<'marketplace'> = { tab: 'browse', kind: 'tool' };

  it('overlays the patch onto the current search', () => {
    expect(mergeSearch(browse, { category: 'productivity' })).toEqual({
      tab: 'browse',
      kind: 'tool',
      category: 'productivity',
    });
  });

  it('overwrites an existing key with the patched value', () => {
    expect(mergeSearch(browse, { tab: 'installed' })).toEqual({ tab: 'installed', kind: 'tool' });
  });

  it('drops keys the patch sets to undefined', () => {
    const merged = mergeSearch(browse, { kind: undefined });
    expect(merged).toEqual({ tab: 'browse' });
    expect(merged).not.toHaveProperty('kind');
  });

  it('merges a partial edit and drops keys set to undefined', () => {
    const current: RouteSearch<'conversations'> = { route: 'chat', status: 'failed' };
    expect(mergeSearch(current, { status: undefined, q: 'hi' })).toEqual({
      route: 'chat',
      q: 'hi',
    });
  });
});
