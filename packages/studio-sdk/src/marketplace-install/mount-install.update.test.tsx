/**
 * MountInstallDialog on UPDATE: each base input holds the mount the server answers, and an
 * edit-free update omits untouched items, so a non-default base survives.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MountInstallDialog } from './mount-install';
import type { RouteItem } from './route-items';
import {
  installReceipt,
  noop,
  previewFixture,
  previewItem,
  renderWithApi,
  routeItems,
} from './test-install-fixtures';

interface PreviewBody {
  route_mounts?: Record<string, string> | null;
}

/** The server: the plugin stands at the bases `stored` holds at the moment it is asked. */
function mountedAt(stored: Readonly<Record<string, string>>) {
  return vi.fn(({ route_mounts }: PreviewBody) =>
    Promise.resolve(
      previewFixture({
        items: Object.entries(stored).map(([name, base]) =>
          previewItem(name, `channels/${name}`, route_mounts?.[name] ?? base),
        ),
      }),
    ),
  );
}

describe('MountInstallDialog — update seeds from and preserves the stored mount', () => {
  it('prefills each base input from the stored mount, not the declared default', async () => {
    const updateMarketplacePlugin = vi.fn();
    const client = {
      previewMarketplaceInstall: mountedAt({ web: 'channels/relay-2' }),
      updateMarketplacePlugin,
    };
    renderWithApi(
      <MountInstallDialog
        refValue="acme/relay"
        version="1.0.0"
        verb="Update"
        routeItems={routeItems()}
        // Installed at a NON-default base.
        storedMounts={{ web: 'channels/relay-2' }}
        onDone={noop}
        onDismiss={noop}
      />,
      client,
    );
    // A base input seeds from the stored mount, not the declared default, so an
    // item installed at a non-default base shows that base on reopen.
    const baseInput = await screen.findByLabelText<HTMLInputElement>('web base');
    expect(baseInput.value).toBe('channels/relay-2');
  });

  it('a non-default stored base survives an edit-free update: route_mounts is empty', async () => {
    const user = userEvent.setup();
    const updateMarketplacePlugin = vi.fn().mockResolvedValue(installReceipt());
    const client = {
      previewMarketplaceInstall: mountedAt({ web: 'channels/relay-2' }),
      updateMarketplacePlugin,
    };
    renderWithApi(
      <MountInstallDialog
        refValue="acme/relay"
        version="1.0.0"
        verb="Update"
        routeItems={routeItems()}
        storedMounts={{ web: 'channels/relay-2' }}
        onDone={noop}
        onDismiss={noop}
      />,
      client,
    );
    await screen.findByText('/api/channels/relay-2/inbound');
    await user.click(screen.getByRole('button', { name: 'Update' }));
    // An edit-free update omits untouched items from route_mounts, so the server's
    // stored-mount precedence preserves the non-default base 'channels/relay-2'.
    await waitFor(() => {
      expect(updateMarketplacePlugin).toHaveBeenCalledWith({
        ref: 'acme/relay',
        version: '1.0.0',
        route_mounts: {},
        accept_public_routes: false,
      });
    });
  });

  it('sends ONLY the operator-changed base and omits the unchanged item', async () => {
    const user = userEvent.setup();
    const updateMarketplacePlugin = vi.fn().mockResolvedValue(installReceipt());
    const client = {
      previewMarketplaceInstall: mountedAt({
        web: 'channels/relay-2',
        api: 'routers/api-2',
      }),
      updateMarketplacePlugin,
    };
    const twoItems: RouteItem[] = [
      ...routeItems(),
      {
        name: 'api',
        kind: 'router',
        routes: {
          base: 'routers/api',
          paths: [{ path: '/ping', methods: ['GET'], public: false }],
        },
      },
    ];
    renderWithApi(
      <MountInstallDialog
        refValue="acme/relay"
        version="1.0.0"
        verb="Update"
        routeItems={twoItems}
        storedMounts={{ web: 'channels/relay-2', api: 'routers/api-2' }}
        onDone={noop}
        onDismiss={noop}
      />,
      client,
    );
    await screen.findByText('/api/channels/relay-2/inbound');
    const webInput = screen.getByLabelText('web base');
    await user.clear(webInput);
    await user.type(webInput, 'channels/relay-9');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Update' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Update' }));
    // Only 'web' changed from its stored base; 'api' is unchanged → omitted so the
    // server preserves its stored 'routers/api-2'.
    await waitFor(() => {
      expect(updateMarketplacePlugin).toHaveBeenCalledWith({
        ref: 'acme/relay',
        version: '1.0.0',
        route_mounts: { web: 'channels/relay-9' },
        accept_public_routes: false,
      });
    });
  });

  it('shows the base the plugin stands at now, not the one the page read, and takes that one as an edit', async () => {
    const user = userEvent.setup();
    const updateMarketplacePlugin = vi.fn().mockResolvedValue(installReceipt());
    renderWithApi(
      <MountInstallDialog
        refValue="acme/relay"
        version="1.0.0"
        verb="Update"
        routeItems={routeItems()}
        storedMounts={{ web: 'channels/relay-2' }}
        onDone={noop}
        onDismiss={noop}
      />,
      {
        previewMarketplaceInstall: mountedAt({ web: 'channels/relay-3' }),
        updateMarketplacePlugin,
      },
    );
    await screen.findByText('/api/channels/relay-3/inbound');
    const base = screen.getByLabelText('web base');
    expect(base).toHaveValue('channels/relay-3');
    await user.type(base, '{Backspace}2');
    await screen.findByText('/api/channels/relay-2/inbound');
    await user.click(screen.getByRole('button', { name: 'Update' }));
    await waitFor(() => {
      expect(updateMarketplacePlugin).toHaveBeenCalledWith({
        ref: 'acme/relay',
        version: '1.0.0',
        route_mounts: { web: 'channels/relay-2' },
        accept_public_routes: false,
      });
    });
  });

  it('follows the stored mount once an edit is taken back', async () => {
    const user = userEvent.setup();
    const stored = { web: 'channels/relay-2' };
    renderWithApi(
      <MountInstallDialog
        refValue="acme/relay"
        version="1.0.0"
        verb="Update"
        routeItems={routeItems()}
        storedMounts={{ web: 'channels/relay-2' }}
        onDone={noop}
        onDismiss={noop}
      />,
      { previewMarketplaceInstall: mountedAt(stored) },
    );
    const base = await screen.findByLabelText('web base');
    await user.type(base, '9');
    await screen.findByText('/api/channels/relay-29/inbound');
    stored.web = 'channels/relay-3';
    await user.type(base, '{Backspace}');
    await screen.findByText('/api/channels/relay-3/inbound');
    expect(base).toHaveValue('channels/relay-3');
  });

  it('names and updates to the version the preview resolved', async () => {
    const user = userEvent.setup();
    const updateMarketplacePlugin = vi.fn().mockResolvedValue(installReceipt());
    renderWithApi(
      <MountInstallDialog
        refValue="acme/relay"
        version={null}
        verb="Update"
        routeItems={routeItems()}
        storedMounts={{ web: 'channels/web' }}
        onDone={noop}
        onDismiss={noop}
      />,
      {
        previewMarketplaceInstall: vi.fn().mockResolvedValue(previewFixture({ version: '1.4.0' })),
        updateMarketplacePlugin,
      },
    );
    expect(await screen.findByText(/Update acme\/relay v1\.4\.0\?/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Update' }));
    await waitFor(() => {
      expect(updateMarketplacePlugin).toHaveBeenCalledWith(
        expect.objectContaining({ ref: 'acme/relay', version: '1.4.0' }),
      );
    });
  });
});
