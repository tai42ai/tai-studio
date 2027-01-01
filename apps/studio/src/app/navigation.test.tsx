/**
 * The shell's navigation contract: the `PATH` map binds every route token, and the
 * `NavigationContextValue` resolves tokens → hrefs (what an `AppLink` anchors to)
 * and drives real client-side transitions.
 */
import type { PluginContext, RouteToken } from '@tai42/studio-sdk';
import { STUDIO_PLUGIN_API_VERSION } from '@tai42/studio-sdk';
import { getPluginHostState } from '@tai42/studio-sdk/host';
import { __resetContributions, __resetPluginHostState } from '@tai42/studio-sdk/testing';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { createNavigation } from './navigation';
import { createPluginLoader } from './plugin-loader';
import { buildRouter } from './router';
import { PATH } from './routes';
import { installServer, renderStudio, server } from './test-harness';

installServer();

function makeNav() {
  const loader = createPluginLoader({
    api: { listStudioPlugins: () => Promise.resolve([]) },
    importModule: () => Promise.resolve(undefined),
    loadStylesheet: () => Promise.resolve(() => undefined),
  });
  const router = buildRouter({
    plugins: loader,
    getAuth: () => ({
      token: null,
      isAuthenticated: false,
      login: () => undefined,
      logout: () => undefined,
    }),
  });
  return createNavigation(router);
}

describe('shell navigation', () => {
  it('resolvePath binds every RouteToken to its PATH entry', () => {
    const nav = makeNav();
    const tokens = Object.keys(PATH) as RouteToken[];
    for (const token of tokens) {
      const href = nav.resolvePath(token);
      expect(href).toBe(PATH[token]);
    }
  });

  it('resolvePath encodes typed search params into the href', () => {
    const nav = makeNav();
    expect(nav.resolvePath('tools', { tool: 'echo' })).toBe('/tools?tool=echo');
    expect(nav.resolvePath('agents', { tab: 'sessions', open: 'writer' })).toBe(
      '/agents?tab=sessions&open=writer',
    );
    expect(nav.resolvePath('connectors', { connector: 'acme', connect: 1 })).toBe(
      '/connectors?connector=acme&connect=1',
    );
    expect(nav.resolvePath('storage', { id: 'welcome.md' })).toBe('/storage?id=welcome.md');
  });

  it('mounts the Sessions tab of the Agents page on the filters its address holds', async () => {
    const queries: string[] = [];
    server.use(
      http.get('*/api/sessions', ({ request }) => {
        queries.push(new URL(request.url).search);
        return HttpResponse.json({ data: { items: [], total: 0 } });
      }),
      http.get('*/api/me/limits', () => HttpResponse.json({ error: 'away' }, { status: 503 })),
      http.get('*/api/agents', () => HttpResponse.json({ data: { items: [], total: 0 } })),
    );
    renderStudio({
      initialPath: '/agents?tab=sessions&state=idle&agent=writer',
      sessionKey: 'k-nav',
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Agents' })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Sessions' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('No sessions match these filters')).toBeVisible();
    expect(queries).toEqual(['?state=idle&agent=writer']);
    expect(screen.getByRole('link', { name: 'Agents' })).toHaveAttribute('aria-current', 'page');
  });

  it('mounts the Apps tab of the Agents page, whose "New app…" makes a publication', async () => {
    server.use(
      http.get('*/api/publications', () => HttpResponse.json({ data: { items: [] } })),
      http.get('*/api/publishing', () => HttpResponse.json({ error: 'away' }, { status: 503 })),
      http.get('*/api/me/limits', () => HttpResponse.json({ error: 'away' }, { status: 503 })),
    );
    renderStudio({ initialPath: '/agents?tab=apps', sessionKey: 'k-nav' });
    expect(await screen.findByText('No apps yet.')).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Apps' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'New app…' }));
    expect(await screen.findByRole('dialog', { name: 'New publication' })).toBeVisible();
  });

  it("opens an app's page, whose way back leads to the Apps tab", async () => {
    server.use(
      http.get('*/api/publications/notes', () =>
        HttpResponse.json({ error: 'away' }, { status: 503 }),
      ),
      http.get('*/api/publishing', () => HttpResponse.json({ error: 'away' }, { status: 503 })),
    );
    renderStudio({ initialPath: '/agents?tab=apps&app=notes', sessionKey: 'k-nav' });
    expect(await screen.findByRole('heading', { level: 1, name: 'notes' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to apps' })).toHaveAttribute(
      'href',
      '/agents?tab=apps',
    );
  });

  it.each([
    [
      '/connectors/acme_files?connect=1&ask=ask-9',
      { connector: 'acme_files', connect: 1, ask: 'ask-9' },
    ],
    ['/connectors/acme_files', { connector: 'acme_files' }],
    ['/connectors/acme%2Ffiles?connect=yes', { connector: 'acme/files' }],
  ])("opens a connector's own address %s on the Connectors screen", async (initialPath, search) => {
    const { studio } = renderStudio({ initialPath, sessionKey: 'k-nav' });
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/connectors');
    });
    expect(studio.router.state.location.search).toEqual(search);
    const pages = within(await screen.findByRole('list', { name: 'Connections' }));
    expect(pages.getByRole('link', { name: 'Connectors' })).toHaveAttribute('aria-current', 'page');
  });

  it('mounts My things at its address, the last page of Capabilities', async () => {
    server.use(
      http.get('*/api/ownership/my-things', () =>
        HttpResponse.json({ data: { kinds: [], items: [], next: null } }),
      ),
    );
    renderStudio({ initialPath: '/my-things', sessionKey: 'k-nav' });
    expect(await screen.findByRole('heading', { level: 1, name: 'My things' })).toBeVisible();
    const pages = within(await screen.findByRole('list', { name: 'Capabilities' }));
    expect(pages.getAllByRole('link').at(-1)).toHaveTextContent('My things');
  });

  it('mounts Media formats at its address, after Presets in Capabilities', async () => {
    renderStudio({ initialPath: '/media-formats', sessionKey: 'k-nav' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Media formats' })).toBeVisible();
    const pages = within(await screen.findByRole('list', { name: 'Capabilities' }));
    const names = pages.getAllByRole('link').map((link) => link.textContent);
    expect(names[names.indexOf('Presets') + 1]).toBe('Media formats');
    expect(pages.getByRole('link', { name: 'Media formats' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('mounts Variables at its address, after Media formats in Capabilities', async () => {
    server.use(http.get('*/api/variables', () => HttpResponse.json({ data: { items: [] } })));
    renderStudio({ initialPath: '/variables', sessionKey: 'k-nav' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Variables' })).toBeVisible();
    const pages = within(await screen.findByRole('list', { name: 'Capabilities' }));
    const names = pages.getAllByRole('link').map((link) => link.textContent);
    expect(names[names.indexOf('Media formats') + 1]).toBe('Variables');
    expect(pages.getByRole('link', { name: 'Variables' })).toHaveAttribute('aria-current', 'page');
  });

  it('resolvePluginPath builds a plugin deep-link href with the sub-path and search', () => {
    const nav = makeNav();
    // Plugin paths are runtime contributions resolved through the catch-all route,
    // never a RouteToken — so they carry a pluginId, a page path, an optional sub-path
    // remainder, and an open search bag.
    expect(nav.resolvePluginPath('acme', 'reports')).toBe('/plugins/acme/reports');
    expect(nav.resolvePluginPath('acme', 'reports', 'myreport')).toBe(
      '/plugins/acme/reports/myreport',
    );
    expect(nav.resolvePluginPath('acme', 'reports', 'myreport', { dir: 'eu' })).toBe(
      '/plugins/acme/reports/myreport?dir=eu',
    );
  });

  it('navigatePlugin drives the router to the plugin deep link', async () => {
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ data: [] })),
      http.get('*/api/tools', () => HttpResponse.json({ data: [] })),
      http.get('*/api/tools/tags', () => HttpResponse.json({ data: [] })),
    );
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-nav-plugin' });
    await screen.findByRole('link', { name: 'Tools' });
    studio.navigation.navigatePlugin('acme', 'reports', 'myreport', { dir: 'eu' });
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/plugins/acme/reports/myreport');
      expect(studio.router.state.location.searchStr).toBe('?dir=eu');
    });
  });

  // A page that rewrites its own URL — the conversations monitor repairing a
  // `thread` with no `route` — must not leave the URL it rewrote one Back away,
  // or Back returns to it, it rewrites again, and the page cannot be left.
  it('replaces the history entry instead of pushing one when the caller asks', async () => {
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ data: [] })),
      http.get('*/api/tools', () => HttpResponse.json({ data: [] })),
      http.get('*/api/tools/tags', () => HttpResponse.json({ data: [] })),
      http.get('*/api/conversations', () => HttpResponse.json({ data: { items: [], total: 0 } })),
    );
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-nav-replace' });
    await screen.findByRole('link', { name: 'Tools' });
    const depth = studio.router.history.length;

    studio.navigation.navigate('conversations', { route: 'a' });
    await waitFor(() => {
      expect(studio.router.state.location.searchStr).toBe('?route=a');
    });
    expect(studio.router.history.length).toBe(depth + 1);

    studio.navigation.navigate('conversations', { route: 'b' }, { replace: true });
    await waitFor(() => {
      expect(studio.router.state.location.searchStr).toBe('?route=b');
    });
    expect(studio.router.history.length).toBe(depth + 1);
  });

  it('renders sidebar AppLinks with resolved hrefs and navigate drives the router', async () => {
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ data: [] })),
      http.get('*/api/tools', () => HttpResponse.json({ data: [] })),
      http.get('*/api/tools/tags', () => HttpResponse.json({ data: [] })),
    );

    const user = userEvent.setup();
    // Land authenticated on /interactions (its page makes no GET on mount).
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-nav' });

    const toolsLink = await screen.findByRole('link', { name: 'Tools' });
    expect(toolsLink).toHaveAttribute('href', '/tools');
    expect(screen.getByRole('link', { name: 'System' })).toHaveAttribute('href', '/system');
    expect(screen.getByRole('link', { name: 'Presets' })).toHaveAttribute('href', '/presets');

    await user.click(toolsLink);
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/tools');
    });
  });
});

describe('shell plugin nav', () => {
  beforeEach(() => {
    __resetContributions();
    __resetPluginHostState();
  });

  interface NavManifestOptions {
    readonly pages?: string[];
  }

  function pluginManifest(options: NavManifestOptions = {}) {
    return {
      name: 'acme',
      version: '1.0.0',
      api_version: STUDIO_PLUGIN_API_VERSION,
      mounts: {},
      entry: 'index.js',
      integrity: { 'index.js': 'sha384-abc' },
      contributions: {
        tool_panels: {},
        pages: options.pages ?? ['demo'],
        settings_tabs: [],
      },
    };
  }

  /** Serve one plugin manifest plus the read-only GETs the landed pages make. */
  function serveShell(pages?: string[]): void {
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ data: [pluginManifest({ pages })] })),
      http.get('*/api/tools', () => HttpResponse.json({ data: [] })),
      http.get('*/api/tools/tags', () => HttpResponse.json({ data: [] })),
    );
  }

  const Icon = (): ReactElement => <svg data-testid="nav-icon-svg" />;

  function registerPageAndNav(withIcon: boolean) {
    return (ctx: PluginContext): void => {
      ctx.registerPage({ path: 'demo', title: 'Demo', component: () => <div>demo page</div> });
      ctx.registerNavEntry({
        path: 'demo',
        title: 'Reference',
        ...(withIcon ? { icon: Icon } : {}),
      });
    };
  }

  it('renders a registered nav entry in the generic Plugins section with its icon box and href', async () => {
    serveShell();
    const importModule = vi.fn(() => Promise.resolve({ register: registerPageAndNav(true) }));

    renderStudio({ initialPath: '/interactions', sessionKey: 'k-nav', importModule });

    const link = await screen.findByRole('link', { name: 'Reference' });
    expect(link).toHaveAttribute('href', '/plugins/acme/demo');
    // The entry lands in the single generic "Plugins" section, whose header names its
    // list — never a per-plugin section headed by the raw id, and never a separate
    // "Plugins" navigation landmark.
    expect(screen.queryByRole('navigation', { name: 'Plugins' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'acme' })).toBeNull();
    const list = screen.getByRole('list', { name: 'Plugins' });
    expect(within(list).getByRole('link', { name: 'Reference' })).toBe(link);
    // The icon renders in an aria-hidden slot (its accessible name stays the title).
    const iconBox = link.querySelector('[aria-hidden="true"]');
    expect(iconBox).not.toBeNull();
    expect(iconBox?.querySelector('[data-testid="nav-icon-svg"]')).not.toBeNull();
    // Core nav is unaffected.
    expect(screen.getByRole('link', { name: 'Tools' })).toHaveAttribute('href', '/tools');
  });

  it('gives the plugin nav icon box NO inline margin, so the icon gap is the row gap', async () => {
    serveShell();
    const importModule = vi.fn(() => Promise.resolve({ register: registerPageAndNav(true) }));

    renderStudio({ initialPath: '/interactions', sessionKey: 'k-nav', importModule });

    const link = await screen.findByRole('link', { name: 'Reference' });
    const iconBox = link.querySelector<HTMLElement>('[aria-hidden="true"]');
    expect(iconBox).not.toBeNull();
    // `.tai-nav-link` is a flex row that already sets the icon-to-label gap from
    // the spacing scale; any margin beside the icon is ADDITIVE and would set the
    // plugin row apart from every other nav row. The declaration is read off the
    // element rather than checked property by property, so a logical or shorthand
    // margin is caught too.
    const declared = Array.from(iconBox?.style ?? []);
    expect(declared.filter((property) => property.startsWith('margin'))).toEqual([]);
    // The box IS styled inline, so an empty declaration cannot pass vacuously.
    expect(declared.length).toBeGreaterThan(0);
  });

  it('drives the SDK plugin host state to ready as the load pass commits the nav entry', async () => {
    serveShell();
    const importModule = vi.fn(() => Promise.resolve({ register: registerPageAndNav(true) }));

    renderStudio({ initialPath: '/interactions', sessionKey: 'k-nav', importModule });

    // The nav link renders only once the pass commits; the mirrored host state that
    // feature pages read (via the SDK, not this app shell) reaches 'ready' with it.
    await screen.findByRole('link', { name: 'Reference' });
    expect(getPluginHostState().status).toBe('ready');
  });

  it('renders an empty fallback glyph box when a nav entry has no icon', async () => {
    serveShell();
    const importModule = vi.fn(() => Promise.resolve({ register: registerPageAndNav(false) }));

    renderStudio({ initialPath: '/interactions', sessionKey: 'k-nav', importModule });

    const link = await screen.findByRole('link', { name: 'Reference' });
    // A no-icon entry keeps the fixed glyph box so its label aligns with the
    // iconned rows — but the box is empty (no icon element inside).
    const box = link.querySelector('[aria-hidden="true"]');
    expect(box).not.toBeNull();
    expect(box?.querySelector('svg')).toBeNull();
  });

  it('marks the plugin nav link aria-current on its own active path', async () => {
    serveShell();
    const importModule = vi.fn(() => Promise.resolve({ register: registerPageAndNav(true) }));

    renderStudio({ initialPath: '/plugins/acme/demo', sessionKey: 'k-nav', importModule });

    const link = await screen.findByRole('link', { name: 'Reference' });
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('marks ONLY the longest-prefix entry when nested nav entries share a prefix', async () => {
    serveShell(['reports', 'reports/detail']);
    // A plugin registers two nested pages + nav entries whose hrefs are prefixes of
    // one another. Both pages accept a sub-path so the deep link resolves cleanly.
    const register = (ctx: PluginContext): void => {
      ctx.registerPage({
        path: 'reports',
        title: 'Reports',
        component: () => <div>reports page</div>,
        params: { parseParams: (remainder) => ({ rest: remainder }) },
      });
      ctx.registerPage({
        path: 'reports/detail',
        title: 'Reports detail',
        component: () => <div>reports detail page</div>,
        params: { parseParams: (remainder) => ({ rest: remainder }) },
      });
      ctx.registerNavEntry({ path: 'reports', title: 'Reports' });
      ctx.registerNavEntry({ path: 'reports/detail', title: 'Detail' });
    };
    const importModule = vi.fn(() => Promise.resolve({ register }));

    renderStudio({
      initialPath: '/plugins/acme/reports/detail/x',
      sessionKey: 'k-nav',
      importModule,
    });

    const list = await screen.findByRole('list', { name: 'Plugins' });
    const detailLink = within(list).getByRole('link', { name: 'Detail' });
    const reportsLink = within(list).getByRole('link', { name: 'Reports' });
    // The deep path sits under BOTH hrefs, but aria-current marks EXACTLY the
    // deepest match (`reports/detail`) — never both, so a single winner is announced.
    expect(detailLink).toHaveAttribute('aria-current', 'page');
    expect(reportsLink).not.toHaveAttribute('aria-current');
  });

  it('still highlights a lone nav entry on a deep sub-path (no nesting)', async () => {
    serveShell(['reports']);
    const register = (ctx: PluginContext): void => {
      ctx.registerPage({
        path: 'reports',
        title: 'Reports',
        component: () => <div>reports page</div>,
        params: { parseParams: (remainder) => ({ rest: remainder }) },
      });
      ctx.registerNavEntry({ path: 'reports', title: 'Reports' });
    };
    const importModule = vi.fn(() => Promise.resolve({ register }));

    renderStudio({
      initialPath: '/plugins/acme/reports/deep',
      sessionKey: 'k-nav',
      importModule,
    });

    // The ordinary case is unchanged: a deep sub-path still highlights its one entry.
    const link = await screen.findByRole('link', { name: 'Reports' });
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('omits the Plugins nav entirely when no plugin registered a nav entry', async () => {
    serveShell();
    // The plugin registers a page but NO nav entry.
    const importModule = vi.fn(() =>
      Promise.resolve({
        register: (ctx: PluginContext) => {
          ctx.registerPage({ path: 'demo', title: 'Demo', component: () => <div>demo page</div> });
        },
      }),
    );

    renderStudio({ initialPath: '/interactions', sessionKey: 'k-nav', importModule });

    // Wait for the load pass to settle (core nav is always present).
    const toolsLink = await screen.findByRole('link', { name: 'Tools' });
    expect(toolsLink).toBeInTheDocument();
    // No empty Plugins section (no header/list), no landmark, no stray plugin link.
    expect(screen.queryByRole('list', { name: 'Plugins' })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Plugins' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Reference' })).toBeNull();
  });
});

describe('shell plugin entry-state channel', () => {
  function serveEmpty(): void {
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ data: [] })),
      http.get('*/api/tools', () => HttpResponse.json({ data: [] })),
      http.get('*/api/tools/tags', () => HttpResponse.json({ data: [] })),
    );
  }

  /** The per-plugin slot map on the current history entry, or {} when absent. */
  function slots(state: unknown): Record<string, unknown> {
    if (state !== null && typeof state === 'object') {
      const bag = (state as Record<string, unknown>).studioPluginEntryState;
      if (bag !== null && typeof bag === 'object') return bag as Record<string, unknown>;
    }
    return {};
  }

  it('navigatePluginWithOptions writes the plugin state slot onto the pushed entry', async () => {
    serveEmpty();
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-es-push' });
    await screen.findByRole('link', { name: 'Tools' });
    const nav = studio.navigation.navigatePluginWithOptions;
    expect(nav).toBeDefined();
    if (nav === undefined) throw new Error('host is missing navigatePluginWithOptions');

    nav('acme', 'reports', 'myreport', { dir: 'eu' }, { state: { sel: 3 } });
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/plugins/acme/reports/myreport');
    });
    expect(studio.router.state.location.searchStr).toBe('?dir=eu');
    // The state rides history.state under the plugin's own namespace slot.
    expect(slots(studio.router.state.location.state)).toEqual({ acme: { sel: 3 } });
  });

  it('a replace preserves other plugins slots while writing only the target slot', async () => {
    serveEmpty();
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-es-replace' });
    await screen.findByRole('link', { name: 'Tools' });
    const nav = studio.navigation.navigatePluginWithOptions;
    if (nav === undefined) throw new Error('host is missing navigatePluginWithOptions');

    // Push acme's page carrying acme's slot.
    nav('acme', 'reports', 'a', undefined, { state: { a: 1 } });
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/plugins/acme/reports/a');
    });
    // REPLACE the current entry with beta's page + beta's slot: acme's slot on the same
    // entry is merge-preserved, and only beta's TARGET slot is (re)written.
    nav('beta', 'grid', 'b', undefined, { replace: true, state: { b: 2 } });
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/plugins/beta/grid/b');
    });
    expect(slots(studio.router.state.location.state)).toEqual({ acme: { a: 1 }, beta: { b: 2 } });
  });

  it('updatePluginEntryState rewrites the current entry in place (URL unchanged)', async () => {
    serveEmpty();
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-es-update' });
    await screen.findByRole('link', { name: 'Tools' });
    const nav = studio.navigation.navigatePluginWithOptions;
    const update = studio.navigation.updatePluginEntryState;
    if (nav === undefined || update === undefined) {
      throw new Error('host is missing the entry-state channel');
    }

    nav('acme', 'reports', 'x', undefined, { state: { sel: 1 } });
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/plugins/acme/reports/x');
    });
    const hrefBefore = studio.router.state.location.href;
    const depth = studio.router.history.length;

    update('acme', { sel: 2 });
    await waitFor(() => {
      expect(slots(studio.router.state.location.state)).toEqual({ acme: { sel: 2 } });
    });
    // In place: same URL, no new history entry.
    expect(studio.router.state.location.href).toBe(hrefBefore);
    expect(studio.router.history.length).toBe(depth);
  });

  it('updatePluginEntryState keeps the section anchor and does not scroll to it', async () => {
    serveEmpty();
    const { studio } = renderStudio({
      initialPath: '/plugins/acme/reports?dir=eu#totals',
      sessionKey: 'k-es-hash',
    });
    await screen.findByRole('link', { name: 'Tools' });
    const update = studio.navigation.updatePluginEntryState;
    if (update === undefined) throw new Error('host is missing updatePluginEntryState');
    const section = document.createElement('section');
    section.id = 'totals';
    const scrollIntoView = vi.fn();
    section.scrollIntoView = scrollIntoView;
    document.body.append(section);
    onTestFinished(() => {
      section.remove();
    });

    update('acme', { sel: 2 });
    await waitFor(() => {
      expect(slots(studio.router.state.location.state)).toEqual({ acme: { sel: 2 } });
    });
    await waitFor(() => {
      expect(studio.router.state.status).toBe('idle');
    });
    expect(studio.router.state.location.href).toBe('/plugins/acme/reports?dir=eu#totals');
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('namespace isolation: two plugins hold distinct slots on one entry without collision', async () => {
    serveEmpty();
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-es-iso' });
    await screen.findByRole('link', { name: 'Tools' });
    const nav = studio.navigation.navigatePluginWithOptions;
    const update = studio.navigation.updatePluginEntryState;
    if (nav === undefined || update === undefined) {
      throw new Error('host is missing the entry-state channel');
    }

    nav('acme', 'reports', 'x', undefined, { state: { a: 1 } });
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/plugins/acme/reports/x');
    });
    // A second plugin writes its own slot onto the SAME entry; neither clobbers the other.
    update('beta', { b: 2 });
    await waitFor(() => {
      expect(slots(studio.router.state.location.state)).toEqual({
        acme: { a: 1 },
        beta: { b: 2 },
      });
    });
  });
});
