/**
 * The router's typed URL-search parsing, exercised through the built route tree:
 * each route's `validateSearch` (from `route-search`) lands its parsed shape on the
 * match, and a malformed hand-edited URL is tolerated rather than thrown. The deep
 * links that name one row (a preset version, a hook, a schedule, a config) parse here too,
 * and a session's own address lands on its detail.
 */
import type { RouteSearch } from '@tai42/studio-sdk';
import { createMemoryHistory } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';

import { createPluginLoader } from './plugin-loader';
import { buildRouter } from './router';

describe('observability search parsing', () => {
  async function loadObservabilitySearch(url: string): Promise<RouteSearch<'observability'>> {
    const loader = createPluginLoader({
      api: { listStudioPlugins: () => Promise.resolve([]) },
      importModule: () => Promise.resolve(undefined),
      loadStylesheet: () => Promise.resolve(() => undefined),
    });
    const router = buildRouter({
      plugins: loader,
      getAuth: () => ({
        token: 't',
        isAuthenticated: true,
        login: () => undefined,
        logout: () => undefined,
      }),
      history: createMemoryHistory({ initialEntries: [url] }),
    });
    await router.load();
    // Each route's `validateSearch` output lands on its match; the leaf match is
    // the observability route, whose `search` is the typed, parsed shape.
    const leaf = router.state.matches.at(-1);
    const search: unknown = leaf?.search;
    return search as RouteSearch<'observability'>;
  }

  it('parses a tab + filters URL into the typed search', async () => {
    const search = await loadObservabilitySearch(
      '/observability?tab=runs&from=24h&to=2026-01-01T00:00:00Z&principal=alice&preset=nightly&session=s-1&outcome=parked&trace=t-123',
    );
    expect(search).toEqual({
      tab: 'runs',
      from: '24h',
      to: '2026-01-01T00:00:00Z',
      principal: 'alice',
      preset: 'nightly',
      session: 's-1',
      outcome: 'parked',
      trace: 't-123',
    });
  });

  it('drops invalid enums without throwing', async () => {
    const search = await loadObservabilitySearch('/observability?tab=bogus&outcome=maybe');
    expect(search.tab).toBeUndefined();
    expect(search.outcome).toBeUndefined();
  });

  it('drops a filter that is not a string', async () => {
    const search = await loadObservabilitySearch(
      '/observability?principal=5&preset=true&session=%5B%22s-1%22%5D',
    );
    expect(search).toEqual({});
  });

  it('treats a bare /observability as valid empty search', async () => {
    const search = await loadObservabilitySearch('/observability');
    expect(search.tab).toBeUndefined();
    expect(search.outcome).toBeUndefined();
    expect(search.trace).toBeUndefined();
  });
});

describe('storage search parsing', () => {
  async function loadStorageSearch(url: string): Promise<RouteSearch<'storage'>> {
    const loader = createPluginLoader({
      api: { listStudioPlugins: () => Promise.resolve([]) },
      importModule: () => Promise.resolve(undefined),
      loadStylesheet: () => Promise.resolve(() => undefined),
    });
    const router = buildRouter({
      plugins: loader,
      getAuth: () => ({
        token: 't',
        isAuthenticated: true,
        login: () => undefined,
        logout: () => undefined,
      }),
      history: createMemoryHistory({ initialEntries: [url] }),
    });
    await router.load();
    const search: unknown = router.state.matches.at(-1)?.search;
    return search as RouteSearch<'storage'>;
  }

  it('parses the selected object id and the filter', async () => {
    expect(await loadStorageSearch('/storage?id=docs%2Fa.md&q=docs')).toEqual({
      id: 'docs/a.md',
      q: 'docs',
    });
  });

  it('drops a non-string id', async () => {
    expect(await loadStorageSearch('/storage?id=5')).toEqual({ id: undefined, q: undefined });
  });
});

describe('deep-link search parsing', () => {
  async function loadSearch(url: string): Promise<unknown> {
    const loader = createPluginLoader({
      api: { listStudioPlugins: () => Promise.resolve([]) },
      importModule: () => Promise.resolve(undefined),
      loadStylesheet: () => Promise.resolve(() => undefined),
    });
    const router = buildRouter({
      plugins: loader,
      getAuth: () => ({
        token: 't',
        isAuthenticated: true,
        login: () => undefined,
        logout: () => undefined,
      }),
      history: createMemoryHistory({ initialEntries: [url] }),
    });
    await router.load();
    return router.state.matches.at(-1)?.search;
  }

  it('parses a preset version as a number and drops a garbage one', async () => {
    expect(await loadSearch('/presets?preset=paris&version=3')).toEqual({
      preset: 'paris',
      version: 3,
    });
    expect(await loadSearch('/presets?preset=paris&version=abc')).toEqual({
      preset: 'paris',
      version: undefined,
    });
  });

  it('parses the presets filter: its tags and its query', async () => {
    expect(await loadSearch('/presets?preset=paris&tags=geo,time&q=fore')).toEqual({
      preset: 'paris',
      version: undefined,
      tags: ['geo', 'time'],
      q: 'fore',
    });
  });

  it('parses the agents filter: its tags and its query', async () => {
    expect(await loadSearch('/agents?tags=text&q=writ')).toEqual({ tags: ['text'], q: 'writ' });
    expect(await loadSearch('/agents?q=5')).toEqual({ tags: undefined, q: undefined });
  });

  it('parses the named hook and schedule', async () => {
    expect(await loadSearch('/hooks?hook=notify-event')).toEqual({ hook: 'notify-event' });
    expect(await loadSearch('/scheduling?schedule=nightly')).toEqual({ schedule: 'nightly' });
    expect(await loadSearch('/hooks')).toEqual({ hook: undefined });
  });

  it('parses the named conversation config', async () => {
    expect(await loadSearch('/conversations?config=agent%3Aassistant')).toMatchObject({
      config: 'agent:assistant',
      route: undefined,
    });
  });
});

describe("a session's own address", () => {
  function routerAt(url: string, initiallySignedIn: boolean) {
    const auth = { signedIn: initiallySignedIn };
    const router = buildRouter({
      plugins: createPluginLoader({
        api: { listStudioPlugins: () => Promise.resolve([]) },
        importModule: () => Promise.resolve(undefined),
        loadStylesheet: () => Promise.resolve(() => undefined),
        onUnauthorized: () => undefined,
      }),
      getAuth: () => ({
        token: auth.signedIn ? 't' : null,
        isAuthenticated: auth.signedIn,
        login: () => undefined,
        logout: () => undefined,
      }),
      history: createMemoryHistory({ initialEntries: [url] }),
    });
    return { router, auth };
  }

  it('is replaced in history by the detail, once and with no read', async () => {
    const { router } = routerAt('/sessions/ses-1', true);
    const replace = vi.spyOn(router.history, 'replace');
    const fetched = vi.spyOn(globalThis, 'fetch');
    await router.load();
    expect(replace).toHaveBeenCalledTimes(1);
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
    expect(router.state.location.pathname).toBe('/sessions');
    expect(router.state.matches.at(-1)?.search).toEqual({ session: 'ses-1' });
    expect(router.history.length).toBe(1);
    expect(router.history.canGoBack()).toBe(false);
  });

  it('sends a signed-out person to sign in and back to the detail', async () => {
    const { router, auth } = routerAt('/sessions/ses-1', false);
    await router.load();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toEqual({ redirect: '/sessions/ses-1' });

    auth.signedIn = true;
    await router.navigate({ href: '/sessions/ses-1', replace: true });
    expect(router.state.location.pathname).toBe('/sessions');
    expect(router.state.matches.at(-1)?.search).toEqual({ session: 'ses-1' });
    expect(router.history.length).toBe(1);
  });
});
