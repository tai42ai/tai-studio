import {
  ApiError,
  type MarketplaceInstalled,
  type MarketplaceInstallResult,
} from '@tai42/api-client';
import {
  cancelDialog,
  connectionView,
  failureWithRoll,
  heldWrite,
  pressHeld,
  refocusWindow,
  reportHeading,
  ROLL_FAILURE_HEADING,
  ROLL_FAILURE_MESSAGE,
} from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MarketplacePage } from './MarketplacePage';
import {
  advisory,
  detailFixture,
  emptyAdvisories,
  endsReads,
  installedList,
  installedRow,
  installReceipt,
  pending,
  PluginDetailOnPage,
  reads,
  readyConfirm,
  renderWithLiveUrl,
  renderWithProviders,
  searchPage,
  searchRow,
  shippedConnector,
  type StubApiClient,
} from './test-utils';

describe('PluginDetail — install state', () => {
  it('offers Install when the plugin is not installed', async () => {
    const client = reads(detailFixture(), []);
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });
    expect(await screen.findByRole('button', { name: 'Install' })).toBeInTheDocument();
  });

  it('shows the installed badge and Uninstall for an up-to-date install', async () => {
    const client = reads(detailFixture(), [installedRow()]);
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    expect(await screen.findByText('Installed v1.2.0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Uninstall' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
  });

  it('offers Update with a badge when an update is available', async () => {
    const client = reads(detailFixture(), [
      installedRow({ update_available: true, latest: '2.0.0' }),
    ]);
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    expect(await screen.findByText('Update available')).toBeInTheDocument();
    // `←`/`→` are in NO shipped font subset, so a literal arrow paints in a
    // platform fallback face beside Inter. The icon set carries the mark instead.
    expect(document.body.textContent).not.toMatch(/[\u2190\u2192]/u);
    expect(screen.getByRole('button', { name: 'Update' })).toBeInTheDocument();
  });

  it('says that the installed version does not fit and names the newer one that does not', async () => {
    const reason = 'tai42-toolbox requires tai42-contract <2, but 2.1.0 is running';
    const client = reads(detailFixture(), [
      installedRow({
        compat: { status: 'incompatible', reason },
        latest: '9.0.0',
        incompatible_newer: '9.0.0',
      }),
    ]);
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    expect(await screen.findByText('Does not fit this core')).toBeInTheDocument();
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.getByText('v9.0.0 is published but does not fit this core')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
  });

  it('renders the not-in-registry badge for a missing-upstream install', async () => {
    const client = reads(detailFixture(), [installedRow({ missing_upstream: true })]);
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    expect(await screen.findByText('Not in the registry')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
  });

  it('shows no action buttons while the installed query is pending', async () => {
    const client: StubApiClient = {
      getMarketplacePlugin: vi.fn().mockResolvedValue(detailFixture()),
      listInstalledMarketplacePlugins: vi.fn(() => pending<MarketplaceInstalled>()),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(emptyAdvisories),
    };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    expect(await screen.findByText('Toolbox')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Uninstall' })).toBeNull();
  });

  it('keeps the detail and shows an inline error when the installed query fails', async () => {
    const client: StubApiClient = {
      getMarketplacePlugin: vi.fn().mockResolvedValue(detailFixture()),
      listInstalledMarketplacePlugins: vi.fn().mockRejectedValue(new Error('boom: installed')),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(emptyAdvisories),
    };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    expect(await screen.findByText('Toolbox')).toBeInTheDocument();
    expect(await screen.findByText('boom: installed')).toBeInTheDocument();
  });
});

describe('PluginDetail — install flow', () => {
  it('installs behind a confirm dialog, shows the receipt, and invalidates the whole cache', async () => {
    const user = userEvent.setup();
    const installMarketplacePlugin = vi.fn().mockResolvedValue({
      ...installReceipt('tai42/toolbox'),
      version: '1.2.0',
      notes: ['Selected as the OPENAI provider via OPENAI_API_KEY.'],
      advisories: [advisory({ id: 9, severity: 'medium', summary: 'Minor issue.' })],
      routes: [],
    });
    const client: StubApiClient = { ...reads(detailFixture(), []), installMarketplacePlugin };
    const { navigate: _n, queryClient } = renderWithProviders(
      <PluginDetailOnPage refValue="tai42/toolbox" />,
      { client },
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await user.click(await screen.findByRole('button', { name: 'Install' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Install' }));

    await waitFor(() => {
      expect(installMarketplacePlugin).toHaveBeenCalledWith({
        ref: 'tai42/toolbox',
        version: '1.2.0',
      });
    });
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Installed tai42/toolbox 1.2.0');
    });
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Selected as the OPENAI provider via OPENAI_API_KEY.');
    expect(status).toHaveTextContent('Minor issue.');
    expect(invalidate).toHaveBeenCalledWith();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('disables Install and shows the OFF note when the install store is not configured', async () => {
    const user = userEvent.setup();
    const installMarketplacePlugin = vi
      .fn()
      .mockRejectedValue(
        new ApiError(
          'the marketplace install store is not configured: set TAI_DATABASE_DEFAULT_PG_PASSWORD',
          501,
          'marketplace-not-configured',
        ),
      );
    const client: StubApiClient = { ...reads(detailFixture(), []), installMarketplacePlugin };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Install' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Install' }));

    // The 501 surfaces the muted OFF note on the actions card (outside the dialog),
    // showing the server's message. The dialog carries its own note too, so scope to
    // the card.
    const cardNote = (await screen.findAllByTestId('feature-disabled')).find(
      (node) => !dialog.contains(node),
    );
    expect(cardNote).toBeDefined();
    expect(cardNote).toHaveTextContent(
      'the marketplace install store is not configured: set TAI_DATABASE_DEFAULT_PG_PASSWORD',
    );

    // The actions-card Install button is disabled. `hidden: true` reaches it: while the
    // confirm dialog is open, Radix marks the page background aria-hidden, so the plain
    // accessibility-tree query would skip the button behind the dialog.
    const outerInstall = screen
      .getAllByRole('button', { name: 'Install', hidden: true })
      .find((button) => !dialog.contains(button));
    expect(outerInstall).toBeDisabled();
  });

  it('shows the muted OFF note inside the install dialog — never a red alert — and blocks the confirm', async () => {
    const user = userEvent.setup();
    const installMarketplacePlugin = vi
      .fn()
      .mockRejectedValue(
        new ApiError(
          'the marketplace install store is not configured: set TAI_DATABASE_DEFAULT_PG_PASSWORD',
          501,
          'marketplace-not-configured',
        ),
      );
    const client: StubApiClient = { ...reads(detailFixture(), []), installMarketplacePlugin };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Install' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Install' }));

    // The 501 renders the muted OFF note in the dialog body, showing the server's
    // message — and NO loud red ErrorState (role="alert") anywhere on the page.
    const note = await within(dialog).findByTestId('feature-disabled');
    expect(note).toHaveTextContent(
      'the marketplace install store is not configured: set TAI_DATABASE_DEFAULT_PG_PASSWORD',
    );
    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    // The confirm button can no longer re-fire the certain-to-refuse install, and keeps the focus.
    await pressHeld(within(dialog).getByRole('button', { name: 'Install' }));
    expect(installMarketplacePlugin).toHaveBeenCalledTimes(1);
  });

  it('holds the confirm button while the install is pending', async () => {
    const user = userEvent.setup();
    const installMarketplacePlugin = vi.fn(() => pending<MarketplaceInstallResult>());
    const client: StubApiClient = { ...reads(detailFixture(), []), installMarketplacePlugin };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Install' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Install' }));

    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: /Install/ })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    });
  });

  it('surfaces an install rejection loudly inside the dialog', async () => {
    const user = userEvent.setup();
    const installMarketplacePlugin = vi.fn().mockRejectedValue(new Error('boom: install'));
    const client: StubApiClient = { ...reads(detailFixture(), []), installMarketplacePlugin };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Install' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Install' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('boom: install');
  });
});

describe('PluginDetail — update and uninstall flows', () => {
  const UNCONVERGED_FANOUT = {
    mode: 'fleet',
    op: 'reload',
    reachable: true,
    local_only: false,
    error: null,
    results: [
      { name: 'serve-a', outcome: 'applied', error: null, detail: null, payload: null },
      { name: 'serve-b', outcome: 'missing', error: null, detail: null, payload: null },
    ],
  } as const;

  it('names a landed update in its report, as its failure is named', async () => {
    const user = userEvent.setup();
    const receipt = installReceipt('tai42/toolbox');
    const client: StubApiClient = {
      ...reads(detailFixture(), [installedRow({ update_available: true, latest: '2.0.0' })]),
      updateMarketplacePlugin: vi.fn().mockResolvedValue({
        ...receipt,
        version: '2.0.0',
        reload: { ...receipt.reload, fanout: UNCONVERGED_FANOUT },
      }),
    };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Update' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Update' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '1 worker did not converge — update',
    );
  });

  it('names a landed uninstall in its report, as its failure is named', async () => {
    const user = userEvent.setup();
    const receipt = installReceipt('tai42/toolbox');
    const client: StubApiClient = {
      ...reads(detailFixture(), [installedRow()]),
      uninstallMarketplacePlugin: vi.fn().mockResolvedValue({
        ref: 'tai42/toolbox',
        uninstalled: true,
        manifest_written: true,
        connectors_ended: [],
        notes: [],
        reload: { ...receipt.reload, fanout: UNCONVERGED_FANOUT },
      }),
    };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Uninstall' }));
    await user.click(await readyConfirm('Uninstall'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '1 worker did not converge — uninstall',
    );
  });

  it('updates behind a confirm dialog with the correct body', async () => {
    const user = userEvent.setup();
    const updateMarketplacePlugin = vi.fn().mockResolvedValue({
      ...installReceipt('tai42/toolbox'),
      version: '2.0.0',
      notes: [],
      advisories: [],
      routes: [],
    });
    const client: StubApiClient = {
      ...reads(detailFixture(), [installedRow({ update_available: true, latest: '2.0.0' })]),
      updateMarketplacePlugin,
    };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Update' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Update' }));

    await waitFor(() => {
      expect(updateMarketplacePlugin).toHaveBeenCalledWith({ ref: 'tai42/toolbox' });
    });
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Updated tai42/toolbox 2.0.0');
    });
  });

  it('the update confirm names re-fetching the descriptor, not pip, for a descriptor plugin', async () => {
    const user = userEvent.setup();
    const client = reads(
      detailFixture({
        namespace: 'iota',
        name: 'relay',
        package: null,
        latest: {
          version: '2.0.0',
          contract_range: '>=1.0',
          status: 'published',
          published_at: '2026-07-01T00:00:00Z',
          delivery: 'descriptor',
          // No routes and no required_env → the plain update confirm path.
          items: [
            {
              kind: 'mcp-server',
              name: 'relay',
              description: 'A hosted server.',
              tags: [],
              group: null,
              connector: 'relay',
              required_env: [],
            },
          ],
        },
      }),
      [
        installedRow({
          ref: 'iota/relay',
          delivery: 'descriptor',
          update_available: true,
          latest: '2.0.0',
        }),
      ],
    );
    renderWithProviders(<PluginDetailOnPage refValue="iota/relay" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Update' }));
    const dialog = await screen.findByRole('dialog');
    // A descriptor names no package, so the update copy must not promise a pip install.
    expect(dialog).toHaveTextContent('The app will re-fetch the descriptor and reload.');
    expect(dialog).not.toHaveTextContent('pip-install');
  });

  it('uninstalls behind a confirm dialog with the correct body', async () => {
    const user = userEvent.setup();
    const uninstallMarketplacePlugin = vi.fn().mockResolvedValue({
      ref: 'tai42/toolbox',
      uninstalled: true,
      manifest_written: true,
      connectors_ended: [],
      notes: ['Removed.'],
      reload: null,
    });
    const client: StubApiClient = {
      ...reads(detailFixture(), [installedRow()]),
      uninstallMarketplacePlugin,
    };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Uninstall' }));
    await user.click(await readyConfirm('Uninstall'));

    await waitFor(() => {
      expect(uninstallMarketplacePlugin).toHaveBeenCalledWith({ ref: 'tai42/toolbox' });
    });
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Uninstalled tai42/toolbox');
    });
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Removed.');
  });

  it('closes the dialog on cancel without calling the client', async () => {
    const user = userEvent.setup();
    const installMarketplacePlugin = vi.fn();
    const client: StubApiClient = { ...reads(detailFixture(), []), installMarketplacePlugin };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Install' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(installMarketplacePlugin).not.toHaveBeenCalled();
  });
});

describe('PluginDetail — the connections an uninstall revokes', () => {
  const READING = 'Reading the connections it ends…';

  /** The uninstall confirm of the toolbox plugin, open over `client`'s reads. */
  async function openUninstall(client: StubApiClient) {
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, {
      client: { ...reads(detailFixture(), [installedRow()]), ...client },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Uninstall' }));
    return { user, dialog: await screen.findByRole('dialog') };
  }

  it("counts the caller's own and other people's, a line per connector of the plugin", async () => {
    const { dialog } = await openUninstall(
      endsReads(
        [
          shippedConnector({ others_connected: 2 }),
          shippedConnector({
            id: 'acme_mail',
            display_name: 'Acme Mail',
            noun: { one: 'mailbox', many: 'mailboxes' },
          }),
          shippedConnector({ id: 'acme_idle', display_name: 'Acme Idle' }),
          shippedConnector({
            id: 'other',
            display_name: 'Other',
            others_connected: 5,
            source: { kind: 'marketplace', item: 'other', plugin: 'other' },
          }),
        ],
        [
          connectionView(),
          connectionView({ connection_id: 'shared-own', visibility: 'shared', shared_with: '*' }),
          connectionView({ connection_id: 'shared-theirs', owner: 'u-2', visibility: 'shared' }),
          connectionView({ connection_id: 'gone', state: 'revoked' }),
          connectionView({ connection_id: 'mail', connector_id: 'acme_mail', state: 'expired' }),
          connectionView({ connection_id: 'idle', connector_id: 'acme_idle', state: 'revoked' }),
        ],
      ),
    );

    expect(
      await within(dialog).findByText(
        'This revokes 4 accounts of Acme Files (2 of other people), who read why on their Connectors screen.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('This revokes 1 mailbox of Acme Mail.')).toBeInTheDocument();
    expect(within(dialog).getAllByText(/^This revokes/)).toHaveLength(2);
  });

  it('says nothing of connections, and reads none, for a plugin that ships no connector', async () => {
    const ends = endsReads([]);
    const { dialog } = await openUninstall(ends);

    await readyConfirm('Uninstall');
    expect(within(dialog).queryByText(/revokes/)).toBeNull();
    expect(ends.listConnections).not.toHaveBeenCalled();
  });

  it('takes no press until it says what it revokes', async () => {
    const { dialog } = await openUninstall({
      ...endsReads([shippedConnector()]),
      listConnections: vi.fn(() => pending<never>()),
    });

    expect(await within(dialog).findByText(READING)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Uninstall' })).toBeDisabled();
  });

  it.each(['listConnectors', 'listConnections'] as const)(
    'shows a failed %s and reads it again',
    async (route) => {
      const ends = endsReads([shippedConnector()], [connectionView()]);
      ends[route].mockRejectedValueOnce(new ApiError('the store is away', 503));
      const { user, dialog } = await openUninstall(ends);

      expect(await within(dialog).findByText('the store is away')).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Uninstall' })).toBeDisabled();
      await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
      expect(
        await within(dialog).findByText('This revokes 1 account of Acme Files.'),
      ).toBeInTheDocument();
      await readyConfirm('Uninstall');
    },
  );

  it('says in the receipt what each connector lost', async () => {
    const ended = { connector_id: 'acme_files', noun: { one: 'account', many: 'accounts' } };
    const { user } = await openUninstall({
      uninstallMarketplacePlugin: vi.fn().mockResolvedValue({
        ref: 'tai42/toolbox',
        uninstalled: true,
        manifest_written: true,
        connectors_ended: [
          { ...ended, display_name: 'Acme Files', revoked_connections: 3 },
          {
            ...ended,
            connector_id: 'acme_mail',
            display_name: 'Acme Mail',
            revoked_connections: 0,
          },
        ],
        notes: [],
        reload: null,
      }),
    });
    await user.click(await readyConfirm('Uninstall'));

    expect(await screen.findByText('Revoked 3 accounts of Acme Files.')).toBeInTheDocument();
    expect(screen.getByText('Revoked no accounts of Acme Mail.')).toBeInTheDocument();
  });
});

describe('PluginDetail — install snippet', () => {
  function mockClipboard() {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    return writeText;
  }

  it('shows a copy control for the install package that flips to Copied once', async () => {
    const user = userEvent.setup();
    const writeText = mockClipboard();
    const client = reads(detailFixture({ package: 'tai42-toolbox' }), []);
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await screen.findByText('Toolbox');
    await user.click(screen.getByRole('button', { name: 'Copy' }));

    // The copy-flip spec, straight from the SDK CopyField: the package is written
    // and the button's visible face flips to "Copied".
    expect(writeText).toHaveBeenCalledWith('tai42-toolbox');
    expect(await screen.findByText('Copied')).toBeVisible();
  });
});

describe('PluginDetail — update store-off note and dialog cancels', () => {
  it('shows the muted OFF note in the update dialog when the install store is not configured', async () => {
    const user = userEvent.setup();
    const updateMarketplacePlugin = vi
      .fn()
      .mockRejectedValue(
        new ApiError(
          'the marketplace install store is not configured: set TAI_DATABASE_DEFAULT_PG_PASSWORD',
          501,
          'marketplace-not-configured',
        ),
      );
    const client: StubApiClient = {
      ...reads(detailFixture(), [installedRow({ update_available: true, latest: '2.0.0' })]),
      updateMarketplacePlugin,
    };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Update' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Update' }));

    const note = await within(dialog).findByTestId('feature-disabled');
    expect(note).toHaveTextContent(
      'the marketplace install store is not configured: set TAI_DATABASE_DEFAULT_PG_PASSWORD',
    );
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it('closes the update dialog on cancel without calling the client', async () => {
    const user = userEvent.setup();
    const updateMarketplacePlugin = vi.fn();
    const client: StubApiClient = {
      ...reads(detailFixture(), [installedRow({ update_available: true, latest: '2.0.0' })]),
      updateMarketplacePlugin,
    };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Update' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(updateMarketplacePlugin).not.toHaveBeenCalled();
  });

  it('closes the uninstall dialog on cancel without calling the client', async () => {
    const user = userEvent.setup();
    const uninstallMarketplacePlugin = vi.fn();
    const client: StubApiClient = {
      ...reads(detailFixture(), [installedRow()]),
      uninstallMarketplacePlugin,
    };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Uninstall' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(uninstallMarketplacePlugin).not.toHaveBeenCalled();
  });
});

describe('PluginDetail — a failed write that carries a recycle roll', () => {
  it('shows the roll beside the error of a failed update, a 409 included', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      ...reads(detailFixture(), [installedRow({ update_available: true, latest: '2.0.0' })]),
      updateMarketplacePlugin: vi.fn().mockRejectedValue(failureWithRoll(409)),
    };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Update' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Update' }));

    expect(
      await within(dialog).findByText(reportHeading(`${ROLL_FAILURE_HEADING} — update`)),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(ROLL_FAILURE_MESSAGE)).toBeInTheDocument();
  });

  it('shows the roll beside the error of a failed uninstall', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      ...reads(detailFixture(), [installedRow()]),
      uninstallMarketplacePlugin: vi.fn().mockRejectedValue(failureWithRoll()),
    };
    renderWithProviders(<PluginDetailOnPage refValue="tai42/toolbox" />, { client });

    await user.click(await screen.findByRole('button', { name: 'Uninstall' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await readyConfirm('Uninstall'));

    expect(
      await within(dialog).findByText(reportHeading(`${ROLL_FAILURE_HEADING} — uninstall`)),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(ROLL_FAILURE_MESSAGE)).toBeInTheDocument();
  });
});

describe('PluginDetail — an action that ends after its dialog was cancelled', () => {
  async function cancelAction(
    name: string,
    overrides: StubApiClient,
    rows: Parameters<typeof reads>[1],
  ) {
    renderWithLiveUrl<'marketplace'>((search) => <MarketplacePage search={search} />, {
      client: {
        ...reads(detailFixture(), rows),
        searchMarketplace: vi
          .fn()
          .mockResolvedValue({ listings: [], total: 0, page: 1, page_size: 20 }),
        ...overrides,
      },
      initialSearch: { plugin: 'tai42/toolbox' },
    });
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const opener = await screen.findByRole('button', { name });
    await user.click(opener);
    await user.click(await readyConfirm(name));
    await cancelDialog(screen.getByRole('dialog'));
    return { user, opener };
  }
  const updatable = () => [installedRow({ update_available: true, latest: '1.2.0' })];

  it('leaves the uninstall confirm opened since where an update lands, with its receipt', async () => {
    const update = heldWrite();
    const { user } = await cancelAction(
      'Update',
      { updateMarketplacePlugin: update.write },
      updatable(),
    );
    await user.click(screen.getByRole('button', { name: 'Uninstall' }));

    await update.land({ ...installReceipt('tai42/toolbox'), version: '1.2.0' });
    expect(screen.getByRole('dialog', { name: 'Uninstall plugin' })).toBeInTheDocument();
    expect(screen.getByText('Updated tai42/toolbox 1.2.0')).toBeInTheDocument();
  });

  it('leaves the confirm opened since where an uninstall lands', async () => {
    const uninstall = heldWrite();
    const { user, opener } = await cancelAction(
      'Uninstall',
      { uninstallMarketplacePlugin: uninstall.write },
      updatable(),
    );
    await user.click(opener);

    await uninstall.land({
      ref: 'tai42/toolbox',
      connectors_ended: [],
      notes: [],
      reload: null,
    });
    expect(screen.getByRole('dialog', { name: 'Uninstall plugin' })).toBeInTheDocument();
  });

  it.each([
    ['Install', 'installMarketplacePlugin', () => [], 'install'],
    ['Update', 'updateMarketplacePlugin', updatable, 'update'],
    ['Uninstall', 'uninstallMarketplacePlugin', updatable, 'uninstall'],
  ])(
    'says a refused %s on the page until the next action opens',
    async (name, route, rows, act) => {
      const write = heldWrite();
      const { user, opener } = await cancelAction(name, { [route]: write.write }, rows());

      await write.refuse(new ApiError('the index is unreachable', 502));
      const line = `Could not ${act} tai42/toolbox: the index is unreachable`;
      expect(screen.getByText(line)).toBeInTheDocument();
      await user.click(opener);
      expect(screen.queryByText(line)).not.toBeInTheDocument();
    },
  );

  it.each([
    ['Install', 'installMarketplacePlugin', () => []],
    ['Update', 'updateMarketplacePlugin', updatable],
  ])('keeps the focus on %s once the store says it is off', async (name, route, rows) => {
    const write = heldWrite();
    const { opener } = await cancelAction(name, { [route]: write.write }, rows());
    expect(opener).toHaveFocus();

    await write.refuse(
      new ApiError('the store is not configured', 501, 'marketplace-not-configured'),
    );
    await pressHeld(opener);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says an unconfigured store as the off note alone', async () => {
    const uninstall = heldWrite();
    await cancelAction('Uninstall', { uninstallMarketplacePlugin: uninstall.write }, updatable());

    await uninstall.refuse(
      new ApiError('the store is not configured', 501, 'marketplace-not-configured'),
    );
    expect(screen.getByText(/the store is not configured/)).toBeInTheDocument();
    expect(screen.queryByText(/Could not uninstall/)).not.toBeInTheDocument();
  });

  it('says a refused uninstall on the list the person went back to', async () => {
    const uninstall = heldWrite();
    const { user } = await cancelAction(
      'Uninstall',
      { uninstallMarketplacePlugin: uninstall.write },
      updatable(),
    );
    await user.click(screen.getByRole('button', { name: 'Back to marketplace' }));
    await screen.findByRole('heading', { name: 'Marketplace' });

    await uninstall.refuse(new ApiError('the index is unreachable', 502));
    expect(
      screen.getByText('Could not uninstall tai42/toolbox: the index is unreachable'),
    ).toBeInTheDocument();
  });

  it('says an unconfigured store on the list the person went back to', async () => {
    const uninstall = heldWrite();
    const { user } = await cancelAction(
      'Uninstall',
      { uninstallMarketplacePlugin: uninstall.write },
      updatable(),
    );
    await user.click(screen.getByRole('button', { name: 'Back to marketplace' }));
    await screen.findByRole('heading', { name: 'Marketplace' });

    await uninstall.refuse(
      new ApiError('the store is not configured', 501, 'marketplace-not-configured'),
    );
    expect(screen.getByText(/the store is not configured/)).toBeInTheDocument();
  });

  it.each([
    ['Install', 'installMarketplacePlugin', () => [], 'Installed tai42/toolbox 1.2.0'],
    ['Update', 'updateMarketplacePlugin', updatable, 'Updated tai42/toolbox 1.2.0'],
    ['Uninstall', 'uninstallMarketplacePlugin', updatable, 'Uninstalled tai42/toolbox'],
  ])(
    'shows the receipt of a landed %s on the list the person went back to, until they leave it',
    async (name, route, rows, receipt) => {
      const write = heldWrite();
      const { user } = await cancelAction(
        name,
        {
          [route]: write.write,
          searchMarketplace: vi.fn().mockResolvedValue(searchPage([searchRow()])),
        },
        rows(),
      );
      await user.click(screen.getByRole('button', { name: 'Back to marketplace' }));
      const listing = await screen.findByRole('link', { name: 'Toolbox' });

      await write.land({
        ...installReceipt('tai42/toolbox'),
        version: '1.2.0',
        notes: ['Restart the workers.'],
        connectors_ended: [],
      });
      expect(screen.getByText(receipt)).toBeInTheDocument();
      expect(screen.getByText('Restart the workers.')).toBeInTheDocument();

      await user.click(listing);
      await screen.findByRole('button', { name: 'Back to marketplace' });
      expect(screen.queryByText(receipt)).not.toBeInTheDocument();
    },
  );

  it('ends the receipt that stands when the next action opens', async () => {
    const update = heldWrite();
    const { user } = await cancelAction(
      'Update',
      { updateMarketplacePlugin: update.write },
      updatable(),
    );
    await update.land({ ...installReceipt('tai42/toolbox'), version: '1.2.0' });
    expect(screen.getByText('Updated tai42/toolbox 1.2.0')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Uninstall' }));
    expect(screen.queryByText('Updated tai42/toolbox 1.2.0')).not.toBeInTheDocument();
  });
});

describe('PluginDetail — an installed plugin whose listing cannot be read', () => {
  function renderUnlisted(overrides: StubApiClient = {}) {
    renderWithLiveUrl<'marketplace'>((search) => <MarketplacePage search={search} />, {
      client: {
        ...reads(detailFixture(), [installedRow({ missing_upstream: true })]),
        getMarketplacePlugin: vi.fn().mockRejectedValue(new ApiError('listing not found', 404)),
        ...overrides,
      },
      initialSearch: { plugin: 'tai42/toolbox' },
    });
    return userEvent.setup({ delay: null, pointerEventsCheck: 0 });
  }

  it('shows its version and uninstalls it, then offers no Install', async () => {
    const uninstallMarketplacePlugin = vi.fn().mockResolvedValue({
      ref: 'tai42/toolbox',
      connectors_ended: [],
      notes: [],
      reload: null,
    });
    const user = renderUnlisted({
      listInstalledMarketplacePlugins: vi
        .fn()
        .mockResolvedValueOnce(installedList([installedRow({ missing_upstream: true })]))
        .mockResolvedValue(installedList([])),
      uninstallMarketplacePlugin,
    });
    expect(await screen.findByText('listing not found')).toBeInTheDocument();
    expect(await screen.findByText('Installed v1.2.0')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Uninstall' }));
    await user.click(await readyConfirm('Uninstall'));
    expect(await screen.findByText('Uninstalled tai42/toolbox')).toBeInTheDocument();
    expect(uninstallMarketplacePlugin).toHaveBeenCalledWith({ ref: 'tai42/toolbox' });
    await waitFor(() => {
      expect(screen.queryByText('Installed v1.2.0')).not.toBeInTheDocument();
    });
    expect(screen.getByText('listing not found')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument();
  });

  it('keeps the open confirm while the listing is read again', async () => {
    const getMarketplacePlugin = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('listing not found', 404))
      .mockImplementation(() => pending());
    const user = renderUnlisted({ getMarketplacePlugin });
    await user.click(await screen.findByRole('button', { name: 'Uninstall' }));
    await readyConfirm('Uninstall');

    refocusWindow();
    await waitFor(() => {
      expect(screen.queryByText('listing not found')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('dialog', { name: 'Uninstall plugin' })).toBeInTheDocument();
  });

  it('offers no Update, which reads the listing', async () => {
    renderUnlisted({
      listInstalledMarketplacePlugins: vi
        .fn()
        .mockResolvedValue(
          installedList([installedRow({ update_available: true, latest: '2.0.0' })]),
        ),
    });
    expect(await screen.findByRole('button', { name: 'Uninstall' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update' })).not.toBeInTheDocument();
  });

  const LISTINGS = [
    ['is gone', () => Promise.reject(new ApiError('listing not found', 404))],
    ['failed', () => Promise.reject(new ApiError('registry down', 502))],
    ['is read', () => Promise.resolve(detailFixture({ package: null }))],
  ] as const;

  it.each(LISTINGS)(
    'shows the advisory that touches it below its actions where the listing %s',
    async (_, listing) => {
      renderUnlisted({
        getMarketplacePlugin: vi.fn(listing),
        getMarketplaceAdvisories: vi.fn().mockResolvedValue({
          ...emptyAdvisories,
          advisories: [advisory()],
        }),
      });
      const uninstall = await screen.findByRole('button', { name: 'Uninstall' });
      const summary = await screen.findByText('RCE in the shell tool.');
      expect(summary.closest('[role="alert"]')).toHaveTextContent('Security advisories');
      expect(uninstall.compareDocumentPosition(summary)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    },
  );

  it.each(LISTINGS)(
    'says that the advisories could not be read, and reads them again by keyboard, where the listing %s',
    async (_, listing) => {
      const user = renderUnlisted({
        getMarketplacePlugin: vi.fn(listing),
        getMarketplaceAdvisories: vi
          .fn()
          .mockRejectedValueOnce(new Error('advisories down'))
          .mockResolvedValue({ ...emptyAdvisories, advisories: [advisory()] }),
      });
      const uninstall = await screen.findByRole('button', { name: 'Uninstall' });
      expect(await screen.findByText('advisories down')).toBeInTheDocument();

      act(() => {
        uninstall.focus();
      });
      await user.tab();
      expect(document.activeElement).toHaveTextContent('Retry');
      await user.keyboard('{Enter}');
      expect(await screen.findByText('RCE in the shell tool.')).toBeInTheDocument();
      expect(screen.queryByText('advisories down')).not.toBeInTheDocument();
    },
  );
});
