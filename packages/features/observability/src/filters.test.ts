/**
 * The URL-search projections that feed the two api-client query shapes and merge
 * partial edits back into a full search object. The single source of truth is the
 * route search state, so these pin the exact mapping and the undefined-dropping.
 */
import { describe, expect, it } from 'vitest';

import {
  activeTab,
  mergeSearch,
  metricsParams,
  type ObservabilitySearch,
  rangeToPatch,
  type RunsFilter,
  runsFilter,
  runsQuery,
  searchToRange,
} from './filters';

describe('activeTab', () => {
  it('defaults to the dashboard when no tab is set', () => {
    expect(activeTab({})).toBe('dashboard');
  });

  it('returns the explicit tab when present', () => {
    expect(activeTab({ tab: 'runs' })).toBe('runs');
    expect(activeTab({ tab: 'dashboard' })).toBe('dashboard');
  });
});

describe('metricsParams', () => {
  it('carries the window from the search and the caller-supplied granularity', () => {
    expect(metricsParams({ from: '2026-01-01', to: '2026-02-01' }, 'day')).toEqual({
      from: '2026-01-01',
      to: '2026-02-01',
      granularity: 'day',
    });
  });

  it('passes an undefined granularity through unchanged', () => {
    expect(metricsParams({ from: '2026-01-01' }, undefined)).toEqual({
      from: '2026-01-01',
      to: undefined,
      granularity: undefined,
    });
  });
});

describe('runsFilter', () => {
  it('projects only the runs-table filter keys, dropping tab and trace', () => {
    const search: ObservabilitySearch = {
      tab: 'runs',
      trace: 't1',
      from: '24h',
      to: '2026-02-01T00:00:00.000Z',
      principal: 'alice',
      preset: 'nightly',
      session: 's-1',
      outcome: 'error',
    };
    expect(runsFilter(search)).toEqual({
      from: '24h',
      to: '2026-02-01T00:00:00.000Z',
      principal: 'alice',
      preset: 'nightly',
      session: 's-1',
      outcome: 'error',
    });
  });

  it('reads an empty text as no filter', () => {
    const { principal, preset, session } = runsFilter({ principal: '', preset: '', session: '' });
    expect([principal, preset, session]).toEqual([undefined, undefined, undefined]);
  });

  it('reads an absent window as the picker shows it, the 30-day default', () => {
    expect(runsFilter({})).toEqual({ from: '30d', to: undefined, outcome: undefined });
    expect(runsFilter({ from: '', to: '' })).toEqual({
      from: '30d',
      to: undefined,
      outcome: undefined,
    });
  });
});

describe('runsQuery', () => {
  const NOW = new Date('2026-03-10T12:00:00.000Z');

  it('resolves each relative token unit against now, as the index reads instants only', () => {
    expect(runsQuery({ from: '6h' }, NOW).from).toBe('2026-03-10T06:00:00.000Z');
    expect(runsQuery({ from: '2d' }, NOW).from).toBe('2026-03-08T12:00:00.000Z');
    expect(runsQuery({ from: '1w', to: '1d' }, NOW)).toEqual({
      from: '2026-03-03T12:00:00.000Z',
      to: '2026-03-09T12:00:00.000Z',
      outcome: undefined,
    });
  });

  it('passes an instant through and carries every filter', () => {
    const filter: RunsFilter = {
      from: '2026-01-01T00:00:00Z',
      to: '2026-02-01T00:00:00Z',
      principal: 'alice',
      preset: 'nightly',
      session: 's-1',
      outcome: 'parked',
    };
    expect(runsQuery(filter, NOW)).toEqual(filter);
  });

  it('leaves an open upper end open', () => {
    expect(runsQuery({ from: '6h' }, NOW).to).toBeUndefined();
  });

  it.each(['999999999d', '999999d'])('says %s reaches back past every date', (token) => {
    const text = `The time range "${token}" starts before year 1.`;
    expect(() => runsQuery({ from: token }, NOW)).toThrow(text);
    expect(() => runsQuery({ from: '7d', to: token }, NOW)).toThrow(text);
  });

  it('passes a malformed hand-edited value through for the server to refuse', () => {
    expect(runsQuery({ from: 'yesterday' }, NOW).from).toBe('yesterday');
  });
});

describe('mergeSearch', () => {
  it('overlays the patch onto the current search', () => {
    expect(mergeSearch({ tab: 'dashboard', from: '24h' }, { outcome: 'error' })).toEqual({
      tab: 'dashboard',
      from: '24h',
      outcome: 'error',
    });
  });

  it('overwrites an existing key with the patched value', () => {
    expect(mergeSearch({ tab: 'dashboard' }, { tab: 'runs' })).toEqual({ tab: 'runs' });
  });

  it('drops keys the patch sets to undefined', () => {
    const merged = mergeSearch({ tab: 'runs', trace: 't1' }, { trace: undefined });
    expect(merged).toEqual({ tab: 'runs' });
    expect(merged).not.toHaveProperty('trace');
  });
});

describe('searchToRange', () => {
  it('mirrors the backend 30d default when no window is set', () => {
    expect(searchToRange({})).toEqual({ kind: 'relative', token: '30d' });
  });

  it('reads a relative token in `from` as a relative window', () => {
    expect(searchToRange({ from: '7d' })).toEqual({ kind: 'relative', token: '7d' });
  });

  it('reads an ISO `from`/`to` as an absolute window', () => {
    expect(searchToRange({ from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' })).toEqual({
      kind: 'absolute',
      from: '2026-01-01T00:00:00Z',
      to: '2026-02-01T00:00:00Z',
    });
  });

  it('shows an absolute `from` with no `to` against the injected now', () => {
    const now = new Date('2026-08-02T00:00:00Z');
    expect(searchToRange({ from: '2026-01-01T00:00:00Z' }, () => now)).toEqual({
      kind: 'absolute',
      from: '2026-01-01T00:00:00Z',
      to: now.toISOString(),
    });
  });
});

describe('rangeToPatch', () => {
  it('carries a relative token in `from` and clears `to`', () => {
    expect(rangeToPatch({ kind: 'relative', token: '24h' })).toEqual({
      from: '24h',
      to: undefined,
    });
  });

  it('carries both instants for an absolute window', () => {
    expect(
      rangeToPatch({ kind: 'absolute', from: '2026-01-01T00:00:00Z', to: '2026-01-02T00:00:00Z' }),
    ).toEqual({ from: '2026-01-01T00:00:00Z', to: '2026-01-02T00:00:00Z' });
  });
});
