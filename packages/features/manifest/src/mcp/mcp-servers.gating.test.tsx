import { apiRoutes } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { McpServersSection } from './mcp-servers';
import {
  failedReport,
  MANIFEST_CONFIGURED,
  MCP_SCHEMA,
  renderWithProviders,
  scopedProjection,
  SECRET_SCHEMA,
} from './test-utils-mcp-servers';

describe('McpServersSection — write gating (projection ⊆ gate)', () => {
  function gatingClient() {
    return {
      // One bound server, so the mounted table's own (gated) Reload is exercised
      // alongside the failed section's controls.
      getMcpStatus: vi.fn().mockResolvedValue({ bound: { steady: ['a_tool'] }, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST_CONFIGURED),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(failedReport([{ title: 'bad', status: 'timeout' }])),
    };
  }

  it('withdraws every write affordance for a read-only projection', async () => {
    // A scoped, non-admin projection carrying no reachable write routes: every write
    // door reads false, so no control that can only 403 on submit is offered.
    renderWithProviders(<McpServersSection />, {
      client: gatingClient(),
      projection: scopedProjection(),
    });

    // The unbound-server section still renders (a reader may SEE what is not bound)…
    await screen.findByText('Unbound servers');
    expect(screen.getByText('bad')).toBeInTheDocument();
    // …the mounted table lists the bound server without its Reload…
    expect(await screen.findByText('steady')).toBeInTheDocument();
    // …but its remediation doors are all withdrawn.
    expect(screen.queryByRole('button', { name: 'Reload all unbound' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deregister bad' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reload/ })).not.toBeInTheDocument();
    // The config editor renders read-only — no form, and its Save door is withdrawn.
    expect(
      await screen.findByText('Saving this config is outside your access.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('mcp-entry-0')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save config/ })).not.toBeInTheDocument();
  });

  it('offers every write affordance for a full (admin) projection', async () => {
    // The harness defaults to a total (admin) projection.
    renderWithProviders(<McpServersSection />, { client: gatingClient() });

    await screen.findByText('Unbound servers');
    expect(screen.getByRole('button', { name: 'Reload all unbound' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deregister bad' })).toBeInTheDocument();
    expect(await screen.findByTestId('mcp-entry-0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save config/ })).toBeInTheDocument();
  });

  const SAVE_LINE = 'Saving this config is outside your access.';
  const UNBOUND = 'Servers still starting or that fail to bind appear under Unbound servers.';
  const ADD_AND_SAVE = 'Add a server, fill in its details, then save.';

  function emptyClient() {
    return {
      ...gatingClient(),
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue({ ...MANIFEST_CONFIGURED, mcp: [] }),
    };
  }

  it('an empty config invites a caller who may save it to add a server', async () => {
    renderWithProviders(<McpServersSection />, { client: emptyClient() });
    expect(await screen.findByText('No MCP servers are bound')).toBeInTheDocument();
    expect(
      screen.getByText(`Add a server in the config below, then save. ${UNBOUND}`),
    ).toBeInTheDocument();
    expect(await screen.findByText('No MCP servers configured')).toBeInTheDocument();
    expect(screen.getByText(ADD_AND_SAVE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save config' })).toBeInTheDocument();
    expect(screen.queryByText(SAVE_LINE)).not.toBeInTheDocument();
  });

  it('an empty config invites no caller who may not save it, and says why', async () => {
    renderWithProviders(<McpServersSection />, {
      client: emptyClient(),
      projection: scopedProjection(),
    });
    expect(await screen.findByText('No MCP servers are bound')).toBeInTheDocument();
    expect(screen.getByText(UNBOUND)).toBeInTheDocument();
    expect(await screen.findByText('No MCP servers configured')).toBeInTheDocument();
    expect(screen.queryByText(ADD_AND_SAVE)).not.toBeInTheDocument();
    expect(screen.getByText(SAVE_LINE)).toBeInTheDocument();
  });
});

describe('McpServersSection — the config a session may read, save or store a secret for', () => {
  const SAVE_LINE = 'Saving this config is outside your access.';
  const SECRET_LINE = 'Setting a secret is outside your access — it needs an administrator.';
  const { path: savePath, method: saveMethod } = apiRoutes.post_api_mcp_config;
  const { path: envPath, method: envMethod } = apiRoutes.post_api_config_env;

  const HAND_WRITTEN = {
    title: 'one',
    config: { command: 'run', env: { TOKEN: '!ENV ${ONE_TOKEN}' } },
    include: ['a_tool'],
  };
  const INSTALLED = { title: 'relay', config: {}, include: ['relay_tool'] };
  const USES_CONNECTOR = {
    title: 'tracker',
    config: {},
    include: ['create_issue'],
    managed: { connector_id: 'tracker-oauth' },
  };

  function configClient(mcp: readonly unknown[]) {
    return {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue({ ...MANIFEST_CONFIGURED, mcp }),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi
        .fn()
        .mockResolvedValue({ env: {}, secret_keys: ['ONE_TOKEN'], deployment_keys: [] }),
      getMcpEnvRefs: vi.fn().mockResolvedValue([
        {
          pointer: '/mcp/0/config/env/TOKEN',
          var: 'ONE_TOKEN',
          set: false,
          has_default: false,
        },
      ]),
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue({
        installed: [
          {
            ref: 'acme/relay-mcp',
            version: '1.0.0',
            source: 'marketplace',
            installed_at: '2026-07-01T00:00:00Z',
            latest: null,
            update_available: false,
            incompatible_newer: null,
            missing_upstream: false,
            compat: { status: 'unknown', reason: null },
            items: [{ kind: 'mcp-server', name: 'relay' }],
          },
        ],
      }),
    };
  }

  /** The Configuration card, whole. */
  function configuration(): HTMLElement {
    const card = screen.getByText('Configuration').parentElement;
    if (card === null) throw new Error('expected the Configuration card');
    return card;
  }

  it('shows a reader a hand-written entry whole, with nothing to act on', async () => {
    const user = userEvent.setup();
    renderWithProviders(<McpServersSection />, {
      client: configClient([HAND_WRITTEN]),
      projection: scopedProjection(),
    });
    expect(await screen.findByText(SAVE_LINE)).toHaveAttribute('role', 'status');

    const card = configuration();
    expect(within(card).getByText('one')).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Expand all' }));
    for (const text of ['command', 'run', 'TOKEN', '!ENV ${ONE_TOKEN}', 'include', 'a_tool']) {
      expect(card).toHaveTextContent(text);
    }
    expect(await within(card).findByText('the marker will not resolve')).toBeInTheDocument();

    for (const role of ['textbox', 'combobox', 'checkbox', 'link']) {
      expect(within(card).queryByRole(role)).not.toBeInTheDocument();
    }
    for (const name of ['Form', 'JSON', 'Add server', 'Remove server 1', 'Use secret']) {
      expect(within(card).queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('shows a reader an installed entry and one that uses a connector without a Remove', async () => {
    renderWithProviders(<McpServersSection />, {
      client: configClient([INSTALLED, USES_CONNECTOR]),
      projection: scopedProjection(),
    });
    expect(
      await screen.findByText('Installed from acme/relay-mcp — uninstall to remove'),
    ).toBeInTheDocument();
    expect(screen.getByText('relay_tool')).toBeInTheDocument();
    expect(screen.getByText('Uses connector tracker-oauth')).toBeInTheDocument();
    expect(screen.queryByTestId('mcp-entry-1')).not.toBeInTheDocument();
    expect(await screen.findByText(SAVE_LINE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove server/ })).not.toBeInTheDocument();
  });

  it('shows an administrator the disabled Remove of an installed entry, and an enabled one beside it', async () => {
    renderWithProviders(<McpServersSection />, {
      client: configClient([INSTALLED, USES_CONNECTOR]),
    });
    expect(await screen.findByRole('button', { name: 'Save config' })).toBeEnabled();
    expect(
      await screen.findByText('Installed from acme/relay-mcp — uninstall to remove'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove server 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove server 2' })).toBeEnabled();
  });

  it('names the referenced key to an editor who may store no secret, and offers no way to set one', async () => {
    renderWithProviders(<McpServersSection />, {
      client: configClient([HAND_WRITTEN]),
      projection: scopedProjection({ routes: [{ path: savePath, methods: [saveMethod] }] }),
    });
    expect(await screen.findByRole('button', { name: 'Save config' })).toBeEnabled();

    const variable = screen.getByRole('group', { name: 'TOKEN' });
    expect(within(variable).getByText('ONE_TOKEN')).toBeInTheDocument();
    expect(within(variable).getByText(SECRET_LINE)).toHaveAttribute('role', 'status');
    expect(within(variable).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Paste a secret value')).not.toBeInTheDocument();
    expect(await screen.findByText('the marker will not resolve')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Set ONE_TOKEN in the environment editor' }),
    ).not.toBeInTheDocument();
  });

  it('offers the environment editor to a session that may write the environment', async () => {
    renderWithProviders(<McpServersSection />, {
      client: configClient([HAND_WRITTEN]),
      projection: scopedProjection({ routes: [{ path: envPath, methods: [envMethod] }] }),
    });
    expect(
      await screen.findByRole('link', { name: 'Set ONE_TOKEN in the environment editor' }),
    ).toBeInTheDocument();
  });

  it('offers an administrator the view toggle, the secret and the environment editor', async () => {
    const user = userEvent.setup();
    renderWithProviders(<McpServersSection />, { client: configClient([HAND_WRITTEN]) });
    await user.click(await screen.findByRole('button', { name: 'Change reference' }));
    await user.click(screen.getByRole('button', { name: 'Paste new secret' }));
    expect(screen.getByPlaceholderText('Paste a secret value')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use secret' })).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: 'Set ONE_TOKEN in the environment editor' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Config view' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add server' })).toBeInTheDocument();
    expect(screen.queryByText(/is outside your access/)).not.toBeInTheDocument();
  });
});
