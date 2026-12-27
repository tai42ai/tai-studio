/**
 * The Studio-plugin loader: registry fetch → dynamic import → `register(context)`
 * stages and commits contributions; a version mismatch, a genuine load failure, a
 * bundle with no `register` export, and a `register` that throws each render a LOUD
 * error card; a 401 during the registry fetch is a login redirect, never an error
 * card; and a cold deep link to a plugin page resolves through the gate (no 404 on
 * first paint). A pass that has loaded nothing belongs to the sign-in it started under,
 * and a pass the projection cannot make is settled empty. A plugin whose load never
 * settles fails loudly at the bound, and the pass goes on.
 */
import { ApiUnauthorizedError } from '@tai42/api-client';
import { type PluginContext, STUDIO_PLUGIN_API_VERSION } from '@tai42/studio-sdk';
import { getContributions, getPluginHostState } from '@tai42/studio-sdk/host';
import { __resetContributions } from '@tai42/studio-sdk/testing';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PLUGIN_LOAD_TIMEOUT_MS } from './plugin-load';
import { createPluginLoader, type ImportModule, type LoadStylesheet } from './plugin-loader';
import { FULL_PROJECTION, installServer, renderStudio, server, signIn } from './test-harness';

installServer();

beforeEach(() => {
  __resetContributions();
});

interface ManifestOverrides {
  readonly api_version?: number;
  readonly pages?: string[];
  readonly integrity?: Record<string, string>;
  readonly mounts?: Record<string, string>;
  readonly route_panels?: string[];
}

function manifest(overrides: ManifestOverrides = {}) {
  return {
    name: 'acme',
    version: '1.0.0',
    api_version: overrides.api_version ?? STUDIO_PLUGIN_API_VERSION,
    mounts: overrides.mounts ?? {},
    entry: 'index.js',
    integrity: overrides.integrity ?? { 'index.js': 'sha384-abc' },
    contributions: {
      tool_panels: {},
      pages: overrides.pages ?? ['dashboard'],
      settings_tabs: [],
      route_panels: overrides.route_panels ?? [],
    },
  };
}

/** A module whose `register` runs `body` against the host-bound context. */
function pluginModule(body: (ctx: PluginContext) => void | Promise<void> = () => undefined) {
  return Promise.resolve({ register: body });
}

const AUTH = { sessionKey: 'plugin-key' } as const;

describe('studio-plugin loader', () => {
  it('fetches the registry, imports each bundle, and registers its contributions', async () => {
    server.use(http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest()] })));

    const importModule = vi.fn((_url: string) =>
      pluginModule((ctx) => {
        ctx.registerPage({
          path: 'dashboard',
          title: 'Dashboard',
          component: () => <div>acme dashboard</div>,
        });
        ctx.registerToolPanel({ toolName: 'echo', component: () => <div>echo panel</div> });
      }),
    );

    const { studio } = renderStudio({
      ...AUTH,
      initialPath: '/plugins/acme/dashboard',
      importModule,
    });

    expect(await screen.findByText('acme dashboard')).toBeInTheDocument();
    expect(importModule).toHaveBeenCalledWith('/api/plugins/acme/studio/index.js');
    expect(getContributions().toolPanels.has('echo')).toBe(true);
    expect(studio.router.state.location.pathname).toBe('/plugins/acme/dashboard');
  });

  it('resolves same-path pages by owning plugin (no cross-plugin collision)', async () => {
    const acme = manifest();
    const globex = { ...manifest(), name: 'globex' };
    server.use(http.get('*/api/plugins', () => HttpResponse.json({ data: [acme, globex] })));

    // Both plugins register the SAME path; the registry stamps each page with its
    // owning plugin, so the URL's pluginId selects the right one.
    const importModule = vi.fn((url: string) => {
      const label = url.includes('/globex/') ? 'globex home' : 'acme home';
      return pluginModule((ctx) => {
        ctx.registerPage({
          path: 'dashboard',
          title: 'Dashboard',
          component: () => <div>{label}</div>,
        });
      });
    });

    renderStudio({ ...AUTH, initialPath: '/plugins/globex/dashboard', importModule });

    // globex's page renders — NOT acme's, which registered the same path first.
    expect(await screen.findByText('globex home')).toBeInTheDocument();
    expect(screen.queryByText('acme home')).not.toBeInTheDocument();
  });

  it('renders a loud error card on a Studio-plugin API version mismatch (never imports it)', async () => {
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest({ api_version: 0 })] })),
    );
    const importModule = vi.fn(() => pluginModule());

    renderStudio({ ...AUTH, initialPath: '/plugins/acme/dashboard', importModule });

    // Target the plugin error card by its text (the integrity banner is also an alert).
    const card = await screen.findByText(/acme.*failed to load/i);
    expect(card).toHaveTextContent(/rebuilt/i);
    expect(importModule).not.toHaveBeenCalled();
  });

  it('renders a loud error card when a bundle fails to load', async () => {
    server.use(http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest()] })));
    const importModule = vi.fn(() => Promise.reject(new Error('integrity mismatch')));

    renderStudio({ ...AUTH, initialPath: '/plugins/acme/dashboard', importModule });

    const card = await screen.findByText(/acme.*failed to load/i);
    expect(card).toHaveTextContent(/integrity mismatch/i);
  });

  it('renders a loud error card when a bundle exports no register function', async () => {
    server.use(http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest()] })));
    // A bundle that resolves to a module WITHOUT a `register` entry is a broken
    // plugin, not a silent no-op — the loader must surface it loudly.
    const importModule = vi.fn(() => Promise.resolve({ default: 'not a register export' }));

    renderStudio({ ...AUTH, initialPath: '/plugins/acme/dashboard', importModule });

    const card = await screen.findByText(/acme.*failed to load/i);
    expect(card).toHaveTextContent(/does not export a register\(context\) function/i);
  });

  it('renders a loud error card and registers nothing when a bundle register throws', async () => {
    server.use(http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest()] })));
    // The register stages a page and a panel, then throws — buffer-then-commit
    // means NONE of them land, and the failure surfaces as a loud card.
    const importModule = vi.fn(() =>
      pluginModule((ctx) => {
        ctx.registerPage({
          path: 'dashboard',
          title: 'Dashboard',
          component: () => <div>acme dashboard</div>,
        });
        ctx.registerToolPanel({ toolName: 'echo', component: () => <div>echo</div> });
        throw new Error('register blew up');
      }),
    );

    renderStudio({ ...AUTH, initialPath: '/plugins/acme/dashboard', importModule });

    const card = await screen.findByText(/acme.*failed to load/i);
    expect(card).toHaveTextContent(/register blew up/i);
    // Nothing the failed register staged was committed.
    expect(getContributions().pages).toHaveLength(0);
    expect(getContributions().toolPanels.has('echo')).toBe(false);
  });

  it('renders a loud error card and registers nothing when an async register throws after an await', async () => {
    server.use(http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest()] })));
    // The async register stages a page and a panel across an await, then rejects.
    // The loader awaits `loadPlugin`, so the rejection is caught as a loud card and
    // NONE of the staged contributions commit — no unhandled rejection, no leak.
    const importModule = vi.fn(() =>
      pluginModule(async (ctx) => {
        ctx.registerPage({
          path: 'dashboard',
          title: 'Dashboard',
          component: () => <div>acme dashboard</div>,
        });
        await Promise.resolve();
        ctx.registerToolPanel({ toolName: 'echo', component: () => <div>echo</div> });
        await Promise.resolve();
        throw new Error('async register blew up');
      }),
    );

    renderStudio({ ...AUTH, initialPath: '/plugins/acme/dashboard', importModule });

    const card = await screen.findByText(/acme.*failed to load/i);
    expect(card).toHaveTextContent(/async register blew up/i);
    expect(getContributions().pages).toHaveLength(0);
    expect(getContributions().toolPanels.has('echo')).toBe(false);
  });

  it('a 401 during the registry fetch is a login redirect, NOT an error card', async () => {
    server.use(
      http.get('*/api/plugins', () =>
        HttpResponse.json({ error: 'unauthorized' }, { status: 401 }),
      ),
    );
    const importModule = vi.fn(() => pluginModule());

    const { studio } = renderStudio({
      ...AUTH,
      initialPath: '/plugins/acme/dashboard',
      importModule,
    });

    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/login');
    });
    expect(screen.queryByText(/failed to load/i)).toBeNull();
    expect(importModule).not.toHaveBeenCalled();
    expect(studio.pluginLoader.store.getState()).toMatchObject({
      status: 'idle',
      registryError: null,
    });

    // The pass was reset, so the next one reads the registry again.
    server.use(http.get('*/api/plugins', () => HttpResponse.json({ data: [] })));
    await studio.pluginLoader.ensureLoaded();
    expect(studio.pluginLoader.store.getState().status).toBe('ready');
  });

  it('a 403 during the registry fetch is ABSENCE, NOT an error card', async () => {
    // The registry route is outside this session's capabilities: the pass completes
    // empty, so the deep-linked plugin page falls through to its neutral EmptyState
    // rather than the loud "registry could not be loaded" card.
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ error: 'forbidden' }, { status: 403 })),
    );
    const importModule = vi.fn(() => pluginModule());

    renderStudio({ ...AUTH, initialPath: '/plugins/acme/dashboard', importModule });

    expect(await screen.findByText(/Page not found/i)).toBeInTheDocument();
    expect(screen.queryByText(/registry could not be loaded/i)).toBeNull();
    expect(importModule).not.toHaveBeenCalled();
  });

  it('renders a loud not-found card when no page is registered for the path', async () => {
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest({ pages: [] })] })),
    );
    const importModule = vi.fn(() => pluginModule());

    renderStudio({ ...AUTH, initialPath: '/plugins/acme/missing', importModule });

    expect(await screen.findByText(/Page not found/i)).toBeInTheDocument();
  });

  it('commits registered nav entries readable from the registry after the pass', async () => {
    server.use(http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest()] })));
    const importModule = vi.fn(() =>
      pluginModule((ctx) => {
        ctx.registerPage({
          path: 'dashboard',
          title: 'Dashboard',
          component: () => <div>acme dashboard</div>,
        });
        ctx.registerNavEntry({ path: 'dashboard', title: 'Dashboard' });
      }),
    );

    renderStudio({ ...AUTH, initialPath: '/plugins/acme/dashboard', importModule });

    expect(await screen.findByText('acme dashboard')).toBeInTheDocument();
    const entries = getContributions().navEntries;
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ pluginId: 'acme', path: 'dashboard' });
  });

  it('hands the listing mounts and declared route panels to the plugin register', async () => {
    server.use(
      http.get('*/api/plugins', () =>
        HttpResponse.json({
          data: [
            manifest({ mounts: { synthetic: '/api/synthetic-alt' }, route_panels: ['synthetic'] }),
          ],
        }),
      ),
    );
    const bases: (string | null)[] = [];
    const importModule = vi.fn(() =>
      pluginModule((ctx) => {
        bases.push(ctx.routeBase('synthetic'), ctx.routeBase('absent'));
        ctx.registerPage({
          path: 'dashboard',
          title: 'Dashboard',
          component: () => <div>acme dashboard</div>,
        });
        ctx.registerRoutePanel({ channel: 'synthetic', title: 'Synthetic', component: () => null });
      }),
    );

    renderStudio({ ...AUTH, initialPath: '/plugins/acme/dashboard', importModule });

    expect(await screen.findByText('acme dashboard')).toBeInTheDocument();
    expect(bases).toEqual(['/api/synthetic-alt', null]);
    expect(getContributions().routePanels.get('synthetic')?.pluginId).toBe('acme');
  });

  it('a bundle whose route panels differ from its manifest fails loudly and commits nothing', async () => {
    server.use(http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest()] })));
    const importModule = vi.fn(() =>
      pluginModule((ctx) => {
        ctx.registerPage({
          path: 'dashboard',
          title: 'Dashboard',
          component: () => <div>acme dashboard</div>,
        });
        ctx.registerRoutePanel({ channel: 'synthetic', title: 'Synthetic', component: () => null });
      }),
    );

    renderStudio({ ...AUTH, initialPath: '/plugins/acme/dashboard', importModule });

    const card = await screen.findByText(/acme.*failed to load/i);
    expect(card).toHaveTextContent(
      'plugin “acme” registered route panels [synthetic] but its manifest declares []',
    );
    expect(getContributions().pages).toHaveLength(0);
  });

  it('injects manifest .css assets (sorted, exact url+integrity) BEFORE importing the JS', async () => {
    server.use(
      http.get('*/api/plugins', () =>
        HttpResponse.json({
          data: [
            manifest({
              integrity: {
                'index.js': 'sha384-js',
                'b.css': 'sha384-bbb',
                'a.css': 'sha384-aaa',
              },
            }),
          ],
        }),
      ),
    );

    const order: string[] = [];
    const loadStylesheet = vi.fn((url: string) => {
      order.push(`css:${url}`);
      return Promise.resolve(() => undefined);
    });
    const importModule = vi.fn((url: string) => {
      order.push(`import:${url}`);
      return pluginModule((ctx) => {
        ctx.registerPage({
          path: 'dashboard',
          title: 'Dashboard',
          component: () => <div>acme dashboard</div>,
        });
      });
    });

    renderStudio({
      ...AUTH,
      initialPath: '/plugins/acme/dashboard',
      importModule,
      loadStylesheet,
    });

    expect(await screen.findByText('acme dashboard')).toBeInTheDocument();
    // Lexicographic css order, each with its own integrity value, then the JS.
    expect(order).toEqual([
      'css:/api/plugins/acme/studio/a.css',
      'css:/api/plugins/acme/studio/b.css',
      'import:/api/plugins/acme/studio/index.js',
    ]);
    expect(loadStylesheet).toHaveBeenNthCalledWith(
      1,
      '/api/plugins/acme/studio/a.css',
      'sha384-aaa',
      expect.any(AbortSignal),
    );
    expect(loadStylesheet).toHaveBeenNthCalledWith(
      2,
      '/api/plugins/acme/studio/b.css',
      'sha384-bbb',
      expect.any(AbortSignal),
    );
  });

  it('never calls loadStylesheet for a plugin with no .css assets', async () => {
    server.use(http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest()] })));
    const loadStylesheet = vi.fn(() => Promise.resolve(() => undefined));
    const importModule = vi.fn(() =>
      pluginModule((ctx) => {
        ctx.registerPage({
          path: 'dashboard',
          title: 'Dashboard',
          component: () => <div>acme dashboard</div>,
        });
      }),
    );

    renderStudio({
      ...AUTH,
      initialPath: '/plugins/acme/dashboard',
      importModule,
      loadStylesheet,
    });

    expect(await screen.findByText('acme dashboard')).toBeInTheDocument();
    expect(loadStylesheet).not.toHaveBeenCalled();
  });

  it('a stylesheet failure is a loud error card: skips the JS import and removes injected links', async () => {
    server.use(
      http.get('*/api/plugins', () =>
        HttpResponse.json({
          data: [
            manifest({
              integrity: {
                'index.js': 'sha384-js',
                'a.css': 'sha384-aaa',
                'b.css': 'sha384-bbb',
              },
            }),
          ],
        }),
      ),
    );

    const removeA = vi.fn();
    // a.css injects (returns a remover); b.css fails its integrity check.
    const loadStylesheet = vi.fn((url: string) =>
      url.endsWith('a.css')
        ? Promise.resolve(removeA)
        : Promise.reject(new Error('integrity mismatch on b.css')),
    );
    const importModule = vi.fn(() => pluginModule());

    renderStudio({
      ...AUTH,
      initialPath: '/plugins/acme/dashboard',
      importModule,
      loadStylesheet,
    });

    const card = await screen.findByText(/acme.*failed to load/i);
    expect(card).toHaveTextContent(/integrity mismatch on b\.css/i);
    // The JS bundle is never imported, and the already-injected a.css is removed.
    expect(importModule).not.toHaveBeenCalled();
    expect(removeA).toHaveBeenCalledTimes(1);
  });

  it('a register that throws AFTER css injection removes the links and commits nothing', async () => {
    server.use(
      http.get('*/api/plugins', () =>
        HttpResponse.json({
          data: [manifest({ integrity: { 'index.js': 'sha384-js', 'a.css': 'sha384-aaa' } })],
        }),
      ),
    );

    const removeA = vi.fn();
    const loadStylesheet = vi.fn(() => Promise.resolve(removeA));
    const importModule = vi.fn(() =>
      pluginModule((ctx) => {
        ctx.registerPage({
          path: 'dashboard',
          title: 'Dashboard',
          component: () => <div>acme dashboard</div>,
        });
        throw new Error('register blew up after css');
      }),
    );

    renderStudio({
      ...AUTH,
      initialPath: '/plugins/acme/dashboard',
      importModule,
      loadStylesheet,
    });

    const card = await screen.findByText(/acme.*failed to load/i);
    expect(card).toHaveTextContent(/register blew up after css/i);
    // The injected stylesheet is detached and nothing the register staged commits.
    expect(removeA).toHaveBeenCalledTimes(1);
    expect(getContributions().pages).toHaveLength(0);
  });
});

const answer = (data: unknown) => HttpResponse.json({ data });
const unauthorized = () => HttpResponse.json({ error: 'unauthorized' }, { status: 401 });
const forbidden = () => HttpResponse.json({ error: 'forbidden' }, { status: 403 });

/** A promise the test settles itself, to hold an answer back. */
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

/** The acme bundle: one page and its nav entry. */
const acmeModule = () =>
  pluginModule((ctx) => {
    ctx.registerPage({
      path: 'dashboard',
      title: 'Dashboard',
      component: () => <div>acme dashboard</div>,
    });
    ctx.registerNavEntry({ path: 'dashboard', title: 'Acme nav' });
  });

/**
 * Serve the registry per key, recording the key of each read, beside a tools page and a
 * sign-out with no server session to revoke.
 */
function serveRegistry(answers: Record<string, () => Response | Promise<Response>>) {
  const registryKeys: string[] = [];
  server.use(
    http.get('*/api/plugins', ({ request }) => {
      const key = request.headers.get('x-api-key') ?? '';
      registryKeys.push(key);
      return answers[key]?.() ?? unauthorized();
    }),
    http.get('*/api/tools', () => answer([])),
    http.get('*/api/tools/tags', () => answer([])),
    http.post('*/api/auth/logout', () =>
      HttpResponse.json({ error: 'not found' }, { status: 404 }),
    ),
  );
  return registryKeys;
}

async function signOut(): Promise<void> {
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign out' }));
  await screen.findByLabelText('API key');
}

describe('a load pass across sign-ins', () => {
  it('a sign-in after the earlier key’s late registry 401 loads its own plugins (deep link)', async () => {
    const old = gate();
    const registryKeys = serveRegistry({
      'old-key': () => old.opened.then(unauthorized),
      'new-key': () => answer([manifest()]),
    });
    server.use(
      http.get('*/api/auth/me', ({ request }) =>
        request.headers.get('x-api-key') === 'old-key' ? unauthorized() : answer(FULL_PROJECTION),
      ),
    );
    const { studio } = renderStudio({
      sessionKey: 'old-key',
      initialPath: '/plugins/acme/dashboard',
      importModule: acmeModule,
    });
    const reads = vi.spyOn(studio.apiClient, 'listStudioPlugins');

    await signIn('new-key');
    await waitFor(() => {
      expect(registryKeys).toEqual(['old-key', 'new-key']);
    });
    await act(async () => {
      old.open();
      await expect(reads.mock.results[0]?.value).rejects.toBeInstanceOf(ApiUnauthorizedError);
    });

    expect(await screen.findByText('acme dashboard')).toBeInTheDocument();
    expect(registryKeys).toEqual(['old-key', 'new-key']);
  });

  it('a sign-in after the earlier key’s late registry 401 loads its own plugins (core page)', async () => {
    const oldAsked = gate();
    const old = gate();
    const fresh = gate();
    const registryKeys = serveRegistry({
      'old-key': () => {
        oldAsked.open();
        return old.opened.then(unauthorized);
      },
      'new-key': () => fresh.opened.then(() => answer([manifest()])),
    });
    server.use(
      http.get('*/api/tools', async ({ request }) => {
        if (request.headers.get('x-api-key') !== 'old-key') return answer([]);
        await oldAsked.opened;
        return unauthorized();
      }),
    );
    const { studio } = renderStudio({
      sessionKey: 'old-key',
      initialPath: '/tools',
      importModule: acmeModule,
    });
    const reads = vi.spyOn(studio.apiClient, 'listStudioPlugins');

    await signIn('new-key');
    await waitFor(() => {
      expect(registryKeys).toEqual(['old-key', 'new-key']);
    });
    // The refusal lands while the new sign-in's own read is still out.
    await act(async () => {
      old.open();
      await expect(reads.mock.results[0]?.value).rejects.toBeInstanceOf(ApiUnauthorizedError);
    });
    fresh.open();

    expect(await screen.findByRole('link', { name: 'Acme nav' })).toBeInTheDocument();
    expect(studio.pluginLoader.store.getState().status).toBe('ready');
    expect(registryKeys).toEqual(['old-key', 'new-key']);
  });

  it('a forgotten pass’s late registry answer commits nothing', async () => {
    const old = gate();
    const registryKeys = serveRegistry({
      'old-key': () => old.opened.then(() => answer([manifest()])),
      'new-key': () => answer([manifest()]),
    });
    const importModule = vi.fn(acmeModule);
    const { studio } = renderStudio({
      sessionKey: 'old-key',
      initialPath: '/tools',
      importModule,
    });
    const reads = vi.spyOn(studio.apiClient, 'listStudioPlugins');
    await waitFor(() => {
      expect(registryKeys).toEqual(['old-key']);
    });

    await signOut();
    await signIn('new-key');
    expect(await screen.findByRole('link', { name: 'Acme nav' })).toBeInTheDocument();
    await act(async () => {
      old.open();
      await reads.mock.results[0]?.value;
    });

    expect(importModule).toHaveBeenCalledTimes(1);
    expect(getContributions().pages).toHaveLength(1);
    expect(studio.pluginLoader.store.getState()).toMatchObject({
      status: 'ready',
      loaded: ['acme'],
      errors: {},
    });
    expect(registryKeys).toEqual(['old-key', 'new-key']);
  });

  it('a pass past its first bundle load stands across a sign-out', async () => {
    const bundle = gate();
    const registryKeys = serveRegistry({
      'old-key': () => answer([manifest()]),
      'new-key': () => answer([manifest()]),
    });
    const importModule = vi.fn(() => bundle.opened.then(acmeModule));
    renderStudio({ sessionKey: 'old-key', initialPath: '/tools', importModule });
    await waitFor(() => {
      expect(importModule).toHaveBeenCalledTimes(1);
    });

    await signOut();
    await signIn('new-key');
    await screen.findByRole('button', { name: 'Sign out' });
    bundle.open();

    expect(await screen.findByRole('link', { name: 'Acme nav' })).toBeInTheDocument();
    expect(importModule).toHaveBeenCalledTimes(1);
    expect(registryKeys).toEqual(['old-key']);
  });

  it('a pass that loaded nothing is forgotten at the sign-out', async () => {
    const registryKeys = serveRegistry({
      'old-key': forbidden,
      'new-key': () => answer([manifest()]),
    });
    const { studio } = renderStudio({
      sessionKey: 'old-key',
      initialPath: '/tools',
      importModule: acmeModule,
    });
    await waitFor(() => {
      expect(studio.pluginLoader.store.getState().status).toBe('ready');
    });

    await signOut();
    expect(studio.pluginLoader.store.getState().status).toBe('idle');
    await signIn('new-key');

    expect(await screen.findByRole('link', { name: 'Acme nav' })).toBeInTheDocument();
    expect(registryKeys).toEqual(['old-key', 'new-key']);
  });

  it('a plugin page whose pass loaded nothing is resolved again by the next sign-in’s pass', async () => {
    const fresh = gate();
    const registryKeys = serveRegistry({
      'old-key': forbidden,
      'new-key': () => fresh.opened.then(() => answer([manifest()])),
    });
    renderStudio({
      sessionKey: 'old-key',
      initialPath: '/plugins/acme/dashboard',
      importModule: acmeModule,
    });
    expect(await screen.findByText('Page not found')).toBeInTheDocument();

    await signOut();
    await signIn('new-key');
    await waitFor(() => {
      expect(registryKeys).toEqual(['old-key', 'new-key']);
    });
    expect(await screen.findByTestId('route-content-skeleton')).toBeInTheDocument();
    expect(screen.queryByText('Page not found')).toBeNull();
    fresh.open();

    expect(await screen.findByText('acme dashboard')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Acme nav' })).toBeInTheDocument();
    expect(registryKeys).toEqual(['old-key', 'new-key']);
  });

  it('a plugin page’s registry error gives way to the next sign-in’s page', async () => {
    const registryKeys = serveRegistry({
      'old-key': () => HttpResponse.json({ error: 'x' }, { status: 500 }),
      'new-key': () => answer([manifest()]),
    });
    server.use(
      http.get('*/api/tools', ({ request }) =>
        request.headers.get('x-api-key') === 'old-key' ? unauthorized() : answer([]),
      ),
    );
    const { studio } = renderStudio({
      sessionKey: 'old-key',
      initialPath: '/plugins/acme/dashboard',
      importModule: acmeModule,
    });
    expect(
      await screen.findByText(/The Studio-plugin registry could not be loaded/),
    ).toBeInTheDocument();

    await act(async () => {
      await expect(studio.apiClient.listTools()).rejects.toBeInstanceOf(ApiUnauthorizedError);
    });
    await signIn('new-key');

    expect(await screen.findByText('acme dashboard')).toBeInTheDocument();
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    expect(registryKeys).toEqual(['old-key', 'new-key']);
  });

  it('a credential replacing a live one ends that sign-in’s unloaded pass', async () => {
    const oldRegistry = gate();
    const oldProjection = gate();
    const exchange = gate();
    const registryKeys = serveRegistry({
      'old-key': () => oldRegistry.opened.then(unauthorized),
      'new-key': () => answer([manifest()]),
    });
    server.use(
      http.get('*/api/auth/me', ({ request }) =>
        request.headers.get('x-api-key') === 'old-key'
          ? oldProjection.opened.then(unauthorized)
          : answer(FULL_PROJECTION),
      ),
      http.post('*/api/login/sso/exchange', async () => {
        await exchange.opened;
        return answer({ token: 'new-key', user_id: 'u9' });
      }),
    );
    const { studio } = renderStudio({
      sessionKey: 'old-key',
      initialPath: '/login?sso=code&redirect=%2Fplugins%2Facme%2Fdashboard',
      importModule: acmeModule,
    });
    const reads = vi.spyOn(studio.apiClient, 'listStudioPlugins');
    // The page waits on /login for the exchange, so the old key's pass is asked for directly.
    void studio.pluginLoader.ensureLoaded();
    await waitFor(() => {
      expect(registryKeys).toEqual(['old-key']);
    });
    studio.queryClient.setQueryData(['held-by-old-key'], 1);

    exchange.open();
    await waitFor(() => {
      expect(registryKeys).toEqual(['old-key', 'new-key']);
    });
    expect(studio.queryClient.getQueryData(['held-by-old-key'])).toBeUndefined();
    await act(async () => {
      oldRegistry.open();
      oldProjection.open();
      await expect(reads.mock.results[0]?.value).rejects.toBeInstanceOf(ApiUnauthorizedError);
    });

    expect(await screen.findByRole('link', { name: 'Acme nav' })).toBeInTheDocument();
    expect(studio.pluginLoader.store.getState().status).toBe('ready');
    expect(getContributions().pages).toHaveLength(1);
    expect(registryKeys).toEqual(['old-key', 'new-key']);
  });

  it('a remembered key’s first mount under StrictMode reads the registry once', async () => {
    const registryKeys = serveRegistry({ 'old-key': () => answer([manifest()]) });
    renderStudio({
      sessionKey: 'old-key',
      initialPath: '/plugins/acme/dashboard',
      importModule: acmeModule,
      strictMode: true,
    });

    expect(await screen.findByText('acme dashboard')).toBeInTheDocument();
    expect(registryKeys).toEqual(['old-key']);
  });
});

describe('a pass the projection cannot make', () => {
  function makeLoader() {
    const listStudioPlugins = vi.fn().mockResolvedValue([manifest()]);
    const loader = createPluginLoader({
      api: { listStudioPlugins },
      importModule: () => pluginModule(),
      loadStylesheet: () => Promise.resolve(() => undefined),
    });
    return { loader, listStudioPlugins };
  }

  it('is settled ready and empty, with no registry read', () => {
    const { loader, listStudioPlugins } = makeLoader();

    loader.settleWithoutPass();

    expect(getPluginHostState()).toEqual({
      status: 'ready',
      loaded: [],
      plugins: [],
      errors: {},
      registryError: null,
    });
    expect(listStudioPlugins).not.toHaveBeenCalled();
  });

  it('still reads the registry when a door asks', async () => {
    const { loader, listStudioPlugins } = makeLoader();
    loader.settleWithoutPass();

    await loader.ensureLoaded();

    expect(listStudioPlugins).toHaveBeenCalledTimes(1);
    expect(getPluginHostState()).toMatchObject({ status: 'ready', loaded: ['acme'] });
  });

  it('changes nothing during a pass or after it', async () => {
    const { loader } = makeLoader();
    const pass = loader.ensureLoaded();

    loader.settleWithoutPass();
    expect(getPluginHostState().status).toBe('loading');

    await pass;
    loader.settleWithoutPass();
    expect(getPluginHostState()).toMatchObject({ status: 'ready', loaded: ['acme'] });
  });

  it('is forgotten when its sign-in ends', () => {
    const { loader } = makeLoader();
    loader.settleWithoutPass();

    loader.forgetUnloadedPass();

    expect(getPluginHostState().status).toBe('idle');
  });

  it('is settled by the shell under a projection without the registry route', async () => {
    const registryRead = vi.fn();
    server.use(
      http.get('*/api/auth/me', () =>
        HttpResponse.json({
          data: {
            ...FULL_PROJECTION,
            admin: false,
            scopes: ['tools'],
            routes: [{ path: '/api/tools', methods: ['GET'] }],
          },
        }),
      ),
      http.get('*/api/plugins', () => {
        registryRead();
        return HttpResponse.json({ data: [manifest()] });
      }),
      http.get('*/api/tools', () => HttpResponse.json({ data: [] })),
      http.get('*/api/tools/tags', () => HttpResponse.json({ data: [] })),
    );

    renderStudio({ ...AUTH, initialPath: '/tools' });

    await waitFor(() => {
      expect(getPluginHostState().status).toBe('ready');
    });
    expect(registryRead).not.toHaveBeenCalled();
  });
});

describe('the bound on one plugin’s load', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** One page, so what a plugin committed is told by its page's owner. */
  const registerDashboard = (ctx: PluginContext) => {
    ctx.registerPage({ path: 'dashboard', title: 'Dashboard', component: () => null });
  };

  /** A pass over acme, whose one stylesheet and bundle the test holds, and globex behind it. */
  function startPass(acme: { importModule?: ImportModule; loadStylesheet?: LoadStylesheet }) {
    const removeStylesheet = vi.fn();
    const importModule = vi.fn<ImportModule>((url) =>
      url.includes('/acme/') && acme.importModule !== undefined
        ? acme.importModule(url)
        : pluginModule(registerDashboard),
    );
    const loader = createPluginLoader({
      api: {
        listStudioPlugins: vi
          .fn()
          .mockResolvedValue([
            manifest({ integrity: { 'index.js': 'sha384-js', 'a.css': 'sha384-aaa' } }),
            { ...manifest(), name: 'globex' },
          ]),
      },
      importModule,
      loadStylesheet: acme.loadStylesheet ?? (() => Promise.resolve(removeStylesheet)),
    });
    return { loader, pass: loader.ensureLoaded(), importModule, removeStylesheet };
  }

  /** The pass is held until the bound, then ends with acme failed loudly and globex loaded. */
  async function expectAcmeEndsAtTheBound({ loader, pass }: ReturnType<typeof startPass>) {
    await vi.advanceTimersByTimeAsync(PLUGIN_LOAD_TIMEOUT_MS - 1);
    expect(loader.store.getState().status).toBe('loading');

    await vi.advanceTimersByTimeAsync(1);
    await pass;
    expect(loader.store.getState()).toMatchObject({
      status: 'ready',
      loaded: ['globex'],
      errors: { acme: 'plugin did not finish loading within 120 s' },
    });
    expect(getContributions().pages.map((page) => page.pluginId)).toEqual(['globex']);
  }

  it('ends a register that never settles; its late end commits nothing', async () => {
    const held = gate();
    const started = startPass({
      importModule: () =>
        pluginModule((ctx) => {
          registerDashboard(ctx);
          return held.opened;
        }),
    });

    await expectAcmeEndsAtTheBound(started);
    expect(started.removeStylesheet).toHaveBeenCalledTimes(1);

    held.open();
    await vi.advanceTimersByTimeAsync(0);
    expect(getContributions().pages.map((page) => page.pluginId)).toEqual(['globex']);
  });

  it('ends an import that never settles; a module that lands late is never registered', async () => {
    const held = gate();
    const register = vi.fn(registerDashboard);
    const started = startPass({ importModule: () => held.opened.then(() => ({ register })) });

    await expectAcmeEndsAtTheBound(started);
    expect(started.removeStylesheet).toHaveBeenCalledTimes(1);

    held.open();
    await vi.advanceTimersByTimeAsync(0);
    expect(register).not.toHaveBeenCalled();
  });

  it('ends a stylesheet that never settles, before any import of its bundle', async () => {
    const removed = vi.fn();
    const started = startPass({
      loadStylesheet: (_url, _integrity, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            removed();
            reject(signal.reason as Error);
          });
        }),
    });

    await expectAcmeEndsAtTheBound(started);
    expect(removed).toHaveBeenCalledTimes(1);
    expect(started.importModule.mock.calls).toEqual([['/api/plugins/globex/studio/index.js']]);
  });

  it('leaves no timer behind a plugin that loads or fails within the bound', async () => {
    const { loader, pass } = startPass({ importModule: () => Promise.reject(new Error('broken')) });

    await pass;

    expect(loader.store.getState()).toMatchObject({
      status: 'ready',
      loaded: ['globex'],
      errors: { acme: 'broken' },
    });
    expect(vi.getTimerCount()).toBe(0);
  });
});
