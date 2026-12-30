/**
 * A connector's client credentials from the Connectors page: which row's menu offers
 * them, their dialog, and how a save ends — the dialog alone shows its refusal while it is open;
 * once it left with its view, the view the person is on carries it as its line.
 */
import { ApiError, type VendorApp } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ConnectionsPage } from './connections-page';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  makeClient,
  READ_ONLY_ROUTES,
  readsDelivered,
  renderWithProviders,
  scopedProjection,
} from './test-utils';
import { renderRoutedPage } from './test-utils-page';

const REFUSAL = 'the server refused it';
const REFUSED_LINE = `Could not save the client credentials of Remote files: ${REFUSAL}`;

const files = connector({ id: 'remote_files', display_name: 'Remote files' });
const formOnly = connector({
  id: 'acme_keys',
  display_name: 'Acme Keys',
  ways: [{ id: 'key', label: 'API key', kind: 'form', fields: [] }],
});

const custom = connector({
  id: 'team_notes',
  display_name: 'Team notes',
  source: {
    kind: 'custom',
    type: 'mcp-url',
    owner: 'u-test',
    owner_display_name: 'Alice',
    visibility: 'private',
    shared_with: null,
    enabled: true,
    mine: true,
    sandbox_profile: null,
    runs_as: null,
    session_ttl_seconds: null,
  },
});

const reads = {
  listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([files, formOnly, custom])),
  listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
  getConnection: vi.fn().mockResolvedValue(connection()),
  getVendorAppDiscovery: vi.fn().mockResolvedValue({
    authorization_servers: ['https://login.example.com'],
    automatic_client: 'none',
    client_set: false,
    redirect_uris: [],
  }),
};

const menuOf = (name: string): HTMLElement =>
  screen.getByRole('button', { name: `Actions for ${name}` });

/** The labels of the acts the menu of the connector `name` holds, the menu closed after. */
function actsOf(name: string): (string | null)[] {
  fireEvent.click(menuOf(name));
  const acts = screen.getAllByRole('menuitem').map((item) => item.textContent);
  fireEvent.click(menuOf(name));
  return acts;
}

async function servicesRead(): Promise<void> {
  await screen.findByText('Remote files');
  await readsDelivered();
}

async function openCredentials(): Promise<HTMLElement> {
  fireEvent.click(menuOf('Remote files'));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Client credentials…' }));
  return screen.findByRole('dialog', { name: 'Client credentials for Remote files' });
}

describe("a row's menu", () => {
  it('offers the client credentials of a plugin with an OAuth way, and of nothing else', async () => {
    renderRoutedPage(reads);
    await servicesRead();
    expect(actsOf('Remote files')).toEqual(['Details', 'Client credentials…']);
    expect(actsOf('Acme Keys')).toEqual(['Details']);
    expect(actsOf('Team notes')).toEqual(['Details', 'Edit', 'Share…', 'Delete']);
  });

  it.each([
    { what: 'may set a vendor app', methods: ['GET', 'PUT'], offered: true },
    { what: 'may only read one', methods: ['GET'], offered: false },
  ])('follows the session: one that $what', async ({ methods, offered }) => {
    renderWithProviders(<ConnectionsPage search={{}} />, {
      client: makeClient(reads),
      projection: scopedProjection({
        routes: [
          ...READ_ONLY_ROUTES,
          { path: '/api/connectors/{connector_id}/vendor-app', methods },
        ],
      }),
    });
    await servicesRead();
    expect(actsOf('Remote files').includes('Client credentials…')).toBe(offered);
  });

  it("opens the dialog on that row's connector, and takes the focus back at its Cancel", async () => {
    renderRoutedPage(reads);
    await servicesRead();
    const dialog = await openCredentials();
    expect(reads.getVendorAppDiscovery).toHaveBeenCalledWith('remote_files', expect.anything());
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(menuOf('Remote files')).toHaveFocus();
    });
  });
});

describe('a save', () => {
  /** The page on its list with a save in flight, its answer the test's to give. */
  async function startSave() {
    let answer = deferred<VendorApp>();
    const setVendorApp = vi.fn(() => answer.promise);
    const page = renderRoutedPage({ ...reads, setVendorApp });
    await servicesRead();
    const start = async (saves: number): Promise<void> => {
      answer = deferred<VendorApp>();
      const dialog = within(await openCredentials());
      const id = dialog.getByLabelText('Client ID');
      await waitFor(() => {
        expect(id).toBeEnabled();
      });
      fireEvent.change(id, { target: { value: 'the-id' } });
      fireEvent.click(dialog.getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(setVendorApp).toHaveBeenCalledTimes(saves);
      });
    };
    const settle = async (end: () => void): Promise<void> => {
      await act(async () => {
        end();
        await answer.promise.catch(() => undefined);
      });
      await readsDelivered();
    };
    await start(1);
    return {
      ...page,
      startAgain: () => start(2),
      refuse: () =>
        settle(() => {
          answer.reject(new ApiError(REFUSAL, 409));
        }),
      grant: () =>
        settle(() => {
          answer.resolve({
            client_id: 'the-id',
            issuer: 'https://login.example.com',
            secret_set: false,
            token_endpoint_auth_method: 'none',
          });
        }),
    };
  }

  it('refused is said on the view the person moved to, and leaves with it', async () => {
    const { visit, refuse } = await startSave();
    visit({ connector: 'acme_mail' });
    await refuse();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(REFUSED_LINE)).toBeInTheDocument();
    visit({});
    await readsDelivered();
    expect(screen.queryByText(REFUSED_LINE)).not.toBeInTheDocument();
  });

  it('refused is said by its dialog alone while that is open', async () => {
    const { refuse } = await startSave();
    await refuse();
    expect(within(screen.getByRole('dialog')).getByText(REFUSAL)).toBeInTheDocument();
    expect(screen.getAllByText(new RegExp(REFUSAL))).toHaveLength(1);
  });

  it('gone through is said on the view the person moved to', async () => {
    const { visit, grant } = await startSave();
    visit({ connector: 'acme_mail' });
    await grant();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Saved.')).toBeInTheDocument();
  });

  it('gone through is said in place of the line a former one left', async () => {
    const { visit, refuse, startAgain, grant } = await startSave();
    visit({ connector: 'acme_mail' });
    visit({});
    await refuse();
    expect(screen.getByText(REFUSED_LINE)).toBeInTheDocument();
    await startAgain();
    await grant();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText(REFUSED_LINE)).not.toBeInTheDocument();
    expect(screen.getByText('Saved.')).toBeInTheDocument();
  });
});
