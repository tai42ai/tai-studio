/**
 * The connection detail: the record with its state, and, for its owner, the
 * sub-services act (with its consent popup), Reconnect through the connect dialog
 * and Disconnect behind a confirmation.
 */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog, pressHeld } from '@tai42/test-support';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { VENDOR_GRANT_LIVE } from './connection-text';
import { ConnectionsPage } from './connections-page';
import { OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS } from './oauth';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  type FakePopup,
  firstAnswerHeld,
  follows,
  fullProjection,
  makeClient,
  makeFakePopup,
  postMessageFrom,
  READ_ONLY_ROUTES,
  renderWithProviders,
  scopedProjection,
  signedIn,
  trustedCallback,
} from './test-utils';
import { part, renderRoutedPage } from './test-utils-page';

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
  const visitFirst = async (): Promise<void> => {
    routed.visit({ connection: 'conn-1' });
    await screen.findByRole('heading', { name: 'Acme Files', hidden: true });
  };
  return { search: routed.search, visitOther, visitList, visitFirst };
}

/** Whether `notice` stands in the detail's lines seat: above the sub-services card, in no dialog. */
function inLinesSeat(notice: HTMLElement): boolean {
  const card = screen.getByRole('group', { name: 'Sub-services', hidden: true });
  return follows(notice, card) && notice.closest('[role="dialog"]') === null;
}

const consentLink = {
  connection_id: 'conn-1',
  enabled_sub_services: ['read', 'write'],
  consent_required: true,
  flow_id: 'f1',
  authorize_url: 'https://login.acme.example/consent',
};

const noConsentLink = {
  connection_id: 'conn-1',
  enabled_sub_services: ['read'],
  consent_required: true,
  flow_id: null,
  authorize_url: null,
};

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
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

  it("shows when the connection was made in the viewer's locale", async () => {
    const created = '2026-07-04T00:00:00Z';
    renderDetail({
      getConnection: vi.fn().mockResolvedValue(connection({ created_at: created })),
    });

    expect((await screen.findByText('Created')).nextElementSibling).toHaveTextContent(
      new Date(created).toLocaleString(),
    );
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
      expect(setSubServices).toHaveBeenCalledWith('conn-1', {
        enabled_sub_services: ['read', 'write'],
      });
    });
    await waitFor(() => {
      expect(opened).toHaveBeenCalled();
    });
  });

  it('keeps the focus on Save sub-services from the save through its sign-in, and saves once', async () => {
    vi.spyOn(window, 'open').mockReturnValue(makeFakePopup() as unknown as Window);
    const answer = deferred<unknown>();
    const setSubServices = vi.fn().mockReturnValue(answer.promise);
    renderDetail({ getConnection: vi.fn().mockResolvedValue(connection()), setSubServices });
    const save = await screen.findByRole('button', { name: 'Save sub-services' });
    save.focus();
    fireEvent.click(save);
    await waitFor(() => {
      expect(save).toHaveTextContent('Saving…');
    });
    await pressHeld(save);
    answer.resolve({
      connection_id: 'conn-1',
      enabled_sub_services: ['read'],
      consent_required: true,
      flow_id: 'f1',
      authorize_url: 'https://login.acme.example/consent',
    });
    await waitFor(() => {
      expect(save).toHaveTextContent('Save sub-services');
    });
    await pressHeld(save);
    expect(setSubServices).toHaveBeenCalledTimes(1);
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
    const warning = await screen.findByRole('alert');
    expect(within(warning).getByText('Consent required')).toBeInTheDocument();
    expect(inLinesSeat(warning)).toBe(true);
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
      reconnectConnection: vi.fn().mockReturnValue(reconnected.promise),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Reconnect' }));
    const dialog = screen.getByRole('dialog', { name: 'Reconnect Acme Files' });
    fireEvent.change(within(dialog).getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reconnect' }));
    await cancelDialog(dialog);
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    const opened = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
    await act(async () => {
      reconnected.resolve({ ...record, ask_held: null, ask_closed: null });
      await reconnected.promise;
    });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Disconnect Acme Files?' })).toBe(opened);
  });

  it('disconnects after the confirmation and leaves for the list', async () => {
    const deleteConnection = vi.fn().mockResolvedValue({
      connection_id: 'conn-1',
      upstream_revoke_outcome: 'success',
      upstream_revoke_status: 200,
    });
    const { nav } = renderDetail({
      getConnection: vi.fn().mockResolvedValue(connection()),
      deleteConnection,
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
    const deleteConnection = vi.fn().mockResolvedValue({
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
        deleteConnection,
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

  it('returns to a list without the purged record where the list was on its first read', async () => {
    let items = [connection(), other];
    const { read: listConnections, release } = firstAnswerHeld(() => connectionsAnswer(items));
    const getConnection = vi.fn().mockResolvedValue(connection());
    renderRoutedPage(
      {
        listConnectors: vi
          .fn()
          .mockResolvedValue(
            connectorsAnswer([connector(), connector({ id: 'other', display_name: 'Other' })]),
          ),
        listConnections,
        getConnection,
        deleteConnection: vi.fn(() => {
          items = [other];
          return Promise.resolve({
            connection_id: 'conn-1',
            upstream_revoke_outcome: 'success' as const,
            upstream_revoke_status: 200,
          });
        }),
      },
      { connection: 'conn-1' },
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(listConnections).toHaveBeenCalledTimes(1);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeInTheDocument();
    await release();
    const yours = within(part('Your connections'));
    expect(yours.getByRole('link', { name: 'Other' })).toBeInTheDocument();
    expect(yours.queryByRole('link', { name: 'Acme Files' })).not.toBeInTheDocument();
    expect(listConnections).toHaveBeenCalledTimes(2);
    expect(getConnection).toHaveBeenCalledTimes(1);
  });

  describe('a Disconnect that ends after its Cancel', () => {
    /** The routed detail of conn-1, its Disconnect confirmed then cancelled; `deleteConnection` answers it. */
    async function cancelConfirmedDisconnect(deleteConnection: Mock) {
      const getConnection = vi
        .fn()
        .mockResolvedValueOnce(connection())
        .mockRejectedValue(new ApiError('connection not found', 404));
      renderRoutedPage(
        {
          listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
          listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
          getConnection,
          deleteConnection,
        },
        { connection: 'conn-1' },
      );
      await screen.findByRole('heading', { name: 'Acme Files' });
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
      const dialog = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
      await cancelDialog(dialog);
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
      const { search, visitOther, visitList } = await onFirstAfterOther({
        deleteConnection: vi.fn().mockReturnValue(done.promise),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
      const dialog = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
      await cancelDialog(dialog);
      visitList();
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
  });

  describe("a move from one record's detail straight to another's", () => {
    it("leaves the person on the other detail where the first one's pending Disconnect goes through", async () => {
      const done = deferred<unknown>();
      const { search, visitOther } = await onFirstAfterOther({
        deleteConnection: vi.fn().mockReturnValue(done.promise),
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
      const deleteConnection = vi.fn();
      const { visitOther } = await onFirstAfterOther({ deleteConnection });
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
      expect(screen.getByRole('dialog', { name: 'Disconnect Acme Files?' })).toBeInTheDocument();
      await visitOther();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(deleteConnection).not.toHaveBeenCalled();
    });

    it("does not carry the key typed into the first one's Reconnect to the other", async () => {
      const reconnectConnection = vi.fn().mockReturnValue(new Promise(() => undefined));
      const { visitOther } = await onFirstAfterOther({ reconnectConnection });
      fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
      const first = await screen.findByRole('dialog', { name: 'Reconnect Acme Files' });
      fireEvent.change(within(first).getByLabelText('Key *'), { target: { value: 'secret-of-A' } });
      await visitOther();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
      const second = await screen.findByRole('dialog', { name: 'Reconnect Other' });
      expect(within(second).getByLabelText('Key *')).toHaveValue('');
      expect(reconnectConnection).not.toHaveBeenCalled();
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
      deleteConnection: vi.fn().mockReturnValue(done.promise),
    });
    await screen.findByRole('heading', { name: 'Acme Files' });
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    const dialog = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    await cancelDialog(dialog);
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
      deleteConnection: vi.fn().mockRejectedValue(new Error('disconnect refused')),
    });
    await screen.findByRole('heading', { name: 'Acme Files' });
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    const dialog = screen.getByRole('dialog', { name: 'Disconnect Acme Files?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    expect(await within(dialog).findByText(/disconnect refused/)).toBeInTheDocument();
    expect(screen.getAllByText(/disconnect refused/)).toHaveLength(1);
  });

  describe("the sub-services card's endings", () => {
    it('shows a save refused while the detail is open in the lines seat alone', async () => {
      renderDetail({
        getConnection: vi.fn().mockResolvedValue(connection()),
        setSubServices: vi.fn().mockRejectedValue(new Error('save refused')),
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Save sub-services' }));
      const failure = await screen.findByText(/save refused/);
      expect(screen.getAllByText(/save refused/)).toHaveLength(1);
      expect(inLinesSeat(failure)).toBe(true);
    });

    it('holds its Save while the save runs', async () => {
      renderDetail({
        getConnection: vi.fn().mockResolvedValue(connection()),
        setSubServices: vi.fn().mockReturnValue(new Promise(() => undefined)),
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Save sub-services' }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Saving…' })).toHaveAttribute(
          'aria-disabled',
          'true',
        );
      });
    });

    it("shows a save refused after the detail was left under the list's header, gone on return to the detail", async () => {
      const done = deferred<unknown>();
      const { visitList, visitFirst } = await onFirstAfterOther({
        setSubServices: vi.fn().mockReturnValue(done.promise),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save sub-services' }));
      visitList();
      await act(async () => {
        done.reject(new Error('save refused'));
        await done.promise.catch(() => undefined);
      });
      expect(
        await screen.findByText('Could not save the sub-services of Acme Files: save refused'),
      ).toBeInTheDocument();
      await visitFirst();
      expect(screen.queryByText(/save refused/)).not.toBeInTheDocument();
    });

    it("shows a consent needed with no sign-in link, answered after the detail was left, under the list's header, gone on return to the detail", async () => {
      const done = deferred<unknown>();
      const { visitList, visitFirst } = await onFirstAfterOther({
        setSubServices: vi.fn().mockReturnValue(done.promise),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save sub-services' }));
      visitList();
      await act(async () => {
        done.resolve(noConsentLink);
        await done.promise;
      });
      const warning = await screen.findByRole('alert');
      expect(within(warning).getByText('Consent required')).toBeInTheDocument();
      await visitFirst();
      expect(screen.queryByText('Consent required')).not.toBeInTheDocument();
    });

    it('completes a consent sign-in whose detail was left when its popup answers, its line on the list, gone on return to the record', async () => {
      const popup = makeFakePopup();
      const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
      const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-1'));
      const { visitList, visitFirst } = await onFirstAfterOther({
        setSubServices: vi.fn().mockResolvedValue(consentLink),
        completeOAuth,
      });
      fireEvent.click(screen.getByRole('checkbox', { name: 'Write' }));
      fireEvent.click(screen.getByRole('button', { name: 'Save sub-services' }));
      await waitFor(() => {
        expect(opened).toHaveBeenCalledTimes(1);
      });
      visitList();
      postMessageFrom(popup, trustedCallback);
      await waitFor(() => {
        expect(popup.close).toHaveBeenCalledTimes(1);
      });
      expect(completeOAuth).toHaveBeenCalledTimes(1);
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      await visitFirst();
      expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
    });

    it('leaves the notice of a consent sign-in that fails after its detail was left on the list, gone on return to the record', async () => {
      const popup = makeFakePopup();
      const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
      const completed = deferred<unknown>();
      const { visitList, visitFirst } = await onFirstAfterOther({
        setSubServices: vi.fn().mockResolvedValue(consentLink),
        completeOAuth: vi.fn().mockReturnValue(completed.promise),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save sub-services' }));
      await waitFor(() => {
        expect(opened).toHaveBeenCalledTimes(1);
      });
      postMessageFrom(popup, trustedCallback);
      visitList();
      await act(async () => {
        completed.resolve({ kind: 'failed', reason: 'denied' });
        await completed.promise;
      });
      expect(await screen.findByText('denied')).toBeInTheDocument();
      await visitFirst();
      expect(screen.queryByText('denied')).not.toBeInTheDocument();
    });

    it("ends its sign-in as cancelled when a Reconnect's sign-in starts, the popup's callback completing once", async () => {
      const popup = makeFakePopup();
      const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
      const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-1'));
      renderDetail({
        getConnection: vi.fn().mockResolvedValue(connection()),
        setSubServices: vi.fn().mockResolvedValue(consentLink),
        reconnectConnection: vi
          .fn()
          .mockResolvedValue({ authorize_url: 'https://login.acme.example/a', flow_id: 'f2' }),
        completeOAuth,
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Save sub-services' }));
      await waitFor(() => {
        expect(opened).toHaveBeenCalledTimes(1);
      });
      fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
      const dialog = screen.getByRole('dialog', { name: 'Reconnect Acme Files' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Continue to Acme Files' }));
      await waitFor(() => {
        expect(opened).toHaveBeenCalledTimes(2);
      });
      const cancelled = await screen.findByText('Sign-in cancelled.');
      expect(inLinesSeat(cancelled)).toBe(true);
      expect(
        screen.getByRole('button', { name: 'Save sub-services', hidden: true }),
      ).not.toBeDisabled();
      postMessageFrom(popup, trustedCallback);
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      expect(completeOAuth).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe("a Reconnect's sign-in", () => {
    /** Open the detail's Reconnect and start its sign-in; its popup and its dialog. */
    async function startReconnectSignIn(
      completeOAuth: Mock,
    ): Promise<{ popup: FakePopup; dialog: HTMLElement }> {
      const popup = makeFakePopup();
      const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
      renderDetail({
        getConnection: vi.fn().mockResolvedValue(connection()),
        reconnectConnection: vi
          .fn()
          .mockResolvedValue({ authorize_url: 'https://login.acme.example/a', flow_id: 'f2' }),
        completeOAuth,
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Reconnect' }));
      const dialog = screen.getByRole('dialog', { name: 'Reconnect Acme Files' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Continue to Acme Files' }));
      await waitFor(() => {
        expect(opened).toHaveBeenCalledTimes(1);
      });
      return { popup, dialog };
    }

    it('cancelled with its popup open completes when its popup answers, its line on the detail', async () => {
      const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-1'));
      const { popup, dialog } = await startReconnectSignIn(completeOAuth);
      await cancelDialog(dialog);
      postMessageFrom(popup, trustedCallback);
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      expect(completeOAuth).toHaveBeenCalledTimes(1);
      expect(popup.close).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('that fails after its Cancel leaves its notice in the lines seat', async () => {
      const { popup, dialog } = await startReconnectSignIn(
        vi.fn().mockResolvedValue({ kind: 'failed', reason: 'denied' }),
      );
      await cancelDialog(dialog);
      postMessageFrom(popup, trustedCallback);
      const notice = await screen.findByText('denied');
      expect(inLinesSeat(notice)).toBe(true);
    });

    it('that fails while its dialog is open shows the notice in the dialog alone, and leaves nothing on Cancel', async () => {
      const { popup, dialog } = await startReconnectSignIn(
        vi.fn().mockResolvedValue({ kind: 'failed', reason: 'denied' }),
      );
      postMessageFrom(popup, trustedCallback);
      expect(await within(dialog).findByText('denied')).toBeInTheDocument();
      expect(screen.getAllByText('denied')).toHaveLength(1);
      await cancelDialog(dialog);
      expect(screen.queryByText('denied')).not.toBeInTheDocument();
    });
  });

  describe('an act that changed the record it shows', () => {
    /** A server whose conn-1 is expired until a sign-in completes. */
    function expiredUntilSignedIn() {
      let record = connection({ state: 'expired' });
      return {
        getConnection: vi.fn(() => Promise.resolve(record)),
        completeOAuth: vi.fn(() => {
          record = connection();
          return Promise.resolve(signedIn('conn-1'));
        }),
      };
    }

    /** The URL a redirected sign-in returns on, its result forwarded to conn-1's detail. */
    function returnToDetail(): void {
      window.history.replaceState(
        null,
        '',
        `/connections?connection=conn-1&${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
      );
    }

    async function expectConnectedRecord(): Promise<void> {
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.queryByText('Expired')).not.toBeInTheDocument();
      });
      expect(screen.getByText('Connected', { selector: '.tai-badge' })).toBeInTheDocument();
    }

    it("shows the record a Reconnect's sign-in left, completed in its popup", async () => {
      const popup = makeFakePopup();
      const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
      renderDetail({
        ...expiredUntilSignedIn(),
        reconnectConnection: vi
          .fn()
          .mockResolvedValue({ authorize_url: 'https://login.acme.example/a', flow_id: 'f2' }),
      });
      expect(await screen.findByText('Expired')).toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: 'Reconnect' }));
      const dialog = screen.getByRole('dialog', { name: 'Reconnect Acme Files' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Continue to Acme Files' }));
      await waitFor(() => {
        expect(opened).toHaveBeenCalledTimes(1);
      });
      postMessageFrom(popup, trustedCallback);
      await expectConnectedRecord();
    });

    it('shows the record a sign-in left, completed on its return from a redirect', async () => {
      const server = expiredUntilSignedIn();
      const exchanged = deferred<undefined>();
      returnToDetail();
      renderDetail({
        getConnection: server.getConnection,
        completeOAuth: vi.fn(() => exchanged.promise.then(server.completeOAuth)),
      });
      expect(await screen.findByText('Expired')).toBeInTheDocument();
      exchanged.resolve(undefined);
      await expectConnectedRecord();
    });

    it('shows the record a sign-in left, completed on its return before the first read answered', async () => {
      let record = connection({ state: 'expired', account_identity: 'old@acme.example' });
      const { read: getConnection, release } = firstAnswerHeld(() => record);
      const exchanged = deferred<undefined>();
      returnToDetail();
      renderDetail({
        getConnection,
        completeOAuth: vi.fn(async () => {
          await exchanged.promise;
          record = connection({ account_identity: 'new@acme.example' });
          return signedIn('conn-1');
        }),
      });
      await waitFor(() => {
        expect(getConnection).toHaveBeenCalledTimes(1);
      });
      exchanged.resolve(undefined);
      await expectConnectedRecord();
      await release();
      await expectConnectedRecord();
      expect(screen.getByText('new@acme.example')).toBeInTheDocument();
      expect(screen.queryByText('old@acme.example')).not.toBeInTheDocument();
      expect(getConnection).toHaveBeenCalledTimes(2);
    });

    it("shows the record the sub-services' consent left, reading it once for the sign-in", async () => {
      const popup = makeFakePopup();
      const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
      const server = expiredUntilSignedIn();
      renderDetail({ ...server, setSubServices: vi.fn().mockResolvedValue(consentLink) });
      fireEvent.click(await screen.findByRole('button', { name: 'Save sub-services' }));
      await waitFor(() => {
        expect(opened).toHaveBeenCalledTimes(1);
      });
      await waitFor(() => {
        expect(server.getConnection).toHaveBeenCalledTimes(2);
      });
      postMessageFrom(popup, trustedCallback);
      await expectConnectedRecord();
      expect(server.getConnection).toHaveBeenCalledTimes(3);
    });

    it('reads the record again after the share a sign-in owes', async () => {
      const shared = deferred<undefined>();
      const shareConnection = vi.fn().mockReturnValue(shared.promise);
      const getConnection = vi.fn().mockResolvedValue(connection());
      window.sessionStorage.setItem(
        OAUTH_REDIRECT_STORAGE_KEY,
        JSON.stringify({
          path: '/connections?connection=conn-1',
          flow: { connector: 'acme_files', ask: null, pendingAct: { kind: 'share' } },
        }),
      );
      returnToDetail();
      renderDetail({
        getConnection,
        completeOAuth: vi.fn().mockResolvedValue(signedIn('conn-1')),
        shareConnection,
      });
      await screen.findByRole('heading', { name: 'Acme Files' });
      await waitFor(() => {
        expect(shareConnection).toHaveBeenCalledWith('conn-1');
      });
      const before = getConnection.mock.calls.length;
      shared.resolve(undefined);
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      expect(getConnection).toHaveBeenCalledTimes(before + 1);
    });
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

  it('shows no sub-services and no Reconnect where no installed service carries the connector', async () => {
    renderDetail({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([])),
      getConnection: vi.fn().mockResolvedValue(connection()),
    });
    expect(await screen.findByRole('heading', { name: 'acme_files' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Sub-services' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save sub-services' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reconnect' })).not.toBeInTheDocument();
  });

  it.each([
    ['loading', () => vi.fn(() => new Promise<never>(() => undefined))],
    ['failed', () => vi.fn().mockRejectedValue(new ApiError('services down', 500))],
  ] as const)(
    'offers Disconnect alone, and no sub-services, while the Services read is %s',
    async (_state, listConnectors) => {
      renderDetail({
        listConnectors: listConnectors(),
        getConnection: vi.fn().mockResolvedValue(connection()),
      });
      expect(await screen.findByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reconnect' })).not.toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Sub-services' })).not.toBeInTheDocument();
    },
  );

  it('offers an owner whose role only reads connections no act, the sub-services read-only', async () => {
    renderWithProviders(<ConnectionsPage search={{ connection: 'conn-1' }} />, {
      client: makeClient({
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        getConnection: vi.fn().mockResolvedValue(connection()),
      }),
      projection: scopedProjection({ routes: READ_ONLY_ROUTES }),
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Acme Files' }),
    ).toBeInTheDocument();
    const subServices = await screen.findByRole('group', { name: 'Sub-services' });
    expect(
      within(subServices)
        .getAllByRole('term')
        .map((term) => term.textContent),
    ).toEqual(['Read', 'Write']);
    expect(
      within(subServices)
        .getAllByRole('definition')
        .map((value) => value.textContent),
    ).toEqual(['On', 'Off']);
    expect(within(subServices).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(
      screen.getByText('Saving sub-services is outside your access — they are shown read-only.'),
    ).toBeInTheDocument();
    for (const name of ['Reconnect', 'Disconnect', 'Save sub-services']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it("offers the owner's acts to a key with no principal row acting for its owner", async () => {
    renderWithProviders(<ConnectionsPage search={{ connection: 'conn-1' }} />, {
      client: makeClient({
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        getConnection: vi.fn().mockResolvedValue(connection({ owner: 'u-test' })),
      }),
      projection: fullProjection({ user_id: 'key-1', owner_user_id: 'u-test', principal: null }),
    });
    expect(await screen.findByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
  });
});
