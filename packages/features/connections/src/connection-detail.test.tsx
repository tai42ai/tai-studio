/**
 * The connection detail: the record with its state, and, for its owner, the
 * sub-services act (with its consent popup), Reconnect through the connect dialog
 * and Disconnect behind a confirmation.
 */
import { ApiError } from '@tai42/api-client';
import type { RouteSearch } from '@tai42/studio-sdk';
import { NavigationProvider } from '@tai42/studio-sdk';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VENDOR_GRANT_LIVE } from './connection-text';
import { ConnectionsPage } from './connections-page';
import {
  connection,
  connector,
  connectorsAnswer,
  fullProjection,
  makeClient,
  makeFakePopup,
  renderWithProviders,
} from './test-utils';

/** The page under a navigation whose `navigate` to the screen moves its search, as the shell's router does. */
function RoutedPage({ initial }: { readonly initial: RouteSearch<'connections'> }): ReactNode {
  const [search, setSearch] = useState(initial);
  return (
    <NavigationProvider
      value={{
        resolvePath: () => '/x',
        navigatePlugin: vi.fn(),
        resolvePluginPath: () => '/x',
        navigate: (token, next) => {
          if (token === 'connections') setSearch((next ?? {}) as RouteSearch<'connections'>);
        },
      }}
    >
      <ConnectionsPage search={search} />
    </NavigationProvider>
  );
}

function renderDetail(overrides: Parameters<typeof makeClient>[0]) {
  return renderWithProviders(<ConnectionsPage search={{ connection: 'conn-1' }} />, {
    client: makeClient({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      ...overrides,
    }),
    projection: fullProjection(),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the connection detail', () => {
  it('shows the service, the state and its text, and the account', async () => {
    renderDetail({
      getConnection: vi
        .fn()
        .mockResolvedValue(connection({ state: 'error', state_text: 'the refresh was refused' })),
    });
    expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    expect(screen.getByText('Error')).toBeInTheDocument();
    expect(screen.getByText('the refresh was refused')).toBeInTheDocument();
    expect(screen.getByText('alice@acme.example')).toBeInTheDocument();
  });

  it('saves the sub-services and opens the sign-in where the change needs consent', async () => {
    const popup = makeFakePopup();
    const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const setSubServices = vi.fn().mockResolvedValue({
      connection_id: 'conn-1',
      enabled_sub_services: ['read', 'write'],
      consent_required: true,
      flow_id: 'f1',
      authorize_url: 'https://login.acme.example/consent',
    });
    renderDetail({ getConnection: vi.fn().mockResolvedValue(connection()), setSubServices });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Write' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save sub-services' }));
    await waitFor(() => {
      expect(setSubServices).toHaveBeenCalledWith('conn-1', ['read', 'write']);
    });
    await waitFor(() => {
      expect(opened).toHaveBeenCalled();
    });
  });

  it('says out loud a change that needs consent and returned no sign-in link', async () => {
    const setSubServices = vi.fn().mockResolvedValue({
      connection_id: 'conn-1',
      enabled_sub_services: ['read'],
      consent_required: true,
      flow_id: null,
      authorize_url: null,
    });
    renderDetail({ getConnection: vi.fn().mockResolvedValue(connection()), setSubServices });
    fireEvent.click(await screen.findByRole('button', { name: 'Save sub-services' }));
    expect(await screen.findByText('Consent required')).toBeInTheDocument();
  });

  it('opens the reconnect dialog over the record', async () => {
    renderDetail({ getConnection: vi.fn().mockResolvedValue(connection()) });
    await screen.findByRole('heading', { name: 'Acme Files' });
    fireEvent.click(await screen.findByRole('button', { name: 'Reconnect' }));
    expect(screen.getByRole('dialog', { name: 'Reconnect Acme Files' })).toBeInTheDocument();
  });

  it('disconnects after the confirmation and leaves for the list', async () => {
    const disconnect = vi.fn().mockResolvedValue({
      connection_id: 'conn-1',
      upstream_revoke_outcome: 'success',
      upstream_revoke_status: 200,
    });
    const { nav } = renderDetail({
      getConnection: vi.fn().mockResolvedValue(connection()),
      disconnect,
    });
    await screen.findByRole('heading', { name: 'Acme Files' });
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    const dialog = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => {
      expect(nav.navigate).toHaveBeenCalledWith('connections', {});
    });
  });

  it('returns to the list, which says the grant is still live where the vendor did not revoke it', async () => {
    const disconnect = vi.fn().mockResolvedValue({
      connection_id: 'conn-1',
      upstream_revoke_outcome: 'failed',
      upstream_revoke_status: 500,
    });
    const getConnection = vi
      .fn()
      .mockResolvedValueOnce(connection())
      .mockRejectedValue(new ApiError('connection not found', 404));
    renderWithProviders(<RoutedPage initial={{ connection: 'conn-1' }} />, {
      client: makeClient({
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        getConnection,
        disconnect,
      }),
      projection: fullProjection(),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText(VENDOR_GRANT_LIVE)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeInTheDocument();
    expect(screen.queryByText('connection not found')).not.toBeInTheDocument();
    expect(getConnection).toHaveBeenCalledTimes(1);
  });

  it("offers no act on another's shared connection", async () => {
    renderDetail({
      getConnection: vi
        .fn()
        .mockResolvedValue(connection({ owner: 'u-other', visibility: 'shared' })),
    });
    expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reconnect' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save sub-services' })).not.toBeInTheDocument();
  });
});
