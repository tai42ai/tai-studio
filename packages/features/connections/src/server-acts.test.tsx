/**
 * The acts on servers as the Connections page offers them: "Add MCP server" in the
 * header with its hand-off to the client credentials, and each service card's menu —
 * "Client credentials" on a connector with an OAuth way, "Remove" on a server added by
 * its address — each for a session the act's route admits.
 */
import { ApiError } from '@tai42/api-client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ConnectionsPage } from './connections-page';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  discovered,
  installedServer,
  installReceipt,
  makeClient,
  readsDelivered,
  renderWithProviders,
  scopedProjection,
} from './test-utils';
import { part, renderPage } from './test-utils-page';

const ADD = 'Add MCP server';
const REMOVE = 'Remove this server?';

const server = connector({
  id: 'remote_files',
  item: 'remote_files',
  display_name: 'Remote files',
});
const formOnly = connector({
  id: 'acme_keys',
  item: 'acme-keys',
  display_name: 'Acme Keys',
  ways: [{ id: 'key', label: 'API key', kind: 'form', fields: [] }],
});

const listed = {
  listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([server, connector(), formOnly])),
  listInstalledMarketplacePlugins: vi.fn().mockResolvedValue({
    installed: [installedServer(), installedServer({ ref: 'acme-files', source: 'registry' })],
  }),
};

const vendorApp = {
  getVendorAppDiscovery: vi.fn().mockResolvedValue({
    authorization_servers: ['https://login.example.com'],
    client_set: false,
    redirect_uri: 'https://studio.example.com/oauth/callback',
  }),
};

interface Route {
  readonly path: string;
  readonly methods: string[];
}

const SEARCH: Route = { path: '/api/marketplace/search', methods: ['GET'] };
const INSTALLED: Route = { path: '/api/marketplace/installed', methods: ['GET'] };

/** The page for a session reaching the connections' reads, the marketplace's `reads` and `writes` alone. */
function renderScoped(
  writes: readonly Route[],
  {
    reads = [SEARCH, INSTALLED],
    overrides = {},
  }: { reads?: readonly Route[]; overrides?: Parameters<typeof makeClient>[0] } = {},
) {
  const client = makeClient({ ...listed, ...overrides });
  const rendered = renderWithProviders(<ConnectionsPage search={{}} />, {
    client,
    projection: scopedProjection({
      routes: [
        { path: '/api/connections/connectors', methods: ['GET'] },
        { path: '/api/connections', methods: ['GET'] },
        ...reads,
        ...writes,
      ],
    }),
  });
  return { ...rendered, client };
}

const INSTALL = { path: '/api/marketplace/install', methods: ['POST'] };
const UNINSTALL = { path: '/api/marketplace/uninstall', methods: ['POST'] };
const VENDOR_APP = {
  path: '/api/marketplace/items/{item}/connectors/{connector}/vendor-app',
  methods: ['GET', 'PUT'],
};

function menuOf(service: string): HTMLElement | null {
  return within(part('Services')).queryByRole('button', {
    name: `Actions for the ${service} service`,
  });
}

/** The labels of the acts the card of `service` offers, its menu left open. */
function offersOf(service: string): (string | null)[] {
  const menu = menuOf(service);
  if (menu === null) return [];
  fireEvent.click(menu);
  return screen.getAllByRole('menuitem').map((item) => item.textContent);
}

async function servicesRead(): Promise<void> {
  await within(part('Services')).findByText('Remote files');
  await readsDelivered();
}

describe("a service card's menu", () => {
  it('offers the client credentials where a way is OAuth, and the removal on a server added by its address alone', async () => {
    renderPage(listed);
    await servicesRead();
    expect(offersOf('Remote files')).toEqual(['Client credentials', 'Remove']);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(offersOf('Acme Files')).toEqual(['Client credentials']);
    expect(menuOf('Acme Keys')).toBeNull();
  });

  it.each([
    { what: 'the install alone', writes: [INSTALL], offers: [] },
    { what: 'the install and the uninstall', writes: [INSTALL, UNINSTALL], offers: ['Remove'] },
    {
      what: 'the install and the vendor app',
      writes: [INSTALL, VENDOR_APP],
      offers: ['Client credentials'],
    },
    { what: 'nothing', writes: [], offers: [] },
    { what: 'the uninstall alone', writes: [UNINSTALL], offers: ['Remove'] },
    { what: 'the vendor app alone', writes: [VENDOR_APP], offers: ['Client credentials'] },
    {
      what: 'the uninstall and the vendor app',
      writes: [UNINSTALL, VENDOR_APP],
      offers: ['Client credentials', 'Remove'],
    },
  ])('follows what the session may write: $what', async ({ writes, offers }) => {
    renderScoped(writes);
    await servicesRead();
    expect(offersOf('Remote files')).toEqual(offers);
  });

  it('offers the removal to a session that reaches the installed read and not the search', async () => {
    const { client } = renderScoped([UNINSTALL], { reads: [INSTALLED] });
    await servicesRead();
    expect(offersOf('Remote files')).toEqual(['Remove']);
    expect(client.searchMarketplace).not.toHaveBeenCalled();
  });

  it('offers no removal to a session that does not reach the installed read', async () => {
    const { client } = renderScoped([UNINSTALL], { reads: [SEARCH] });
    await servicesRead();
    expect(offersOf('Remote files')).toEqual([]);
    expect(client.listInstalledMarketplacePlugins).not.toHaveBeenCalled();
  });

  it('says the installed read it stands on failed, where no listing says it', async () => {
    renderScoped([UNINSTALL], {
      overrides: {
        listInstalledMarketplacePlugins: vi.fn().mockRejectedValue(new Error('rows down')),
      },
    });
    await servicesRead();
    expect(
      await within(part('Services')).findByText('Could not load the installed services: rows down'),
    ).toBeInTheDocument();
  });
});

describe('the client credentials from a card', () => {
  it("open on that card's connector, and close", async () => {
    renderPage({ ...listed, ...vendorApp });
    await servicesRead();
    offersOf('Remote files');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Client credentials' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Client credentials for Remote files',
    });
    expect(vendorApp.getVendorAppDiscovery).toHaveBeenCalledWith(
      'remote_files',
      'remote_files',
      expect.anything(),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(menuOf('Remote files')).toHaveFocus();
    });
  });
});

describe('the removal from a card', () => {
  async function confirmRemoval(overrides: Parameters<typeof renderPage>[0]) {
    renderPage({ ...listed, ...overrides });
    await servicesRead();
    offersOf('Remote files');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog', { name: REMOVE });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
    return dialog;
  }

  it('closes on success, the card gone and the connections of its connector kept', async () => {
    const record = connection({ connector_id: 'remote_files', state: 'revoked' });
    const uninstall = vi.fn().mockResolvedValue({
      ref: 'remote_files',
      uninstalled: true,
      manifest_written: true,
      notes: [],
      reload: null,
    });
    await confirmRemoval({
      listConnectors: vi
        .fn()
        .mockResolvedValueOnce(connectorsAnswer([server]))
        .mockResolvedValue(connectorsAnswer([])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([record])),
      uninstallMarketplacePlugin: uninstall,
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(uninstall).toHaveBeenCalledExactlyOnceWith({ ref: 'remote_files' });
    await waitFor(() => {
      expect(within(part('Services')).queryByText('Remote files')).not.toBeInTheDocument();
    });
    expect(
      within(part('Your connections')).getByRole('link', { name: 'remote_files' }),
    ).toBeInTheDocument();
  });

  it("stays on the server's refusal", async () => {
    const text = '2 connections of remote_files are still in use';
    const dialog = await confirmRemoval({
      uninstallMarketplacePlugin: vi.fn().mockRejectedValue(new ApiError(text, 409)),
    });
    expect(await within(dialog).findByText(text)).toBeInTheDocument();
  });
});

describe('"Add MCP server"', () => {
  it('is offered to a session that may install, and to no other', async () => {
    const { unmount } = renderScoped([INSTALL]);
    await servicesRead();
    expect(screen.getByRole('button', { name: ADD })).toBeInTheDocument();
    unmount();
    renderScoped([UNINSTALL, VENDOR_APP]);
    await servicesRead();
    expect(screen.queryByRole('button', { name: ADD })).not.toBeInTheDocument();
  });

  async function add(automatic: boolean) {
    const user = userEvent.setup();
    const install = vi.fn().mockResolvedValue({ ...installReceipt(), ref: 'remote_files' });
    renderPage({
      ...vendorApp,
      listConnectors: vi
        .fn()
        .mockResolvedValueOnce(connectorsAnswer([]))
        .mockResolvedValue(connectorsAnswer([server])),
      lookUpMarketplaceAddress: vi
        .fn()
        .mockResolvedValue(discovered({ automatic_client: automatic })),
      installMarketplacePlugin: install,
    });
    await user.click(await screen.findByRole('button', { name: ADD }));
    await user.type(screen.getByLabelText('Server address'), 'https://mcp.example.com/mcp{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Add' }));
    return { user, install };
  }

  it('closes on a server that registers apps by itself, its card listed', async () => {
    const { install } = await add(true);
    expect(await within(part('Services')).findByText('Remote files')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(install).toHaveBeenCalledOnce();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: ADD })).toHaveFocus();
    });
  });

  it("gives way to the new connector's client credentials where the server needs them", async () => {
    const { user } = await add(false);
    const credentials = await screen.findByRole('dialog', {
      name: 'Client credentials for Remote files',
    });
    expect(screen.getAllByRole('dialog')).toEqual([credentials]);
    await readsDelivered();
    expect(credentials).toContainElement(document.activeElement as HTMLElement);
    await user.click(within(credentials).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: ADD })).toHaveFocus();
    });
  });
});
