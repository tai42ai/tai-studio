/**
 * The windows where the server picks another version than the one the listing describes: the
 * fields, the acceptance and the body are of the picked version.
 */
import type { MarketplaceInstallPreview, MarketplacePluginDetail } from '@tai42/api-client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MountInstallDialog } from './mount-install';
import { PluginInstallDialog, PluginInstallPanel } from './plugin-install';
import type { RouteItem } from './route-items';
import {
  installReceipt,
  listingDetail,
  noop,
  previewFixture,
  previewItem,
  renderWithApi,
} from './test-install-fixtures';

interface PreviewBody {
  route_mounts?: Record<string, string> | null;
}

/** A listing whose version published last, 2.0.0, carries a channel per name of `items`. */
function listed(items: readonly string[]): MarketplacePluginDetail {
  return listingDetail({
    version: '2.0.0',
    items: items.map((name) => ({
      kind: 'channel',
      name,
      required_env: [{ name: 'RELAY_KEY', secret: true }],
      routes: routesOf(name),
    })),
  });
}

function routesOf(name: string): RouteItem['routes'] {
  return {
    base: `channels/${name}`,
    paths: [{ path: '/inbound', methods: ['POST'], public: false }],
  };
}

/** The server: it picks 1.4.9 with a channel per name of `items`, and refuses a base of any other. */
function picks(items: readonly string[], overrides: Partial<MarketplaceInstallPreview> = {}) {
  return vi.fn(({ route_mounts }: PreviewBody): Promise<MarketplaceInstallPreview> => {
    const other = Object.keys(route_mounts ?? {}).find((name) => !items.includes(name));
    if (other !== undefined) {
      return Promise.reject(new Error(`'${other}' is not a route-carrying item`));
    }
    return Promise.resolve(
      previewFixture({
        version: '1.4.9',
        items: items.map((name) =>
          previewItem(name, `channels/${name}`, route_mounts?.[name] ?? `channels/${name}`),
        ),
        ...overrides,
      }),
    );
  });
}

describe.each([
  ['PluginInstallDialog', PluginInstallDialog],
  ['PluginInstallPanel', PluginInstallPanel],
])('%s — another version is picked than the listing describes', (_name, Install) => {
  it('draws and sends the bases of the picked version', async () => {
    const user = userEvent.setup();
    const previewMarketplaceInstall = picks(['web']);
    const installMarketplacePlugin = vi.fn().mockResolvedValue(installReceipt());
    renderWithApi(
      <Install
        refValue="acme/relay"
        version={null}
        detail={listed(['web', 'inbound'])}
        onInstalled={noop}
        onDismiss={noop}
      />,
      { previewMarketplaceInstall, installMarketplacePlugin },
    );
    expect(await screen.findByLabelText('web base')).toHaveValue('channels/web');
    expect(screen.queryByLabelText('inbound base')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() => {
      expect(installMarketplacePlugin).toHaveBeenCalledWith({
        ref: 'acme/relay',
        version: '1.4.9',
        route_mounts: { web: 'channels/web' },
        accept_public_routes: false,
      });
    });
  });

  it('asks for the acceptance of a public route the listing does not name', async () => {
    const user = userEvent.setup();
    const rows = [{ item: 'web', full_path: '/api/channels/web/inbound', methods: ['POST'] }];
    const installMarketplacePlugin = vi.fn().mockResolvedValue(installReceipt());
    renderWithApi(
      <Install
        refValue="acme/relay"
        version={null}
        detail={listed([])}
        onInstalled={noop}
        onDismiss={noop}
      />,
      {
        previewMarketplaceInstall: picks(['web'], {
          public_routes: rows as MarketplaceInstallPreview['public_routes'],
          new_public_routes: rows as MarketplaceInstallPreview['new_public_routes'],
          requires_public_acceptance: true,
        }),
        installMarketplacePlugin,
      },
    );
    const accept = await screen.findByRole('checkbox', {
      name: 'I accept these routes are served without authentication',
    });
    expect(screen.getByRole('button', { name: 'Install' })).toBeDisabled();
    await user.click(accept);
    await user.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() => {
      expect(installMarketplacePlugin).toHaveBeenCalledWith(
        expect.objectContaining({ version: '1.4.9', accept_public_routes: true }),
      );
    });
  });

  it('installs plainly where the picked version carries no route', async () => {
    const user = userEvent.setup();
    const installMarketplacePlugin = vi.fn().mockResolvedValue(installReceipt());
    renderWithApi(
      <Install
        refValue="acme/relay"
        version={null}
        detail={listed(['web'])}
        onInstalled={noop}
        onDismiss={noop}
      />,
      { previewMarketplaceInstall: picks([]), installMarketplacePlugin },
    );
    expect(
      await screen.findByText(
        'Install acme/relay v1.4.9? The app will pip-install the package and reload.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('web base')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() => {
      expect(installMarketplacePlugin).toHaveBeenCalledWith({
        ref: 'acme/relay',
        version: '1.4.9',
      });
    });
  });

  it.each([
    { version: '2.0.0', named: true },
    { version: '1.4.9', named: false },
  ])('names the item a variable is for of the described version alone: $version', async (each) => {
    renderWithApi(
      <Install
        refValue="acme/relay"
        version={null}
        detail={listed(['web'])}
        onInstalled={noop}
        onDismiss={noop}
      />,
      {
        previewMarketplaceInstall: picks(['web'], {
          version: each.version,
          required_env: [{ name: 'RELAY_KEY', secret: false }],
          missing_env: ['RELAY_KEY'],
        }),
      },
    );
    await screen.findByLabelText('RELAY_KEY');
    expect(screen.queryByText('Required by web') !== null).toBe(each.named);
    // The secret mark is the preview's, whatever the listing says.
    expect(screen.getByRole('checkbox', { name: 'Store as secret' })).not.toBeChecked();
  });
});

describe('MountInstallDialog — a refused preview', () => {
  it('says why the first preview is refused, draws no base and holds the act', async () => {
    renderWithApi(
      <MountInstallDialog
        refValue="acme/relay"
        version={null}
        verb="Install"
        routeItems={[{ name: 'web', kind: 'channel', routes: routesOf('web') }]}
        onDone={noop}
        onDismiss={noop}
      />,
      {
        previewMarketplaceInstall: vi
          .fn()
          .mockRejectedValue(new Error('no version fits this core')),
      },
    );
    expect(await screen.findByText('no version fits this core')).toBeInTheDocument();
    expect(screen.getByText('Install acme/relay?')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Install' })).toBeDisabled();
  });

  it('keeps the fields through a refused edit, and an edit taken back is asked for no more', async () => {
    const user = userEvent.setup();
    const server = picks(['web']);
    const previewMarketplaceInstall = vi.fn((body: PreviewBody) =>
      body.route_mounts?.web === undefined ? server(body) : Promise.reject(new Error('bad base')),
    );
    renderWithApi(
      <MountInstallDialog
        refValue="acme/relay"
        version={null}
        verb="Update"
        routeItems={[]}
        onDone={noop}
        onDismiss={noop}
      />,
      { previewMarketplaceInstall },
    );
    const base = await screen.findByLabelText('web base');
    await user.type(base, '/');
    expect(await screen.findByText('bad base')).toBeInTheDocument();
    expect(screen.getByText(/The update preview failed/)).toBeInTheDocument();
    await user.type(base, '{Backspace}');
    expect(await screen.findByText('/api/channels/web/inbound')).toBeInTheDocument();
    expect(previewMarketplaceInstall).toHaveBeenLastCalledWith(
      { ref: 'acme/relay', version: undefined },
      expect.anything(),
    );
    expect(screen.getByRole('button', { name: 'Update' })).toBeEnabled();
  });

  it('updates plainly where the picked version carries no route', async () => {
    const user = userEvent.setup();
    const updateMarketplacePlugin = vi.fn().mockResolvedValue(installReceipt());
    renderWithApi(
      <MountInstallDialog
        refValue="acme/relay"
        version={null}
        verb="Update"
        routeItems={[{ name: 'web', kind: 'channel', routes: routesOf('web') }]}
        onDone={noop}
        onDismiss={noop}
      />,
      {
        previewMarketplaceInstall: picks([], { delivery: 'descriptor' }),
        updateMarketplacePlugin,
      },
    );
    expect(
      await screen.findByText(
        'Update acme/relay v1.4.9? The app will re-fetch the descriptor and reload.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Update' }));
    await waitFor(() => {
      expect(updateMarketplacePlugin).toHaveBeenCalledWith({ ref: 'acme/relay', version: '1.4.9' });
    });
  });
});
