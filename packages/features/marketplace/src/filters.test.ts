/**
 * The URL-search projections that feed the api-client search query. The single source of
 * truth is the route search state, so these pin the exact mapping and the relevance-drop rule.
 */
import { describe, expect, it } from 'vitest';

import { activeTab, type MarketplaceSearch, searchParams } from './filters';

describe('activeTab', () => {
  it('defaults to browse when no tab is set', () => {
    expect(activeTab({})).toBe('browse');
  });

  it('returns the explicit tab when present', () => {
    expect(activeTab({ tab: 'installed' })).toBe('installed');
    expect(activeTab({ tab: 'browse' })).toBe('browse');
  });
});

describe('searchParams', () => {
  it('projects the filter keys and never carries tab/plugin/page', () => {
    const search: MarketplaceSearch = {
      tab: 'browse',
      plugin: 'tai42/toolbox',
      q: 'uuid',
      kind: 'tool',
      category: 'productivity',
      tags: ['a', 'b'],
      sort: 'downloads',
    };
    const params = searchParams(search);
    expect(params).toEqual({
      q: 'uuid',
      kind: 'tool',
      category: 'productivity',
      tags: ['a', 'b'],
      sort: 'downloads',
    });
    expect(params).not.toHaveProperty('tab');
    expect(params).not.toHaveProperty('plugin');
    expect(params).not.toHaveProperty('page');
  });

  it('keeps sort=relevance when a query string is set', () => {
    expect(searchParams({ q: 'uuid', sort: 'relevance' }).sort).toBe('relevance');
  });

  it('drops a stale sort=relevance when the query string is unset', () => {
    expect(searchParams({ sort: 'relevance' }).sort).toBeUndefined();
  });
});
