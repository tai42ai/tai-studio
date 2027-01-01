import type { CapabilityState } from '@tai42/studio-sdk';
import { describe, expect, it } from 'vitest';

import { openItem, tabOnScreen, tabSearch } from './page-tabs';
import { fullProjection, scopedProjection } from './test-utils';

const ALL: CapabilityState = { status: 'ready', projection: fullProjection() };

const covering = (...routes: [path: string, method: string][]): CapabilityState => ({
  status: 'ready',
  projection: scopedProjection({
    routes: routes.map(([path, method]) => ({ path, methods: [method] })),
  }),
});

const idsOf = (access: CapabilityState) => tabOnScreen(access, {}).tabs.map(({ id }) => id);

describe('the tabs the caller sees', () => {
  it('are all three for a caller whose access covers every list', () => {
    expect(idsOf(ALL)).toEqual(['agents', 'sessions', 'apps']);
  });

  it.each([
    ['/api/agents', 'agents'],
    ['/api/sessions', 'sessions'],
    ['/api/publications', 'apps'],
  ])('follow the read of %s', (path, tab) => {
    expect(idsOf(covering([path, 'GET']))).toEqual([tab]);
  });

  it('need the list itself: a write of it or a route under it shows no tab', () => {
    const access = covering(
      ['/api/agents', 'GET'],
      ['/api/sessions', 'POST'],
      ['/api/publications/{name}', 'GET'],
    );
    expect(idsOf(access)).toEqual(['agents']);
  });

  it('are the Agents tab alone where no list is covered', () => {
    expect(idsOf(covering(['/api/sessions', 'POST']))).toEqual(['agents']);
  });
});

describe('the tab on screen', () => {
  it('is the Agents tab where the address names none', () => {
    const search = { agent: 'writer' };
    expect(tabOnScreen(ALL, search)).toMatchObject({ tab: 'agents', search });
  });

  it('is the one the address names, with its members', () => {
    const search = { tab: 'sessions', agent: 'writer' } as const;
    expect(tabOnScreen(ALL, search)).toMatchObject({ tab: 'sessions', search });
  });

  it('is the first covered one where the Agents tab is not covered', () => {
    const access = covering(['/api/sessions', 'GET'], ['/api/publications', 'GET']);
    expect(tabOnScreen(access, { agent: 'writer' })).toMatchObject({
      tab: 'sessions',
      search: { tab: 'sessions' },
    });
  });

  it("is the first covered one for a named tab out of reach, without that tab's members", () => {
    const shown = tabOnScreen(covering(['/api/agents', 'GET']), {
      tab: 'sessions',
      agent: 'writer',
    });
    expect(shown.tab).toBe('agents');
    expect(shown.search).toEqual({});
  });
});

it('names every tab in the address but the Agents one', () => {
  expect(tabSearch('agents')).toEqual({});
  expect(tabSearch('sessions')).toEqual({ tab: 'sessions' });
  expect(tabSearch('apps')).toEqual({ tab: 'apps' });
});

describe('the item whose page is open', () => {
  it.each([
    ['agents', { agent: 'writer', session: 's-1', app: 'site' }, 'writer'],
    ['agents', { create: true }, ''],
    ['agents', { session: 's-1', app: 'site' }, undefined],
    ['sessions', { agent: 'writer', session: 's-1' }, 's-1'],
    ['sessions', { agent: 'writer' }, undefined],
    ['apps', { app: 'site' }, 'site'],
    ['apps', { agent: 'writer', session: 's-1' }, undefined],
  ] as const)('on %s with %o is %s', (tab, search, item) => {
    expect(openItem(tab, search)).toBe(item);
  });
});
