/**
 * The capability-gated shell nav: it renders from the caller's `/api/auth/me`
 * projection (full → every token; scoped → only covered tokens; loading → skeleton;
 * failed → a loud retryable ErrorState), and the content-area route boundary gates the
 * same way.
 */
import type { PluginContext } from '@tai42/studio-sdk';
import { doorsListKey, STUDIO_PLUGIN_API_VERSION } from '@tai42/studio-sdk';
import { __resetContributions, __resetPluginHostState } from '@tai42/studio-sdk/testing';
import { refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FEATURE_TOKENS } from './routes';
import { landAuthed, meHandler, okChannels, okPlugins, scoped } from './test-capabilities-support';
import { CORE_DOOR_REGISTRY, doorNaming } from './test-door-registry';
import { FULL_PROJECTION, installServer, renderStudio, server } from './test-harness';
import { contributionCovered, TOKEN_REQUIREMENTS, tokenCovered } from './token-requirements';

installServer();

beforeEach(() => {
  __resetContributions();
  __resetPluginHostState();
});

describe('TOKEN_REQUIREMENTS map', () => {
  it('classifies every feature token exactly once (exhaustive, no strays)', () => {
    const keys = Object.keys(TOKEN_REQUIREMENTS).sort();
    expect(keys).toEqual([...FEATURE_TOKENS].sort());
  });

  it('tokenCovered: a full projection shows every token', () => {
    for (const token of FEATURE_TOKENS) {
      expect(tokenCovered(FULL_PROJECTION, token)).toBe(true);
    }
  });

  it('tokenCovered: a scoped projection shows a token only when its route is covered', () => {
    const projection = scoped(['/api/tools']);
    expect(tokenCovered(projection, 'tools')).toBe(true);
    // `/api/tools` is a prefix, so `/api/tools/tags` etc. are covered too.
    expect(tokenCovered(projection, 'agents')).toBe(false);
    // `settings` self-limits server-side, so it is always shown.
    expect(tokenCovered(projection, 'settings')).toBe(true);
  });

  it('tokenCovered: agents is reachable via the list of any of the page’s tabs', () => {
    expect(tokenCovered(scoped(['/api/agents']), 'agents')).toBe(true);
    expect(tokenCovered(scoped(['/api/sessions']), 'agents')).toBe(true);
    expect(tokenCovered(scoped(['/api/publications']), 'agents')).toBe(true);
    expect(tokenCovered(scoped(['/api/publishing']), 'agents')).toBe(false);
  });

  it('tokenCovered: connectors is reachable via either of the page’s reads', () => {
    expect(tokenCovered(scoped(['/api/connections']), 'connectors')).toBe(true);
    expect(tokenCovered(scoped(['/api/connectors']), 'connectors')).toBe(true);
    expect(tokenCovered(scoped(['/api/tools']), 'connectors')).toBe(false);
  });

  it('tokenCovered: Media formats is reachable via the read of the places', () => {
    expect(tokenCovered(scoped(['/api/media-formats/places']), 'media-formats')).toBe(true);
    expect(tokenCovered(scoped(['/api/tools']), 'media-formats')).toBe(false);
  });

  it('tokenCovered: Variables is reachable via its own read', () => {
    expect(tokenCovered(scoped(['/api/variables']), 'variables')).toBe(true);
    expect(tokenCovered(scoped(['/api/tools']), 'variables')).toBe(false);
  });

  it('tokenCovered: My things is reachable via its own read, not the team view', () => {
    expect(tokenCovered(scoped(['/api/ownership/my-things']), 'myThings')).toBe(true);
    expect(tokenCovered(scoped(['/api/ownership/team-things']), 'myThings')).toBe(false);
  });

  it('tokenCovered: the Dashboard is reachable via its metrics or the runs index', () => {
    expect(tokenCovered(scoped(['/api/observability']), 'observability')).toBe(true);
    expect(tokenCovered(scoped(['/api/runs']), 'observability')).toBe(true);
    expect(tokenCovered(scoped(['/api/tools']), 'observability')).toBe(false);
  });

  it('tokenCovered: doors is reachable via the registry read', () => {
    expect(tokenCovered(scoped(['/api/doors']), 'doors')).toBe(true);
    expect(tokenCovered(scoped(['/api/tools']), 'doors')).toBe(false);
  });

  it('tokenCovered: publishing is reachable via the publications read', () => {
    expect(tokenCovered(scoped(['/api/publications']), 'publishing')).toBe(true);
    expect(tokenCovered(scoped(['/api/publishing']), 'publishing')).toBe(false);
  });

  it('tokenCovered: storage keys off the MANAGEMENT surface, not the always-mounted presence read', () => {
    // `/api/storage` (presence) is mounted in every deployment, so a projection that
    // reaches only it must NOT show the storage nav — the management page it opens
    // would error where no management surface is mounted. The token keys off the
    // management route `/api/storage/resources` instead.
    expect(tokenCovered(scoped(['/api/storage/resources']), 'storage')).toBe(true);
    expect(tokenCovered(scoped(['/api/storage']), 'storage')).toBe(false);
    // The templates grant's list opens the same screen.
    expect(tokenCovered(scoped(['/api/templates']), 'storage')).toBe(true);
  });

  it('contributionCovered: full shows all; absent ⇒ full-only; declared ⇒ any-of', () => {
    expect(contributionCovered(FULL_PROJECTION, undefined)).toBe(true);
    expect(contributionCovered(FULL_PROJECTION, { routes: ['/api/x'] })).toBe(true);
    const projection = scoped(['/api/special']);
    // Absent requirement is safe-by-default: hidden for a scoped session.
    expect(contributionCovered(projection, undefined)).toBe(false);
    expect(contributionCovered(projection, { routes: ['/api/special'] })).toBe(true);
    expect(contributionCovered(projection, { routes: ['/api/other'] })).toBe(false);
  });
});

describe('capability-gated nav', () => {
  it('a full projection renders every feature token (today’s nav)', async () => {
    landAuthed();
    // A representative spread across the sidebar.
    expect(await screen.findByRole('link', { name: 'Tools' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Agents' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'System' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Marketplace' })).toBeInTheDocument();
  });

  it('a scoped projection renders only covered tokens (plus always-on settings)', async () => {
    server.use(meHandler(scoped(['/api/tools', '/api/agents'])), okPlugins, okChannels);
    renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    expect(await screen.findByRole('link', { name: 'Tools' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Agents' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
    // Not covered → hidden, even though the page itself still renders by direct URL.
    expect(screen.queryByRole('link', { name: 'System' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Notifications' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Marketplace' })).toBeNull();
  });

  it('renders Media formats for a session that is no administrator', async () => {
    server.use(meHandler(scoped(['/api/media-formats/places'])), okPlugins, okChannels);
    renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    expect(await screen.findByRole('link', { name: 'Media formats' })).toBeInTheDocument();
  });

  it('renders Connectors for a session reaching the services read alone', async () => {
    server.use(meHandler(scoped(['/api/connectors'])), okPlugins, okChannels);
    renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    expect(await screen.findByRole('link', { name: 'Connectors' })).toBeInTheDocument();
  });

  it('a minimal projection renders only always-on settings', async () => {
    server.use(meHandler(scoped([])), okChannels);
    renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    expect(await screen.findByRole('link', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Tools' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Agents' })).toBeNull();
  });

  it('a /me failure renders a loud retryable ErrorState, never an optimistic full nav', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let attempts = 0;
    server.use(
      http.get('*/api/auth/me', () => {
        attempts += 1;
        return attempts === 1
          ? HttpResponse.json({ error: 'boom' }, { status: 500 })
          : HttpResponse.json({ data: FULL_PROJECTION });
      }),
      okPlugins,
      okChannels,
    );
    const user = userEvent.setup();
    renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    // Fail closed: the loud error, and NOT the nav, is shown.
    const message = await screen.findByText(
      'Your access could not be loaded. Retry to reload the navigation.',
    );
    const navError = message.closest<HTMLElement>('[role="alert"]');
    if (navError === null) throw new Error("the nav's error is no alert");
    expect(screen.queryByRole('link', { name: 'Tools' })).toBeNull();
    expect(spy).toHaveBeenCalled();

    // Retry re-fetches; the second attempt succeeds and the full nav appears.
    await user.click(within(navError).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Tools' })).toBeInTheDocument();
    expect(attempts).toBe(2);
    spy.mockRestore();
  });
});

describe('grouped nav structure', () => {
  const SECTIONS = ['Capabilities', 'Connections', 'Doors', 'Activity', 'Administration'] as const;

  const SECTION_LINKS: Record<(typeof SECTIONS)[number], readonly string[]> = {
    Capabilities: ['Tools', 'Agents', 'Presets', 'Media formats', 'Variables', 'My things'],
    Connections: ['Connectors'],
    Doors: ['Doors', 'Conversations', 'Publishing', 'Scheduling', 'Served endpoints', 'Hooks'],
    Activity: ['Interactions', 'Notifications', 'States'],
    Administration: ['Members', 'Settings', 'Storage', 'Marketplace', 'Manifest', 'System'],
  };

  it('leads with Dashboard, then renders the five sections in order with their headers', async () => {
    landAuthed();
    const nav = await screen.findByRole('navigation', { name: 'Primary' });
    // The landmark mounts with the loading skeleton; the sections follow the projection.
    await within(nav).findByRole('link', { name: 'Dashboard' });

    // The section headers appear in the approved order.
    const headers = Array.from(nav.querySelectorAll('.tai-nav-section-header')).map(
      (el) => el.textContent,
    );
    expect(headers).toEqual([...SECTIONS]);

    // Each header names its own item list (accessible group, not a fake link).
    for (const label of SECTIONS) {
      expect(within(nav).getByRole('list', { name: label })).toBeInTheDocument();
    }

    // Dashboard leads: its row precedes the first section header in the DOM.
    const dashboard = within(nav).getByRole('link', { name: 'Dashboard' });
    const firstHeader = nav.querySelector('.tai-nav-section-header');
    expect(firstHeader).not.toBeNull();
    expect(
      dashboard.compareDocumentPosition(firstHeader as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('renders every section with its links in order', async () => {
    landAuthed();
    await screen.findByRole('link', { name: 'Tools' });
    // The Doors group's registry pages land with the registry read.
    await screen.findByRole('link', { name: 'Conversations' });
    for (const section of SECTIONS) {
      const links = within(screen.getByRole('list', { name: section }))
        .getAllByRole('link')
        .map((link) => link.textContent);
      expect(links, section).toEqual([...SECTION_LINKS[section]]);
    }
  });

  it('hides a section whose items are all filtered out (no empty labelled header)', async () => {
    // Only `/api/tools` is reachable: Capabilities has a covered item (Tools), and
    // Administration shows via always-on Settings — Connections, Doors and Activity have
    // no covered item, and Dashboard's route is uncovered.
    server.use(meHandler(scoped(['/api/tools'])), okPlugins, okChannels);
    renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    await screen.findByRole('link', { name: 'Tools' });
    expect(screen.getByText('Capabilities')).toBeInTheDocument();
    expect(screen.getByText('Administration')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();

    // Fail-closed grouping: no header AND no list for a fully-filtered section.
    expect(screen.queryByText('Connections')).toBeNull();
    expect(screen.queryByText('Activity')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Connections' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Activity' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Doors' })).toBeNull();

    // The standalone Dashboard row respects the filter too.
    expect(screen.queryByRole('link', { name: 'Dashboard' })).toBeNull();
  });

  it('shows the Dashboard lead row when its route is covered', async () => {
    server.use(meHandler(scoped(['/api/observability'])), okPlugins, okChannels);
    renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });

    // Dashboard leads; the only other visible row is always-on Settings.
    expect(await screen.findByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Administration')).toBeInTheDocument();
    expect(screen.queryByText('Capabilities')).toBeNull();
  });
});

describe('the Doors group', () => {
  /** The core's doors and a plugin's, whose page the Studio does not hold. */
  const REGISTRY_WITH_RELAY = {
    doors: [...CORE_DOOR_REGISTRY.doors, doorNaming('channel:relay', 'relayLines')],
  };

  const doorsList = (): HTMLElement => screen.getByRole('list', { name: 'Doors' });

  /** The registry answers its first read, and every read after it fails with "registry down". */
  const serveRegistryThenFailReads = (): void => {
    let attempts = 0;
    server.use(
      okPlugins,
      okChannels,
      http.get('*/api/doors', () => {
        attempts += 1;
        return attempts === 1
          ? HttpResponse.json({ data: REGISTRY_WITH_RELAY })
          : HttpResponse.json({ error: 'registry down' }, { status: 500 });
      }),
    );
  };

  it("shows a token the Studio has no page for as itself, disabled, after the registry's pages", async () => {
    server.use(http.get('*/api/doors', () => HttpResponse.json({ data: REGISTRY_WITH_RELAY })));
    landAuthed();
    await screen.findByRole('link', { name: 'Conversations' });
    const noPage = within(doorsList()).getByText('relayLines (no page)');
    expect(noPage).toHaveAttribute('aria-disabled', 'true');
    expect(noPage.closest('a')).toBeNull();
    // Every page appears once: a page a section lists is never repeated in the group.
    expect(within(doorsList()).queryByRole('link', { name: 'Tools' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'States' })).toHaveLength(1);
  });

  it('holds the Doors page alone while the registry loads', async () => {
    server.use(http.get('*/api/doors', () => new Promise<never>(() => undefined)));
    landAuthed();
    await screen.findByRole('link', { name: 'Tools' });
    expect(
      within(doorsList())
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Doors']);
  });

  it('says the registry could not be loaded, and reads it again on Retry', async () => {
    // Down until Retry: a remount of the group re-reads a failed registry on its own.
    let down = true;
    let attempts = 0;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    server.use(
      http.get('*/api/doors', () => {
        attempts += 1;
        return down
          ? HttpResponse.json({ error: 'registry down' }, { status: 500 })
          : HttpResponse.json({ data: { doors: [] } });
      }),
    );
    const user = userEvent.setup();
    landAuthed();
    // The nav lands first; the group's line follows the registry read.
    await screen.findByRole('link', { name: 'Tools' });
    expect(await within(doorsList()).findByText('Doors could not be loaded.')).toBeInTheDocument();
    const failedReads = attempts;
    down = false;
    await user.click(within(doorsList()).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(within(doorsList()).queryByText('Doors could not be loaded.')).toBeNull();
    });
    expect(attempts).toBeGreaterThan(failedReads);
    spy.mockRestore();
  });

  it("keeps the group's pages over a failed re-read of the registry", async () => {
    serveRegistryThenFailReads();
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });
    const group = await screen.findByRole('list', { name: 'Doors' });
    expect(await within(group).findByText('relayLines (no page)')).toBeInTheDocument();
    refocusWindow();
    await waitFor(() => {
      expect(studio.queryClient.getQueryState(doorsListKey)?.status).toBe('error');
    });
    expect(within(doorsList()).getByText('relayLines (no page)')).toBeInTheDocument();
  });

  it("says a failed re-read of the registry once on the Doors screen, on the page's line under its header", async () => {
    serveRegistryThenFailReads();
    renderStudio({ initialPath: '/doors', sessionKey: 'k-cap' });
    expect(await screen.findByText('channel:relay')).toBeInTheDocument();
    expect(await within(doorsList()).findByText('relayLines (no page)')).toBeInTheDocument();
    refocusWindow();
    expect(await screen.findAllByRole('alert')).toHaveLength(1);
    const line = within(screen.getByRole('alert')).getByText(
      'Could not refresh doors: registry down',
    );
    const heading = screen.getByRole('heading', { level: 1, name: 'Doors' });
    expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(doorsList()).getByText('relayLines (no page)')).toBeInTheDocument();
    expect(screen.getByText('channel:relay')).toBeInTheDocument();
  });

  it("lists the registry's pages a scoped session reaches", async () => {
    server.use(meHandler(scoped(['/api/hooks', '/api/doors'])));
    landAuthed();
    const group = await screen.findByRole('list', { name: 'Doors' });
    expect(await within(group).findByRole('link', { name: 'Hooks' })).toBeInTheDocument();
    expect(within(group).queryByRole('link', { name: 'Scheduling' })).toBeNull();
  });

  it('reads no registry and shows no Doors group for a session the registry is not open to', async () => {
    let reads = 0;
    server.use(
      meHandler(scoped(['/api/hooks'])),
      okPlugins,
      okChannels,
      http.get('*/api/doors', () => {
        reads += 1;
        return HttpResponse.json({ error: 'forbidden' }, { status: 403 });
      }),
    );
    const { studio } = renderStudio({ initialPath: '/interactions', sessionKey: 'k-cap' });
    await screen.findByRole('link', { name: 'Settings' });
    expect(studio.queryClient.getQueryState(doorsListKey)).toBeUndefined();
    expect(screen.queryByRole('list', { name: 'Doors' })).toBeNull();
    expect(screen.queryByText('Doors could not be loaded.')).toBeNull();
    expect(reads).toBe(0);
  });
});

describe('route capability boundary (content-area gate)', () => {
  const okTools = http.get('*/api/tools', () => HttpResponse.json({ data: ['echo'] }));
  const okToolTags = http.get('*/api/tools/tags', () => HttpResponse.json({ data: [] }));

  const NOT_AVAILABLE = /This area isn't available for your session/;

  it('renders the page when the projection covers the route’s token', async () => {
    server.use(meHandler(scoped(['/api/tools'])), okTools, okToolTags);
    renderStudio({ initialPath: '/tools', sessionKey: 'k-cap' });

    // The Tools page renders (its heading), and the not-available panel is absent.
    expect(await screen.findByRole('heading', { name: 'Tools', level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
  });

  it('renders the page for a full projection (covers everything)', async () => {
    // A full projection also runs the plugin load pass (→ /api/plugins) and mounts the
    // interactions badge (inert SSE via the harness), so both are satisfied here.
    server.use(okTools, okToolTags, okPlugins);
    renderStudio({ initialPath: '/tools', sessionKey: 'k-cap' });

    expect(await screen.findByRole('heading', { name: 'Tools', level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
  });

  it('shows the neutral not-available panel for an uncovered token (no redirect)', async () => {
    // The projection reaches tools but not system; a direct URL to /system renders the
    // static panel instead of the page (whose reads would 403) — and never redirects.
    server.use(meHandler(scoped(['/api/tools'])), okTools, okToolTags);
    const { studio } = renderStudio({ initialPath: '/system', sessionKey: 'k-cap' });

    expect(await screen.findByText(NOT_AVAILABLE)).toBeInTheDocument();
    // No redirect: the location is still /system (the landing route may itself be
    // uncovered, so a redirect would risk a loop).
    expect(studio.router.state.location.pathname).toBe('/system');
  });

  it('shows a content skeleton while the projection is still loading', async () => {
    // A /me that never resolves keeps the projection `loading`; the content area mirrors
    // the nav skeleton rather than rendering a page whose reads may 403.
    server.use(http.get('*/api/auth/me', () => new Promise(() => undefined)));
    renderStudio({ initialPath: '/tools', sessionKey: 'k-cap' });

    expect(await screen.findByTestId('route-content-skeleton')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tools', level: 1 })).toBeNull();
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
  });

  it('shows the error with Retry in the content area on a /me failure, then the page', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let failing = true;
    server.use(
      http.get('*/api/auth/me', () =>
        failing
          ? HttpResponse.json({ error: 'boom' }, { status: 500 })
          : HttpResponse.json({ data: FULL_PROJECTION }),
      ),
      okTools,
      okToolTags,
      okPlugins,
    );
    renderStudio({ initialPath: '/tools', sessionKey: 'k-cap' });

    const content = within(await screen.findByRole('main'));
    expect(
      await content.findByText('Your access could not be loaded. Retry to reload, or sign out.'),
    ).toBeInTheDocument();
    expect(content.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(content.queryByRole('heading', { name: 'Tools', level: 1 })).toBeNull();
    expect(content.queryByText(NOT_AVAILABLE)).toBeNull();

    failing = false;
    await userEvent.click(content.getByRole('button', { name: 'Retry' }));
    expect(await content.findByRole('heading', { name: 'Tools', level: 1 })).toBeInTheDocument();
    spy.mockRestore();
  });

  it('passes a /plugins/* path through (no token → the plugin surface gates itself)', async () => {
    // A path that maps to no feature token is passed through untouched: the plugin page
    // renders (and applies its own contribution gating), never the boundary’s panel.
    const manifest = {
      name: 'acme',
      version: '1.0.0',
      api_version: STUDIO_PLUGIN_API_VERSION,
      mounts: {},
      entry: 'index.js',
      integrity: { 'index.js': 'sha384-abc' },
      contributions: { tool_panels: {}, pages: ['demo'], settings_tabs: [] },
    };
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ data: [manifest] })),
      okChannels,
    );
    const importModule = vi.fn(() =>
      Promise.resolve({
        register: (ctx: PluginContext) => {
          ctx.registerPage({
            path: 'demo',
            title: 'Demo',
            component: () => <div>secret demo page</div>,
          });
        },
      }),
    );
    renderStudio({ initialPath: '/plugins/acme/demo', sessionKey: 'k-cap', importModule });

    expect(await screen.findByText('secret demo page')).toBeInTheDocument();
    expect(screen.queryByText(NOT_AVAILABLE)).toBeNull();
  });
});
