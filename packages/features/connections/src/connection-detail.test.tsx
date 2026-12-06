/**
 * The connection detail: the record with its state, and, for its owner, the
 * sub-services act (with its consent popup), Reconnect through the connect dialog
 * and Disconnect behind a confirmation.
 */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { VENDOR_GRANT_LIVE } from './connection-text';
import { ConnectionsPage } from './connections-page';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  fullProjection,
  makeClient,
  makeFakePopup,
  renderWithProviders,
} from './test-utils';
import { renderRoutedPage } from './test-utils-page';

function renderDetail(overrides: Parameters<typeof makeClient>[0]) {
  return renderWithProviders(<ConnectionsPage search={{ connection: 'conn-1' }} />, {
    client: makeClient({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      ...overrides,
    }),
    projection: fullProjection(),
  });
}

const keyWay = [
  {
    id: 'key',
    label: 'API key',
    kind: 'form' as const,
    fields: [{ key: 'key', label: 'Key', required: true, secret: true, target: 'header' as const }],
  },
];
const other = connection({ connection_id: 'conn-2', connector_id: 'other' });

/**
 * The routed detail of conn-1, conn-2's detail read before it; `visitOther` moves to conn-2's
 * detail, `visitList` to the list.
 */
async function onFirstAfterOther(overrides: Parameters<typeof makeClient>[0]) {
  const routed = renderRoutedPage(
    {
      listConnectors: vi
        .fn()
        .mockResolvedValue(
          connectorsAnswer([
            connector({ ways: keyWay }),
            connector({ id: 'other', display_name: 'Other', ways: keyWay }),
          ]),
        ),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), other])),
      getConnection: vi.fn((id: string) => Promise.resolve(id === 'conn-2' ? other : connection())),
      ...overrides,
    },
    { connection: 'conn-2' },
  );
  await screen.findByRole('heading', { name: 'Other', hidden: true });
  routed.visit({});
  routed.visit({ connection: 'conn-1' });
  await screen.findByRole('heading', { name: 'Acme Files', hidden: true });
  const visitOther = async (): Promise<void> => {
    routed.visit({ connection: 'conn-2' });
    await screen.findByRole('heading', { name: 'Other', hidden: true });
  };
  const visitList = (): void => {
    routed.visit({});
  };
  return { search: routed.search, visitOther, visitList };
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

  it('leaves the dialog opened after a cancelled reconnect open when that reconnect goes through', async () => {
    const reconnected = deferred<unknown>();
    const record = connection({ way: 'key', kind: 'form' });
    renderDetail({
      listConnectors: vi.fn().mockResolvedValue(
        connectorsAnswer([
          connector({
            ways: [
              {
                id: 'key',
                label: 'API key',
                kind: 'form',
                fields: [
                  { key: 'key', label: 'Key', required: true, secret: true, target: 'header' },
                ],
              },
            ],
          }),
        ]),
      ),
      getConnection: vi.fn().mockResolvedValue(record),
      reconnect: vi.fn().mockReturnValue(reconnected.promise),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Reconnect' }));
    const dialog = screen.getByRole('dialog', { name: 'Reconnect Acme Files' });
    fireEvent.change(within(dialog).getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reconnect' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    const opened = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
    await act(async () => {
      reconnected.resolve({ ...record, ask_held: null, ask_closed: null });
      await reconnected.promise;
    });
    expect(await screen.findByText('Connected successfully.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Disconnect Acme Files?' })).toBe(opened);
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
    renderRoutedPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        getConnection,
        disconnect,
      },
      { connection: 'conn-1' },
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText(VENDOR_GRANT_LIVE)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeInTheDocument();
    expect(screen.queryByText('connection not found')).not.toBeInTheDocument();
    expect(getConnection).toHaveBeenCalledTimes(1);
  });

  describe('a Disconnect that ends after its Cancel', () => {
    /** The routed detail of conn-1, its Disconnect confirmed then cancelled; `disconnect` answers it. */
    async function cancelConfirmedDisconnect(disconnect: Mock) {
      const getConnection = vi
        .fn()
        .mockResolvedValueOnce(connection())
        .mockRejectedValue(new ApiError('connection not found', 404));
      renderRoutedPage(
        {
          listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
          listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
          getConnection,
          disconnect,
        },
        { connection: 'conn-1' },
      );
      await screen.findByRole('heading', { name: 'Acme Files' });
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
      const dialog = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    }

    it('and goes through after a Disconnect opened again returns to the list, which says the grant is still live', async () => {
      const first = deferred<unknown>();
      await cancelConfirmedDisconnect(
        vi
          .fn()
          .mockReturnValueOnce(first.promise)
          .mockReturnValue(new Promise(() => undefined)),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
      expect(screen.getByRole('dialog', { name: 'Disconnect Acme Files?' })).toBeInTheDocument();
      await act(async () => {
        first.resolve({
          connection_id: 'conn-1',
          upstream_revoke_outcome: 'failed',
          upstream_revoke_status: 500,
        });
        await first.promise;
      });
      expect(await screen.findByRole('region', { name: 'Your connections' })).toBeInTheDocument();
      expect(screen.getByText(VENDOR_GRANT_LIVE)).toBeInTheDocument();
      expect(screen.queryByText('connection not found')).not.toBeInTheDocument();
    });

    it('and is refused shows the refusal on the detail', async () => {
      const refused = deferred<unknown>();
      await cancelConfirmedDisconnect(vi.fn().mockReturnValue(refused.promise));
      await act(async () => {
        refused.reject(new Error('disconnect refused'));
        await refused.promise.catch(() => undefined);
      });
      const failure = await screen.findByText(/disconnect refused/);
      expect(screen.getByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
      expect(failure.closest('[role="dialog"]')).toBeNull();
    });

    it("and goes through while another record's detail is open leaves the person on that detail", async () => {
      const done = deferred<unknown>();
      const other = connection({ connection_id: 'conn-2', connector_id: 'other' });
      const { visit, search } = renderRoutedPage(
        {
          listConnectors: vi
            .fn()
            .mockResolvedValue(
              connectorsAnswer([connector(), connector({ id: 'other', display_name: 'Other' })]),
            ),
          listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), other])),
          getConnection: vi.fn((id: string) =>
            Promise.resolve(id === 'conn-2' ? other : connection()),
          ),
          disconnect: vi.fn().mockReturnValue(done.promise),
        },
        { connection: 'conn-1' },
      );
      await screen.findByRole('heading', { name: 'Acme Files' });
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
      const dialog = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      visit({});
      visit({ connection: 'conn-2' });
      await screen.findByRole('heading', { name: 'Other' });
      await act(async () => {
        done.resolve({
          connection_id: 'conn-1',
          upstream_revoke_outcome: 'success',
          upstream_revoke_status: 200,
        });
        await done.promise;
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(search()).toEqual({ connection: 'conn-2' });
      expect(screen.getByRole('heading', { name: 'Other' })).toBeInTheDocument();
    });
  });

  describe("a move from one record's detail straight to another's", () => {
    it("leaves the person on the other detail where the first one's pending Disconnect goes through", async () => {
      const done = deferred<unknown>();
      const { search, visitOther } = await onFirstAfterOther({
        disconnect: vi.fn().mockReturnValue(done.promise),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
      const dialog = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
      await visitOther();
      await act(async () => {
        done.resolve({
          connection_id: 'conn-1',
          upstream_revoke_outcome: 'success',
          upstream_revoke_status: 200,
        });
        await done.promise;
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(search()).toEqual({ connection: 'conn-2' });
      expect(screen.getByRole('heading', { name: 'Other' })).toBeInTheDocument();
    });

    it("does not hold the first one's open confirm open on the other", async () => {
      const disconnect = vi.fn();
      const { visitOther } = await onFirstAfterOther({ disconnect });
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
      expect(screen.getByRole('dialog', { name: 'Disconnect Acme Files?' })).toBeInTheDocument();
      await visitOther();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(disconnect).not.toHaveBeenCalled();
    });

    it("does not carry the key typed into the first one's Reconnect to the other", async () => {
      const reconnect = vi.fn().mockReturnValue(new Promise(() => undefined));
      const { visitOther } = await onFirstAfterOther({ reconnect });
      fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
      const first = await screen.findByRole('dialog', { name: 'Reconnect Acme Files' });
      fireEvent.change(within(first).getByLabelText('Key *'), { target: { value: 'secret-of-A' } });
      await visitOther();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
      const second = await screen.findByRole('dialog', { name: 'Reconnect Other' });
      expect(within(second).getByLabelText('Key *')).toHaveValue('');
      expect(reconnect).not.toHaveBeenCalled();
    });
  });

  describe('a sub-services save that answers with a sign-in link after its detail was left', () => {
    /** Saves conn-1's sub-services, `leave` moves away, then the save answers with a consent URL. */
    async function saveThenLeave(
      leave: (moves: {
        visitOther: () => Promise<void>;
        visitList: () => void;
      }) => Promise<void> | void,
    ) {
      const opened = vi.spyOn(window, 'open').mockReturnValue(makeFakePopup() as unknown as Window);
      const done = deferred<unknown>();
      const { search, visitOther, visitList } = await onFirstAfterOther({
        setSubServices: vi.fn().mockReturnValue(done.promise),
      });
      fireEvent.click(screen.getByRole('checkbox', { name: 'Write' }));
      fireEvent.click(screen.getByRole('button', { name: 'Save sub-services' }));
      await leave({ visitOther, visitList });
      await act(async () => {
        done.resolve({
          connection_id: 'conn-1',
          enabled_sub_services: ['read', 'write'],
          consent_required: true,
          flow_id: 'f1',
          authorize_url: 'https://login.acme.example/consent',
        });
        await done.promise;
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      return { opened, search };
    }

    it("opens no sign-in over another record's detail", async () => {
      const { opened, search } = await saveThenLeave(({ visitOther }) => visitOther());
      expect(search()).toEqual({ connection: 'conn-2' });
      expect(opened).not.toHaveBeenCalled();
    });

    it('opens no sign-in over the list', async () => {
      const { opened, search } = await saveThenLeave(({ visitList }) => {
        visitList();
      });
      expect(search()).toEqual({});
      expect(opened).not.toHaveBeenCalled();
    });
  });

  it('moves no one where its Disconnect goes through after the page was left', async () => {
    const done = deferred<unknown>();
    const { nav, unmount } = renderDetail({
      getConnection: vi.fn().mockResolvedValue(connection()),
      disconnect: vi.fn().mockReturnValue(done.promise),
    });
    await screen.findByRole('heading', { name: 'Acme Files' });
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    const dialog = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    unmount();
    await act(async () => {
      done.resolve({
        connection_id: 'conn-1',
        upstream_revoke_outcome: 'success',
        upstream_revoke_status: 200,
      });
      await done.promise;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(nav.navigate).not.toHaveBeenCalled();
  });

  it('shows a Disconnect refused while its dialog is open in the dialog alone', async () => {
    renderDetail({
      getConnection: vi.fn().mockResolvedValue(connection()),
      disconnect: vi.fn().mockRejectedValue(new Error('disconnect refused')),
    });
    await screen.findByRole('heading', { name: 'Acme Files' });
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    const dialog = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    expect(await within(dialog).findByText(/disconnect refused/)).toBeInTheDocument();
    expect(screen.getAllByText(/disconnect refused/)).toHaveLength(1);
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
