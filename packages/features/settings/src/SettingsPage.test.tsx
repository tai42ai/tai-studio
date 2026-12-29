import type { ApiClient, SettingsSchema } from '@tai42/api-client';
import type { SettingsTabProps } from '@tai42/studio-sdk';
import { loadPlugin, setPluginHostState } from '@tai42/studio-sdk/host';
import {
  __resetContributions,
  __resetPluginHostState,
  pluginHostStateAt,
} from '@tai42/studio-sdk/testing';
import { refocusWindow, reportHeading } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SettingsPage } from './SettingsPage';
import { pageClient } from './test-settings-page';
import {
  clickWhenInteractable,
  fullProjection,
  renderWithProviders,
  scopedProjection,
} from './test-utils';

/** No route mounts and no declared route panels: the host inputs of a plugin that contributes none. */
const NO_HOST_INPUTS = { mounts: {}, declaredRoutePanels: [] };

interface StubMethods {
  readonly getConfigMode: ApiClient['getConfigMode'];
  readonly getSettingsSchema?: ApiClient['getSettingsSchema'];
  readonly getEnvConfig?: ApiClient['getEnvConfig'];
  readonly listBackupSections?: ApiClient['listBackupSections'];
}

/** A stub client exposing the reads the page and its default tab consume. */
function stubClient(methods: StubMethods): ApiClient {
  return methods as unknown as ApiClient;
}

const emptySchema = (): Promise<SettingsSchema> => Promise.resolve({ groups: [] });

// The registry and the host-state store are module singletons; reset both after
// every case so a seeded plugin tab never leaks into another test.
afterEach(() => {
  __resetContributions();
  __resetPluginHostState();
});

describe('SettingsPage', () => {
  it('shows the loading placeholder while the mode read is pending', () => {
    const client = stubClient({
      getConfigMode: vi
        .fn()
        .mockReturnValue(new Promise<{ config_mode: string; read_only: boolean }>(() => undefined)),
    });
    renderWithProviders(<SettingsPage search={{}} />, { client });

    expect(screen.getByTestId('settings-loading')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('renders the PageHeader with the Administration eyebrow separate from the Settings h1', () => {
    const client = stubClient({
      getConfigMode: vi
        .fn()
        .mockReturnValue(new Promise<{ config_mode: string; read_only: boolean }>(() => undefined)),
    });
    renderWithProviders(<SettingsPage search={{}} />, { client, projection: fullProjection() });

    // The h1 keeps its verbatim title, and the nav-section eyebrow is a SEPARATE
    // element above it — never folded into the heading's accessible name.
    const heading = screen.getByRole('heading', { level: 1, name: 'Settings' });
    const eyebrow = screen.getByText('Administration');
    expect(eyebrow).not.toBe(heading);
    expect(heading).not.toContainElement(eyebrow);
  });

  it('renders the mode badge and the four tabs', async () => {
    const client = stubClient({
      getConfigMode: vi.fn().mockResolvedValue({ config_mode: 'env-file', read_only: false }),
      getSettingsSchema: vi.fn(emptySchema),
    });
    // A full projection reaches every tab's reads, so all four core tabs are shown.
    renderWithProviders(<SettingsPage search={{}} />, { client, projection: fullProjection() });

    const badge = await screen.findByText('env-file');
    expect(badge).toHaveAttribute('data-variant', 'primary');
    expect(screen.queryByText('Read-only')).not.toBeInTheDocument();

    for (const label of ['Settings', 'Environment', 'API keys', 'Backup']) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }
  });

  it('flags read-only mode with a badge', async () => {
    const client = stubClient({
      getConfigMode: vi.fn().mockResolvedValue({ config_mode: 'vault', read_only: true }),
      getSettingsSchema: vi.fn(emptySchema),
    });
    // A full projection covers /api/config, so the mode read runs and its card renders.
    renderWithProviders(<SettingsPage search={{}} />, { client, projection: fullProjection() });

    expect(await screen.findByText('Read-only')).toBeInTheDocument();
  });

  it('keeps the API keys writes for an admin on a read-only deployment', async () => {
    const client = {
      getConfigMode: vi.fn().mockResolvedValue({ config_mode: 'vault', read_only: true }),
      getSettingsSchema: vi.fn(emptySchema),
      getEnvConfig: vi.fn(() => Promise.resolve({ env: {}, secret_keys: [] })),
      listTokensPayload: vi.fn(() => Promise.resolve([])),
      listScopes: vi.fn(() => Promise.resolve({})),
      getAuthCapabilities: vi.fn(() => Promise.resolve({ mintable: true, providers: [] })),
      listAuthRoutes: vi.fn(() => Promise.resolve([])),
      listPublicRoutes: vi.fn(() => Promise.resolve([])),
      listSubMcp: vi.fn(() => Promise.resolve({})),
    } as unknown as ApiClient;
    renderWithProviders(<SettingsPage search={{}} />, { client, projection: fullProjection() });

    expect(await screen.findByText('Read-only')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'API keys' }));
    expect(await screen.findByRole('button', { name: 'Create key' })).toBeInTheDocument();
  });

  it('surfaces a loud error state when the mode read rejects', async () => {
    const client = stubClient({
      getConfigMode: vi.fn().mockRejectedValue(new Error('config unavailable')),
    });
    // A full projection covers /api/config, so the mode read runs and its rejection
    // surfaces as the loud ErrorState (a covered-but-failing read is a real error).
    renderWithProviders(<SettingsPage search={{}} />, { client, projection: fullProjection() });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('config unavailable');
    await waitFor(() => {
      expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    });
  });
});

/** Every read named has been asked again. */
async function allReadAgain(reads: readonly { mock: { calls: unknown[] } }[]): Promise<void> {
  for (const read of reads) {
    await waitFor(() => {
      expect(read.mock.calls.length).toBeGreaterThan(1);
    });
  }
}

/** A schema of one class with one integer field, `port`. */
function portSchema(): SettingsSchema {
  return {
    groups: [
      {
        name: 'AppSettings',
        module: 'tai42_app.settings',
        qualname: 'tai42_app.settings.AppSettings',
        fields: [
          {
            name: 'port',
            env_var: 'TAI_PORT',
            accepted_env_vars: ['TAI_PORT'],
            key_material: false,
            reload_class: 'hot',
            type: 'integer',
            default: 8000,
            required: false,
            secret: false,
            names_stored_refs: false,
            description: null,
            nested_group: null,
            default_namespace_var: null,
            own_of: null,
            value: 8000,
            value_source: 'stored',
          },
        ],
      },
    ],
  };
}

/** The refresh notices' messages in document order, once `count` of them show. */
async function findRefreshNotices(count: number): Promise<HTMLElement[]> {
  const pattern = /^Could not refresh settings: /;
  await waitFor(() => {
    expect(screen.getAllByText(pattern)).toHaveLength(count);
  });
  return screen.getAllByText(pattern);
}

describe('SettingsPage — a re-read', () => {
  it('says one outage once over the Environment tab, its edits kept; its one Retry clears it and frees Save', async () => {
    let down = false;
    const read =
      <T,>(value: () => T) =>
      (): Promise<T> =>
        down ? Promise.reject(new Error('bad gateway')) : Promise.resolve(value());
    const getConfigMode = vi.fn(
      read(() => ({ config_mode: 'env-file' as const, read_only: false })),
    );
    const getSettingsSchema = vi.fn(read(() => ({ groups: [] })));
    const getEnvConfig = vi.fn(
      read(() => ({ env: { KEY: 'value' }, secret_keys: [], deployment_keys: [] })),
    );
    const client = stubClient({ getConfigMode, getSettingsSchema, getEnvConfig });
    renderWithProviders(<SettingsPage search={{}} />, { client, projection: fullProjection() });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: 'Environment' }));
    await user.type(await screen.findByLabelText('Value of variable KEY'), 'x');
    down = true;
    refocusWindow();
    await allReadAgain([getConfigMode, getSettingsSchema, getEnvConfig]);
    const [notice] = await findRefreshNotices(1);
    expect(notice).toHaveTextContent('bad gateway');
    expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(1);
    expect(screen.getByLabelText('Value of variable KEY')).toHaveValue('valuex');
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');
    down = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.queryByText(/^Could not refresh/)).toBeNull();
    });
    expect(screen.getByLabelText('Value of variable KEY')).toHaveValue('valuex');
    expect(screen.getByRole('button', { name: 'Save' })).not.toHaveAttribute('aria-disabled');
  });

  it('keeps the Settings tab and its edits through a failed background re-read of the schema, said once above the content', async () => {
    let down = false;
    const getSettingsSchema = vi.fn(() =>
      down ? Promise.reject(new Error('bad gateway')) : Promise.resolve(portSchema()),
    );
    const client = stubClient({
      getConfigMode: vi.fn(() =>
        Promise.resolve({ config_mode: 'env-file' as const, read_only: false }),
      ),
      getSettingsSchema,
    });
    renderWithProviders(<SettingsPage search={{}} />, { client, projection: fullProjection() });
    const user = userEvent.setup();
    const port = await screen.findByLabelText('port');
    await user.clear(port);
    await user.type(port, '9000');
    down = true;
    refocusWindow();
    await allReadAgain([getSettingsSchema]);
    const [notice] = await findRefreshNotices(1);
    expect(notice).toHaveTextContent('bad gateway');
    expect(screen.getByLabelText('port')).toHaveValue(9000);
    expect(
      notice?.compareDocumentPosition(screen.getByRole('heading', { name: 'AppSettings' })),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('says above the Configuration card that the re-reads after "Reload configuration" failed, and Retry reads again', async () => {
    let down = false;
    const read =
      <T,>(value: () => T) =>
      (): Promise<T> =>
        down ? Promise.reject(new Error('bad gateway')) : Promise.resolve(value());
    const getConfigMode = vi.fn(
      read(() => ({ config_mode: 'env-file' as const, read_only: false })),
    );
    const getSettingsSchema = vi.fn(read(() => ({ groups: [] })));
    const getEnvConfig = vi.fn(
      read(() => ({ env: { KEY: 'value' }, secret_keys: [], deployment_keys: [] })),
    );
    const client = {
      getConfigMode,
      getSettingsSchema,
      getEnvConfig,
      reloadConfig: vi.fn(() => {
        down = true;
        return Promise.resolve({
          ok: true,
          op: 'reload_config',
          reachable: true,
          local_only: false,
          results: [],
          error: null,
          awaiting_respawn: [],
          recycle: null,
          roll_deferred: false,
          roll_deferred_to: null,
        });
      }),
    } as unknown as ApiClient;
    renderWithProviders(<SettingsPage search={{}} />, { client, projection: fullProjection() });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: 'Environment' }));
    await screen.findByLabelText('Value of variable KEY');
    const reload = await screen.findByRole('button', { name: 'Reload configuration' });
    await waitFor(() => {
      expect(reload).toBeEnabled();
    });
    await user.click(reload);
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(
      user,
      within(dialog).getByRole('button', { name: 'Reload config' }),
    );
    await allReadAgain([getConfigMode, getSettingsSchema, getEnvConfig]);
    const [pageNotice] = await findRefreshNotices(1);
    expect(pageNotice).toHaveTextContent('bad gateway');
    expect(
      pageNotice?.compareDocumentPosition(screen.getByRole('heading', { name: 'Configuration' })),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByText('env-file')).toBeInTheDocument();
    expect(screen.getByLabelText('Value of variable KEY')).toHaveValue('value');
    down = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.queryByText(/^Could not refresh/)).toBeNull();
    });
  });
});

describe('SettingsPage — the reports of several writes', () => {
  const AWAITING_HEADING = '1 worker has settings it has not applied';
  const awaiting = [{ name: 'worker-2', keys: ['K'] }];

  it('names the reload and the environment save whose reports stack', async () => {
    const user = userEvent.setup();
    const client = {
      getConfigMode: vi.fn().mockResolvedValue({ config_mode: 'env-file', read_only: false }),
      getSettingsSchema: vi.fn(emptySchema),
      getEnvConfig: vi.fn(() => Promise.resolve({ env: { KEY: 'value' }, secret_keys: [] })),
      reloadConfig: vi.fn().mockResolvedValue({
        ok: true,
        op: 'reload_config',
        reachable: true,
        local_only: false,
        results: [],
        error: null,
        awaiting_respawn: awaiting,
        recycle: null,
        roll_deferred: false,
        roll_deferred_to: null,
      }),
      setEnvConfig: vi.fn().mockResolvedValue({
        status: 'ok',
        env_keys: 1,
        fanout: null,
        span_release_error: null,
        awaiting_respawn: awaiting,
        recycle: null,
      }),
    } as unknown as ApiClient;
    renderWithProviders(<SettingsPage search={{}} />, { client, projection: fullProjection() });

    await user.click(await screen.findByRole('tab', { name: 'Environment' }));
    await screen.findByLabelText('Name of variable KEY');

    const reload = await screen.findByRole('button', { name: 'Reload configuration' });
    await waitFor(() => {
      expect(reload).toBeEnabled();
    });
    await user.click(reload);
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(
      user,
      within(dialog).getByRole('button', { name: 'Reload config' }),
    );
    await screen.findByText(reportHeading(`${AWAITING_HEADING} — reload`));

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText(reportHeading(`${AWAITING_HEADING} — environment`)),
    ).toBeVisible();
    expect(screen.getByText(reportHeading(`${AWAITING_HEADING} — reload`))).toBeVisible();
  });
});

describe('SettingsPage plugin tabs', () => {
  const modeClient = (): ApiClient =>
    stubClient({
      getConfigMode: vi.fn().mockResolvedValue({ config_mode: 'env-file', read_only: false }),
      getSettingsSchema: vi.fn(emptySchema),
    });

  const CORE_LABELS = [
    'Settings',
    'Environment',
    'Profiles',
    'API keys',
    'Sandbox profiles',
    'Service principals',
    'Backup',
    'Roles',
  ];

  it('renders a contributed tab after the core tabs once the load pass is ready', async () => {
    await loadPlugin(
      'acme',
      (ctx) => {
        ctx.registerSettingsTab({
          id: 'general',
          title: 'Acme Settings',
          component: ({ pluginId }: SettingsTabProps): ReactElement => (
            <div data-testid="acme-tab-body">acme content for {pluginId}</div>
          ),
        });
      },
      NO_HOST_INPUTS,
    );
    setPluginHostState(pluginHostStateAt('ready'));

    renderWithProviders(<SettingsPage search={{}} />, {
      client: modeClient(),
      projection: fullProjection(),
    });
    await screen.findByText('env-file');

    const labels = screen.getAllByRole('tab').map((tab) => tab.textContent);
    // The core tabs come first, then the single plugin tab.
    expect(labels).toEqual([...CORE_LABELS, 'Acme Settings']);
  });

  it('renders only the core tabs while the load pass is still loading', async () => {
    await loadPlugin(
      'acme',
      (ctx) => {
        ctx.registerSettingsTab({ id: 'general', title: 'Acme Settings', component: () => null });
      },
      NO_HOST_INPUTS,
    );
    setPluginHostState(pluginHostStateAt('loading'));

    renderWithProviders(<SettingsPage search={{}} />, {
      client: modeClient(),
      projection: fullProjection(),
    });
    await screen.findByText('env-file');

    const labels = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(labels).toEqual(CORE_LABELS);
  });

  it('keeps two plugins that share a tab id from colliding (namespaced values)', async () => {
    await loadPlugin(
      'acme',
      (ctx) => {
        ctx.registerSettingsTab({
          id: 'general',
          title: 'General',
          component: (): ReactElement => <div data-testid="acme-general">acme general</div>,
        });
      },
      NO_HOST_INPUTS,
    );
    await loadPlugin(
      'globex',
      (ctx) => {
        ctx.registerSettingsTab({
          id: 'general',
          title: 'General',
          component: (): ReactElement => <div data-testid="globex-general">globex general</div>,
        });
      },
      NO_HOST_INPUTS,
    );
    setPluginHostState(pluginHostStateAt('ready'));

    const user = userEvent.setup();
    renderWithProviders(<SettingsPage search={{}} />, {
      client: modeClient(),
      projection: fullProjection(),
    });
    await screen.findByText('env-file');

    // Same id AND same title from two plugins: both tabs coexist because each
    // carries a distinct `plugin:{pluginId}:{id}` value. Activating one shows only
    // that plugin's panel — a regression to a bare, non-namespaced `id` value would
    // make the two tabs share a value and reveal both panels at once.
    const generalTabs = screen.getAllByRole('tab', { name: 'General' });
    expect(generalTabs).toHaveLength(2);
    // acme sorts before globex, so the first tab is acme's.
    const [acmeTab, globexTab] = generalTabs;
    if (acmeTab === undefined || globexTab === undefined) {
      throw new Error('expected two General tabs');
    }

    await user.click(acmeTab);
    expect(await screen.findByTestId('acme-general')).toBeInTheDocument();
    expect(screen.queryByTestId('globex-general')).not.toBeInTheDocument();

    await user.click(globexTab);
    expect(await screen.findByTestId('globex-general')).toBeInTheDocument();
    expect(screen.queryByTestId('acme-general')).not.toBeInTheDocument();
  });

  it('orders plugin tabs by (pluginId, title) after the core tabs', async () => {
    // Registered out of sorted order and across plugins so a dropped, title-only,
    // or pluginId-only sort would each yield a different sequence. The correct
    // (pluginId, title) order is acme:Alpha, acme:Zulu, beta:Mid.
    await loadPlugin(
      'beta',
      (ctx) => {
        ctx.registerSettingsTab({ id: 'b1', title: 'Mid', component: () => null });
      },
      NO_HOST_INPUTS,
    );
    await loadPlugin(
      'acme',
      (ctx) => {
        ctx.registerSettingsTab({ id: 'a1', title: 'Zulu', component: () => null });
        ctx.registerSettingsTab({ id: 'a2', title: 'Alpha', component: () => null });
      },
      NO_HOST_INPUTS,
    );
    setPluginHostState(pluginHostStateAt('ready'));

    renderWithProviders(<SettingsPage search={{}} />, {
      client: modeClient(),
      projection: fullProjection(),
    });
    await screen.findByText('env-file');

    const labels = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(labels).toEqual([...CORE_LABELS, 'Alpha', 'Zulu', 'Mid']);
  });

  it('gates plugin tabs on requiredCapabilities for a scoped session', async () => {
    await loadPlugin(
      'acme',
      (ctx) => {
        ctx.registerSettingsTab({
          id: 'covered',
          title: 'Covered',
          component: () => null,
          requiredCapabilities: { routes: ['/api/special'] },
        });
        ctx.registerSettingsTab({
          id: 'denied',
          title: 'Denied',
          component: () => null,
          requiredCapabilities: { routes: ['/api/secret'] },
        });
        ctx.registerSettingsTab({ id: 'absent', title: 'Absent', component: () => null });
      },
      NO_HOST_INPUTS,
    );
    setPluginHostState(pluginHostStateAt('ready'));

    renderWithProviders(<SettingsPage search={{}} />, {
      client: modeClient(),
      projection: scopedProjection({ routes: [{ path: '/api/special', methods: ['GET'] }] }),
    });
    // This scope does not reach `/api/config`, so there is no mode card; the
    // always-shown API keys tab is the render signal instead.
    await screen.findByRole('tab', { name: 'API keys' });

    // The scoped projection reaches `/api/special`, so the covered tab shows…
    expect(await screen.findByRole('tab', { name: 'Covered' })).toBeInTheDocument();
    // …the uncovered requirement hides its tab…
    await waitFor(() => {
      expect(screen.queryByRole('tab', { name: 'Denied' })).not.toBeInTheDocument();
    });
    // …and an ABSENT requirement renders for full projections only, so it is hidden.
    expect(screen.queryByRole('tab', { name: 'Absent' })).not.toBeInTheDocument();
  });

  it('shows a full session every plugin tab, requirement or not', async () => {
    await loadPlugin(
      'acme',
      (ctx) => {
        ctx.registerSettingsTab({ id: 'absent', title: 'Absent', component: () => null });
        ctx.registerSettingsTab({
          id: 'gated',
          title: 'Gated',
          component: () => null,
          requiredCapabilities: { routes: ['/api/special'] },
        });
      },
      NO_HOST_INPUTS,
    );
    setPluginHostState(pluginHostStateAt('ready'));

    renderWithProviders(<SettingsPage search={{}} />, {
      client: modeClient(),
      projection: fullProjection(),
    });
    await screen.findByText('env-file');

    expect(await screen.findByRole('tab', { name: 'Absent' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Gated' })).toBeInTheDocument();
  });

  it('contains a throwing plugin tab in its own error boundary without breaking the others', async () => {
    await loadPlugin(
      'acme',
      (ctx) => {
        ctx.registerSettingsTab({
          id: 'boom',
          title: 'Boom',
          component: (): ReactElement => {
            throw new Error('plugin tab exploded');
          },
        });
      },
      NO_HOST_INPUTS,
    );
    setPluginHostState(pluginHostStateAt('ready'));

    // React logs a handled boundary error to console.error; silence that one line.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const user = userEvent.setup();
      renderWithProviders(<SettingsPage search={{}} />, {
        client: modeClient(),
        projection: fullProjection(),
      });
      await screen.findByText('env-file');

      // Activating the plugin tab mounts its content, which throws; the boundary
      // shows the loud, contained ErrorState naming the plugin.
      await user.click(screen.getByRole('tab', { name: 'Boom' }));
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('acme: plugin tab exploded');

      // The core tabs are untouched — switching back to a core tab unmounts the
      // contained error and renders the core content normally.
      await user.click(screen.getByRole('tab', { name: 'Settings' }));
      await waitFor(() => {
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      });
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe('SettingsPage — capability-gated sub-tab visibility', () => {
  // Tab visibility is the capability boundary: a core tab is shown only when the
  // projection reaches its backing READ route. Settings/Environment read the admin-only
  // `secret` routes `/api/config/settings-schema` + `/api/config/env`, Backup reads
  // `/api/backup`; the API keys tab is a self-limited own-key surface, so it is always
  // shown. The sibling plain read `/api/config/mode` is editor-reachable and must NOT open
  // the config tabs on its own — gating on the bare `/api/config` prefix would 403-wall
  // editors on the tabs' secret reads.
  const CONFIG_READ = { path: '/api/config/settings-schema', methods: ['GET'] };
  const MODE_READ = { path: '/api/config/mode', methods: ['GET'] };
  const BACKUP_READ = { path: '/api/backup/sections', methods: ['GET'] };

  /** A client stubbing every core tab's reads (including the always-on API keys tab,
   * so it never errors when it is the default active tab). */
  function visibilityClient(): ApiClient {
    return {
      getConfigMode: vi.fn().mockResolvedValue({ config_mode: 'env-file', read_only: false }),
      getSettingsSchema: vi.fn(emptySchema),
      getEnvConfig: vi.fn(() => Promise.resolve({ env: {}, secret_keys: [], deployment_keys: [] })),
      listBackupSections: vi.fn(() => Promise.resolve([])),
      listSettingsProfiles: vi.fn(() => Promise.resolve([])),
      listTokensPayload: vi.fn(() => Promise.resolve([])),
      listScopes: vi.fn(() => Promise.resolve({})),
      getAuthCapabilities: vi.fn(() => Promise.resolve({ mintable: false })),
    } as unknown as ApiClient;
  }
  const PROFILES_READ = { path: '/api/config/profiles', methods: ['GET'] };

  it('a full projection shows every core tab', async () => {
    renderWithProviders(<SettingsPage search={{}} />, {
      client: visibilityClient(),
      projection: fullProjection(),
    });
    await screen.findByText('env-file');

    for (const label of ['Settings', 'Environment', 'API keys', 'Service principals', 'Backup']) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }
  });

  it('places Service principals right after API keys for a caller reaching the principals listing', async () => {
    renderWithProviders(<SettingsPage search={{}} />, {
      client: visibilityClient(),
      projection: scopedProjection({
        routes: [{ path: '/api/auth/principals', methods: ['GET'] }],
      }),
    });
    await screen.findByRole('tab', { name: 'API keys' });
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'API keys',
      'Service principals',
    ]);
  });

  it('places Sandbox profiles right after API keys for a caller reaching the profiles listing', async () => {
    renderWithProviders(<SettingsPage search={{}} />, {
      client: visibilityClient(),
      projection: scopedProjection({
        routes: [
          { path: '/api/auth/principals', methods: ['GET'] },
          { path: '/api/sandbox/profiles', methods: ['GET'] },
        ],
      }),
    });
    await screen.findByRole('tab', { name: 'API keys' });
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'API keys',
      'Sandbox profiles',
      'Service principals',
    ]);
  });

  it('hides Sandbox profiles from a caller reaching the sandbox but not its profiles', async () => {
    renderWithProviders(<SettingsPage search={{}} />, {
      client: visibilityClient(),
      projection: scopedProjection({ routes: [{ path: '/api/sandbox', methods: ['GET'] }] }),
    });
    await screen.findByRole('tab', { name: 'API keys' });
    expect(screen.queryByRole('tab', { name: 'Sandbox profiles' })).not.toBeInTheDocument();
  });

  it('a projection reaching /api/config shows Settings + Environment but not Backup or Profiles', async () => {
    renderWithProviders(<SettingsPage search={{}} />, {
      client: visibilityClient(),
      projection: scopedProjection({ routes: [CONFIG_READ] }),
    });
    await screen.findByText('env-file');

    expect(screen.getByRole('tab', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Environment' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'API keys' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Backup' })).not.toBeInTheDocument();
    // The config secret route is not the profiles list route — Profiles stays hidden.
    expect(screen.queryByRole('tab', { name: 'Profiles' })).not.toBeInTheDocument();
  });

  it('a list-only editor reaching /api/config/profiles sees Profiles but NOT Settings/Environment', async () => {
    // The over-show regression the profiles gate guards: the list route is `action=read`,
    // so folding it into CONFIG_READ_ROUTES would open the admin-only Settings/Environment
    // tabs (whose secret reads would 403) for an editor who can only list profiles.
    renderWithProviders(<SettingsPage search={{}} />, {
      client: visibilityClient(),
      projection: scopedProjection({ routes: [PROFILES_READ] }),
    });
    await screen.findByRole('tab', { name: 'Profiles' });

    expect(screen.getByRole('tab', { name: 'Profiles' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'API keys' })).toBeInTheDocument();
    // The profiles list route is NOT the config secret routes, so those tabs — and the
    // mode card — stay hidden. Settings/Environment visibility is unchanged by the gate.
    expect(screen.queryByText('env-file')).not.toBeInTheDocument();
    for (const label of ['Settings', 'Environment', 'Backup']) {
      expect(screen.queryByRole('tab', { name: label })).not.toBeInTheDocument();
    }
  });

  it('a projection reaching /api/backup shows Backup but not Settings/Environment', async () => {
    renderWithProviders(<SettingsPage search={{}} />, {
      client: visibilityClient(),
      projection: scopedProjection({ routes: [BACKUP_READ] }),
    });
    await screen.findByRole('tab', { name: 'Backup' });

    // Backup is covered but `/api/config` is not, so the mode read is skipped and no
    // mode card renders — only the Backup and always-on API keys tabs show.
    expect(screen.queryByText('env-file')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Backup' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'API keys' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Settings' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Environment' })).not.toBeInTheDocument();
  });

  it('names the backup admin actions to a scoped caller on a writable deployment', async () => {
    const client = {
      ...visibilityClient(),
      listBackupSections: vi.fn(() => Promise.resolve([{ name: 'manifest', secret: false }])),
    } as unknown as ApiClient;
    renderWithProviders(<SettingsPage search={{}} />, {
      client,
      projection: scopedProjection({ routes: [BACKUP_READ] }),
    });
    await userEvent.click(await screen.findByRole('tab', { name: 'Backup' }));

    expect(await screen.findByText('Exporting a backup is an admin action.')).toHaveAttribute(
      'role',
      'status',
    );
    expect(screen.getByText('Importing a backup is an admin action.')).toHaveAttribute(
      'role',
      'status',
    );
    expect(screen.getByText('manifest')).toBeInTheDocument();
    expect(screen.queryByText(/read-only for this deployment/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export backup' })).not.toBeInTheDocument();
  });

  it('gives a scoped caller holding the mint grant the key writes but not History', async () => {
    const getConfigMode = vi.fn().mockResolvedValue({ config_mode: 'env-file', read_only: false });
    const client = {
      ...visibilityClient(),
      getConfigMode,
      listTokensPayload: vi.fn(() =>
        Promise.resolve([
          {
            condition: null,
            principal: null,
            orphaned: false,
            user_id: 'alice',
            description: 'Alice key',
            scopes: ['read'],
            policy_data: {},
          },
        ]),
      ),
      getAuthCapabilities: vi.fn(() => Promise.resolve({ mintable: true, providers: [] })),
    } as unknown as ApiClient;
    renderWithProviders(<SettingsPage search={{}} />, {
      client,
      projection: scopedProjection({
        routes: [{ path: '/api/auth/api-keys', methods: ['POST'] }],
      }),
    });

    expect(await screen.findByRole('button', { name: 'Create key' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit key alice' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revoke key alice' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Policy history for alice' }),
    ).not.toBeInTheDocument();
    expect(getConfigMode).not.toHaveBeenCalled();
  });

  it('names the missing mint grant to a scoped caller without it', async () => {
    const client = {
      ...visibilityClient(),
      listTokensPayload: vi.fn(() =>
        Promise.resolve([
          {
            condition: null,
            principal: null,
            orphaned: false,
            user_id: 'alice',
            description: 'Alice key',
            scopes: ['read'],
            policy_data: {},
          },
        ]),
      ),
    } as unknown as ApiClient;
    renderWithProviders(<SettingsPage search={{}} />, {
      client,
      projection: scopedProjection({ routes: [] }),
    });

    expect(await screen.findByText('Your access does not permit minting keys.')).toHaveAttribute(
      'role',
      'status',
    );
    expect(screen.queryByRole('button', { name: 'Create key' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit key alice' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Policy history for alice' }),
    ).not.toBeInTheDocument();
  });

  it('a projection reaching neither shows only the always-on API keys tab', async () => {
    renderWithProviders(<SettingsPage search={{}} />, {
      client: visibilityClient(),
      projection: scopedProjection({ routes: [] }),
    });
    await screen.findByRole('tab', { name: 'API keys' });

    // Neither `/api/config` nor `/api/backup` is covered: the mode read is skipped, no
    // mode card renders, and only the always-on API keys tab remains.
    expect(screen.queryByText('env-file')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'API keys' })).toBeInTheDocument();
    for (const label of ['Settings', 'Environment', 'Service principals', 'Backup']) {
      expect(screen.queryByRole('tab', { name: label })).not.toBeInTheDocument();
    }
  });

  it('hides Settings/Environment for an editor reaching only /api/config/mode', async () => {
    // `GET /api/config/env` and `GET /api/config/settings-schema` are admin-only `secret`
    // routes; a scoped editor/viewer reaches only the plain `GET /api/config/mode` read.
    // The bare `/api/config` prefix would over-show both tabs (which then 403 on their
    // secret reads), so the gate is the secret routes themselves: `mode` alone must not
    // open the tabs, and the mode read must not fire.
    const getConfigMode = vi.fn().mockResolvedValue({ config_mode: 'env-file', read_only: false });
    const client = {
      getConfigMode,
      getSettingsSchema: vi.fn(emptySchema),
      getEnvConfig: vi.fn(() => Promise.resolve({ env: {}, secret_keys: [], deployment_keys: [] })),
      listTokensPayload: vi.fn(() => Promise.resolve([])),
      listScopes: vi.fn(() => Promise.resolve({})),
      getAuthCapabilities: vi.fn(() => Promise.resolve({ mintable: false })),
    } as unknown as ApiClient;

    renderWithProviders(<SettingsPage search={{}} />, {
      client,
      projection: scopedProjection({ routes: [MODE_READ] }),
    });

    // Only the always-on API keys tab renders: no mode card, no Settings/Environment tab.
    expect(await screen.findByRole('tab', { name: 'API keys' })).toBeInTheDocument();
    expect(screen.queryByText('env-file')).not.toBeInTheDocument();
    for (const label of ['Settings', 'Environment', 'Backup']) {
      expect(screen.queryByRole('tab', { name: label })).not.toBeInTheDocument();
    }
    // The mode read (gated with the admin config tabs) was never issued.
    expect(getConfigMode).not.toHaveBeenCalled();
  });

  it('skips the mode read for a scoped session covering /api/auth but not /api/config', async () => {
    // The regression this guards: a scoped owner reaching `/api/auth` (own keys) but
    // NOT `/api/config` must still get the always-shown API keys tab. Letting the mode
    // read fire would 403 and wall the whole settings surface. The stub RESOLVES here;
    // the assertion is that the read is never issued in the first place.
    const getConfigMode = vi.fn().mockResolvedValue({ config_mode: 'env-file', read_only: false });
    const client = {
      getConfigMode,
      listTokensPayload: vi.fn(() => Promise.resolve([])),
      listScopes: vi.fn(() => Promise.resolve({})),
      getAuthCapabilities: vi.fn(() => Promise.resolve({ mintable: false })),
    } as unknown as ApiClient;

    renderWithProviders(<SettingsPage search={{}} />, {
      client,
      projection: scopedProjection({ routes: [{ path: '/api/auth', methods: ['GET'] }] }),
    });

    // The API keys tab renders — never a full-page ErrorState — and no mode card shows.
    expect(await screen.findByRole('tab', { name: 'API keys' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('env-file')).not.toBeInTheDocument();
    for (const label of ['Settings', 'Environment', 'Backup']) {
      expect(screen.queryByRole('tab', { name: label })).not.toBeInTheDocument();
    }
    // The mode read (a `/api/config` door) was never issued.
    expect(getConfigMode).not.toHaveBeenCalled();
  });
});

describe("SettingsPage — the note of a write's answer", () => {
  it('stands under the header until the next act starts', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const client = pageClient({
      addUrlToScope: vi.fn(() =>
        Promise.resolve({
          scope_id: 'relay',
          url: 'https://a.com',
          emptied_scope: 'admin',
          rewritten_keys: 1,
        }),
      ),
    });
    renderWithProviders(<SettingsPage search={{}} />, { client, projection: fullProjection() });
    await user.click(await screen.findByRole('tab', { name: 'API keys' }));
    const field = await screen.findByLabelText('Add route to relay');
    await user.type(field, '/a');
    await user.keyboard('{Tab}{Tab}{Enter}');

    const note = await screen.findByRole('status', { name: 'assign URL notes' });
    expect(note).toHaveTextContent(
      "Scope 'admin' has no address left and was removed from 1 key(s).",
    );
    await user.click(screen.getByRole('button', { name: 'Delete scope relay' }));
    expect(screen.queryByRole('status', { name: 'assign URL notes' })).toBeNull();
  });
});
