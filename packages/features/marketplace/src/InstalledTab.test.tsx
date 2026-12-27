/**
 * Behavioural tests for the installed tab: the tri-state installed list, the
 * per-row update / up-to-date / not-in-registry status badges, the "Upgrade
 * all" action and its per-plugin
 * outcome readout, the advisories banner that appears only when an advisory
 * matches an installed plugin (and links to the detail), the advisory-failure
 * fallback that keeps the table, the table pane's keyboard reachability once it
 * outruns its column, and the "Upgrade all" control following the session's grant.
 */
import {
  ApiError,
  type MarketplaceAdvisory,
  type MarketplaceInstalled,
  type MarketplaceInstalledPlugin,
} from '@tai42/api-client';
import { flushResizeObservers, setElementOverflow } from '@tai42/studio-sdk/testing';
import {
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
  InstalledTabOnPage,
  renderWithLiveUrl,
  renderWithProviders,
  scopedProjection,
  type StubApiClient,
} from './test-utils';

function installedRow(overrides: Partial<MarketplaceInstalledPlugin>): MarketplaceInstalledPlugin {
  return {
    ref: 'tai42/toolbox',
    version: '1.0.0',
    source: 'github',
    delivery: 'package',
    installed_at: '2026-07-01T00:00:00Z',
    latest: null,
    update_available: false,
    incompatible_newer: null,
    missing_upstream: false,
    compat: { status: 'compatible', reason: null },
    items: [],
    route_mounts: {},
    ...overrides,
  };
}

/** The installed-listing envelope: the attributed rows. */
function installedList(plugins: MarketplaceInstalledPlugin[]): MarketplaceInstalled {
  return { installed: plugins };
}

function advisory(overrides: Partial<MarketplaceAdvisory>): MarketplaceAdvisory {
  return {
    id: 1,
    listing: 'tai42/toolbox',
    affected_versions: '<1.0.0',
    severity: 'high',
    summary: 'Path traversal in the file tool.',
    created_at: '2026-07-01T00:00:00Z',
    withdrawn_at: null,
    ...overrides,
  };
}

const noAdvisories = { advisories: [], fetched_at: '2026-07-10T00:00:00Z' };

/** A promise that never settles, for exercising the pending branch. */
function pending<T>(): Promise<T> {
  return new Promise<T>(() => undefined);
}

describe('InstalledTab — tri-state', () => {
  it('shows no table while the installed list is pending', () => {
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn(() => pending<MarketplaceInstalled>()),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
    };
    const { container } = renderWithProviders(<InstalledTabOnPage search={{}} />, { client });
    expect(container.querySelector('table')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a loud error with retry when the installed list fails', async () => {
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockRejectedValue(new Error('boom: installed')),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('boom: installed');
    const retry = within(alert).getByRole('button', { name: 'Retry' });
    await userEvent.click(retry);
    await waitFor(() => {
      expect(client.listInstalledMarketplacePlugins).toHaveBeenCalledTimes(2);
    });
  });

  it('shows the empty state when nothing is installed', async () => {
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });
    expect(await screen.findByText('No marketplace plugins installed')).toBeInTheDocument();
  });
});

describe('InstalledTab — status badges', () => {
  it('renders update-available, up-to-date, and not-in-registry badges', async () => {
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi
        .fn()
        .mockResolvedValue(
          installedList([
            installedRow({ ref: 'tai42/toolbox', update_available: true, latest: '2.0.0' }),
            installedRow({ ref: 'tai42/stable' }),
            installedRow({ ref: 'tai42/gone', missing_upstream: true }),
          ]),
        ),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    expect(await screen.findByText('Update available')).toBeInTheDocument();
    // Every table is inside a `ScrollRegion`: a bare table on a 320 px page
    // widens the document instead of scrolling inside its own box.
    for (const table of document.querySelectorAll('table')) {
      expect(table.closest('.tai-scroll-region')).not.toBeNull();
    }
    // `←`/`→` are in NO shipped font subset, so a literal arrow paints in a
    // platform fallback face beside Inter. The icon set carries the mark instead.
    expect(document.body.textContent).not.toMatch(/[\u2190\u2192]/u);
    expect(screen.getByText('Up to date')).toBeInTheDocument();
    expect(screen.getByText('Not in the registry')).toBeInTheDocument();
  });
});

describe('InstalledTab — a version this core does not take', () => {
  function clientWith(row: Partial<MarketplaceInstalledPlugin>): StubApiClient {
    return {
      listInstalledMarketplacePlugins: vi
        .fn()
        .mockResolvedValue(installedList([installedRow(row)])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
    };
  }

  it('says that an installed plugin does not fit, with the served reason', async () => {
    const reason = 'tai42-toolbox requires tai42-contract <2, but 2.1.0 is running';
    renderWithProviders(<InstalledTabOnPage search={{}} />, {
      client: clientWith({ compat: { status: 'incompatible', reason } }),
    });
    expect(await screen.findByText('Does not fit this core')).toBeInTheDocument();
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryByText('Up to date')).toBeNull();
  });

  it('names a newer version that does not fit, in place of "Up to date"', async () => {
    renderWithProviders(<InstalledTabOnPage search={{}} />, {
      client: clientWith({ latest: '9.0.0', incompatible_newer: '9.0.0' }),
    });
    expect(
      await screen.findByText('v9.0.0 is published but does not fit this core'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Up to date')).toBeNull();
    expect(screen.queryByText('Update available')).toBeNull();
  });
});

describe('InstalledTab — source and delivery', () => {
  it('labels a descriptor row: source `spec` reads "descriptor" and delivery is "descriptor"', async () => {
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi
        .fn()
        .mockResolvedValue(
          installedList([
            installedRow({ ref: 'iota/relay', source: 'spec', delivery: 'descriptor' }),
            installedRow({ ref: 'acme/toolbox', source: 'github', delivery: 'package' }),
          ]),
        ),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    const descriptorRow = (await screen.findByText('iota/relay')).closest('tr');
    if (descriptorRow === null) throw new Error('no descriptor row');
    // `spec` never shows raw — it reads as "descriptor" in the source cell, and the
    // delivery cell says "descriptor" too (the plugin names no package).
    expect(within(descriptorRow).queryByText('spec')).toBeNull();
    expect(within(descriptorRow).getAllByText('descriptor')).toHaveLength(2);

    const packageRow = (await screen.findByText('acme/toolbox')).closest('tr');
    if (packageRow === null) throw new Error('no package row');
    expect(within(packageRow).getByText('github')).toBeInTheDocument();
    expect(within(packageRow).getByText('package')).toBeInTheDocument();
  });
});

describe('InstalledTab — advisories banner', () => {
  it('shows the banner only when an advisory matches an installed plugin', async () => {
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([installedRow({})])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue({
        advisories: [advisory({ listing: 'other/thing' })],
        fetched_at: '2026-07-10T00:00:00Z',
      }),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    await screen.findByRole('table');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders the banner and links each ref to the detail', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([installedRow({})])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue({
        advisories: [advisory({})],
        fetched_at: '2026-07-10T00:00:00Z',
      }),
    };
    const { navigate } = renderWithProviders(<InstalledTabOnPage search={{ tab: 'installed' }} />, {
      client,
    });

    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('1 security advisory affects installed plugins');
    expect(banner).toHaveTextContent('Path traversal in the file tool.');

    await user.click(within(banner).getByRole('link', { name: 'tai42/toolbox' }));
    expect(navigate).toHaveBeenCalledWith('marketplace', {
      tab: 'installed',
      plugin: 'tai42/toolbox',
    });
  });

  it('pluralizes the banner heading for multiple advisories', async () => {
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi
        .fn()
        .mockResolvedValue(installedList([installedRow({}), installedRow({ ref: 'tai42/other' })])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue({
        advisories: [advisory({ id: 1 }), advisory({ id: 2, listing: 'tai42/other' })],
        fetched_at: '2026-07-10T00:00:00Z',
      }),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('2 security advisories affect installed plugins');
  });

  it('keeps the table and shows an inline error when advisories fail', async () => {
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([installedRow({})])),
      getMarketplaceAdvisories: vi.fn().mockRejectedValue(new Error('boom: advisories')),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    expect(await screen.findByRole('table')).toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('boom: advisories');
  });
});

describe('InstalledTab — a failed re-read', () => {
  it("keeps the table and the advisories banner, said on the screen's line", async () => {
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi
        .fn()
        .mockResolvedValueOnce(installedList([installedRow({})]))
        .mockRejectedValue(new Error('installed down')),
      getMarketplaceAdvisories: vi
        .fn()
        .mockResolvedValueOnce({ ...noAdvisories, advisories: [advisory({})] })
        .mockRejectedValue(new Error('advisories down')),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });
    expect(await screen.findByRole('table')).toBeInTheDocument();
    refocusWindow();
    const line = await screen.findByText(/^Could not refresh marketplace: /);
    await waitFor(() => {
      expect(line).toHaveTextContent('installed down; advisories down');
    });
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText(/security advisory affects installed plugins/)).toBeInTheDocument();
  });
});

describe('InstalledTab — upgrade all', () => {
  it('reports the roll, the awaiting workers and the write spans the batch left', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([installedRow({})])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
      upgradeAllMarketplacePlugins: vi.fn().mockResolvedValue({
        results: [
          {
            ref: 'tai42/toolbox',
            outcome: 'upgraded',
            detail: '1.0.0 -> 2.0.0',
            span_release_error: 'OSError: span one',
          },
          {
            ref: 'tai42/stable',
            outcome: 'up-to-date',
            detail: '1.0.0 is the latest compatible version',
            span_release_error: null,
          },
          {
            ref: 'tai42/flaky',
            outcome: 'failed',
            detail: 'pip install failed',
            span_release_error: 'OSError: span two',
          },
        ],
        recycle: {
          recycle: [],
          skipped: [],
          fresh: [],
          recycle_stopped: { kind: 'serve', name: 'serve-2', detail: 'old life still present' },
        },
        awaiting_respawn: [{ name: 'serve-2', keys: ['TAI_KEY'] }],
        roll_deferred: false,
        roll_deferred_to: null,
      }),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    await user.click(await screen.findByRole('button', { name: 'Upgrade all' }));

    expect(await screen.findByTestId('recycle-stopped')).toHaveTextContent(
      'The recycle stopped at serve-2 (serve workers)',
    );
    expect(screen.getByRole('region', { name: 'Worker recycle — upgrade all' })).toBeVisible();
    expect(
      screen.getByText(reportHeading('1 worker has settings it has not applied — upgrade all')),
    ).toBeInTheDocument();
    expect(
      screen.getByText('tai42/toolbox: OSError: span one; tai42/flaky: OSError: span two'),
    ).toBeInTheDocument();
  });

  it('reads a text true for a restartable and a refused worker when the reply names only the worker', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([installedRow({})])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
      upgradeAllMarketplacePlugins: vi.fn().mockResolvedValue({
        results: [
          {
            ref: 'tai42/toolbox',
            outcome: 'upgraded',
            detail: '1.0.0 -> 2.0.0',
            span_release_error: null,
          },
        ],
        recycle: null,
        awaiting_respawn: [{ name: 'backend-1', keys: ['K'] }],
        roll_deferred: false,
        roll_deferred_to: null,
      }),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    await user.click(await screen.findByRole('button', { name: 'Upgrade all' }));

    const heading = await screen.findByText(
      reportHeading('1 worker has settings it has not applied — upgrade all'),
    );
    const panel = heading.closest('[role="status"]');
    if (!(panel instanceof HTMLElement)) throw new Error('the panel is not a status region');
    expect(panel).toHaveTextContent(
      'These settings take effect only when this worker restarts. If its new build failed, fix the stored configuration first, since a restart may fail the same way. Then restart it through your deployment’s supervisor (on a bare server, restart the server).',
    );
    expect(within(panel).getByRole('listitem')).toHaveTextContent('backend-1has not applied:K');
    expect(screen.queryByText(/needs a restart/)).toBeNull();
    expect(screen.queryByTestId('recycle-stopped')).toBeNull();
  });

  it('runs the upgrade, renders the per-plugin readout, and refetches server state', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([installedRow({})])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
      upgradeAllMarketplacePlugins: vi.fn().mockResolvedValue({
        results: [
          {
            ref: 'tai42/toolbox',
            outcome: 'upgraded',
            detail: '1.0.0 -> 2.0.0',
            span_release_error: null,
          },
          {
            ref: 'tai42/stable',
            outcome: 'up-to-date',
            detail: '1.0.0 is the latest compatible version',
            span_release_error: null,
          },
          {
            ref: 'tai42/orphan',
            outcome: 'no-compatible-version',
            detail: 'newest is 9.0.0',
            span_release_error: null,
          },
          {
            ref: 'tai42/flaky',
            outcome: 'failed',
            detail: 'pip install failed',
            span_release_error: null,
          },
        ],
        recycle: null,
        awaiting_respawn: [],
        roll_deferred: false,
        roll_deferred_to: null,
      }),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Upgrade all' }));

    expect(await screen.findByText('Upgrade results')).toBeInTheDocument();
    expect(client.upgradeAllMarketplacePlugins).toHaveBeenCalledTimes(1);
    expect(screen.getByText('upgraded')).toBeInTheDocument();
    expect(screen.getByText('up-to-date')).toBeInTheDocument();
    expect(screen.getByText('no-compatible-version')).toBeInTheDocument();
    expect(screen.getByText('failed')).toBeInTheDocument();
    expect(screen.getByText('1.0.0 -> 2.0.0')).toBeInTheDocument();
    expect(screen.getByText('newest is 9.0.0')).toBeInTheDocument();
    // The app upgraded plugins and reloaded, so server-derived caches refetch.
    await waitFor(() => {
      expect(client.listInstalledMarketplacePlugins).toHaveBeenCalledTimes(2);
    });
  });

  it('shows a loud error when the upgrade run itself fails, keeping the table', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([installedRow({})])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
      upgradeAllMarketplacePlugins: vi.fn().mockRejectedValue(new Error('boom: upgrade-all')),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Upgrade all' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('boom: upgrade-all');
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('reads the installed plugins again after a run that ended in an error', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi
        .fn()
        .mockResolvedValueOnce(installedList([installedRow({ version: '1.0.0' })]))
        .mockResolvedValue(installedList([installedRow({ version: '2.0.0' })])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
      upgradeAllMarketplacePlugins: vi.fn().mockRejectedValue(new Error('boom: recycle')),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    await screen.findByText('1.0.0');
    await user.click(screen.getByRole('button', { name: 'Upgrade all' }));

    expect(await screen.findByText('2.0.0')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('boom: recycle');
  });

  it('shows the OFF note and disables Upgrade all when the install store is not configured', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([installedRow({})])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
      upgradeAllMarketplacePlugins: vi
        .fn()
        .mockRejectedValue(
          new ApiError(
            'the marketplace install store is not configured: set TAI_DATABASE_DEFAULT_PG_PASSWORD',
            501,
            'marketplace-not-configured',
          ),
        ),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Upgrade all' }));

    // The 501 is the muted OFF note (the server's message), never a red error.
    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
    expect(
      screen.getByText(
        'the marketplace install store is not configured: set TAI_DATABASE_DEFAULT_PG_PASSWORD',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    await pressHeld(screen.getByRole('button', { name: 'Upgrade all' }));
    expect(client.upgradeAllMarketplacePlugins).toHaveBeenCalledTimes(1);
    // The installed list stays — the 200-empty reads are untouched.
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});

describe('InstalledTab — the table pane is reachable without a pointer', () => {
  it('names the pane holding the table, and only while it actually scrolls', async () => {
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([installedRow({})])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    // The pane is located through the table it holds, not through a class, so
    // this fails on a pane that is measured by nothing rather than on a rename.
    const pane = (await screen.findByRole('table')).parentElement;
    if (pane === null) throw new Error('the table has no containing pane');

    setElementOverflow(pane, false);
    act(() => {
      flushResizeObservers();
    });
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(pane).not.toHaveAttribute('tabindex');

    setElementOverflow(pane, true);
    act(() => {
      flushResizeObservers();
    });
    expect(screen.getByRole('region', { name: 'Installed plugins' })).toBe(pane);
    expect(pane).toHaveAttribute('tabindex', '0');
  });
});

describe('InstalledTab — Upgrade all follows the grant', () => {
  it('draws no Upgrade all button without the upgrade-all route, and says why', async () => {
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([installedRow({})])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, {
      client,
      projection: scopedProjection(),
    });
    await screen.findByRole('table');
    const line = await screen.findByText(/This session cannot upgrade plugins\./);
    expect(line).toHaveTextContent(
      'Upgrading all needs administrator access to POST /api/marketplace/upgrade-all; ask an administrator to upgrade them.',
    );
    expect(line.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Upgrade all' })).toBeNull();
  });
});

describe('InstalledTab — a failed upgrade-all that carries a recycle roll', () => {
  it('shows the roll beside the error', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listInstalledMarketplacePlugins: vi.fn().mockResolvedValue(installedList([installedRow({})])),
      getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
      upgradeAllMarketplacePlugins: vi.fn().mockRejectedValue(failureWithRoll()),
    };
    renderWithProviders(<InstalledTabOnPage search={{}} />, { client });

    await user.click(await screen.findByRole('button', { name: 'Upgrade all' }));

    expect(
      await screen.findByText(reportHeading(`${ROLL_FAILURE_HEADING} — upgrade all`)),
    ).toBeInTheDocument();
    expect(screen.getByText(ROLL_FAILURE_MESSAGE)).toBeInTheDocument();
  });
});

describe('MarketplacePage — an upgrade-all the person left the Installed tab of', () => {
  it('is still running on return, and its results outlive a tab switch', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const upgrade = heldWrite();
    renderWithLiveUrl<'marketplace'>((search) => <MarketplacePage search={search} />, {
      client: {
        listInstalledMarketplacePlugins: vi
          .fn()
          .mockResolvedValue(installedList([installedRow({})])),
        getMarketplaceAdvisories: vi.fn().mockResolvedValue(noAdvisories),
        searchMarketplace: vi
          .fn()
          .mockResolvedValue({ listings: [], total: 0, page: 1, page_size: 20 }),
        upgradeAllMarketplacePlugins: upgrade.write,
      },
      initialSearch: { tab: 'installed' },
    });
    await user.click(await screen.findByRole('button', { name: 'Upgrade all' }));
    await user.click(screen.getByRole('tab', { name: 'Browse' }));
    await user.click(screen.getByRole('tab', { name: 'Installed' }));
    expect(await screen.findByRole('button', { name: 'Upgrading…' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Browse' }));
    await upgrade.land({
      results: [
        {
          ref: 'tai42/flaky',
          outcome: 'failed',
          detail: 'the wheel does not build',
          span_release_error: null,
        },
      ],
      recycle: null,
      awaiting_respawn: [],
      roll_deferred: false,
      roll_deferred_to: null,
    });
    await user.click(screen.getByRole('tab', { name: 'Installed' }));
    expect(await screen.findByText('Upgrade results')).toBeInTheDocument();
    expect(screen.getByText('the wheel does not build')).toBeInTheDocument();
  });
});
