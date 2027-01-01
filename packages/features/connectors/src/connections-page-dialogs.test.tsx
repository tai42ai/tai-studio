/**
 * The one dialog a view holds open, as a person meets it on the Connectors page: a
 * dialog left with its view by history, and an open over an open dialog of the same
 * kind, which is a new dialog.
 */
import { deferred } from '@tai42/studio-sdk/testing';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VENDOR_GRANT_LIVE } from './connection-text';
import { OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS } from './oauth-callback';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorDetail,
  connectorsAnswer,
  follows,
  readsDelivered,
} from './test-utils';
import { connectorsTable, pressPageConnect, renderPage, renderRoutedPage } from './test-utils-page';

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

/** A service whose one way is a form asking for a key. */
const keyWay = [
  {
    id: 'key',
    label: 'API key',
    kind: 'form' as const,
    fields: [
      {
        key: 'key',
        label: 'Key',
        name: 'key',
        prefix: '',
        required: true,
        secret: true,
      },
    ],
  },
];
const acme = connector({ ways: keyWay });
const other = connector({ id: 'other', display_name: 'Other', ways: keyWay });
const conn2 = connection({ connection_id: 'conn-2', connector_id: 'other' });

/** The reads of a page listing conn-1 of Acme Files and conn-2 of Other, with `extra`. */
function twoRecords(extra: Record<string, unknown>) {
  return {
    listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector(), other])),
    listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), conn2])),
    getConnector: vi.fn((id: string) =>
      Promise.resolve(connectorDetail(id === 'other' ? { id, display_name: 'Other' } : { id })),
    ),
    ...extra,
  };
}

/** Opens the row menu of Acme Files and confirms its Disconnect. */
async function confirmListDisconnect(): Promise<void> {
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Actions for Acme Files',
    }),
  );
  fireEvent.click(screen.getByRole('menuitem', { name: 'Disconnect' }));
  const confirm = await screen.findByRole('dialog', { name: 'Disconnect alice@acme.example?' });
  fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
}

describe('a dialog left with its view', () => {
  it('whose Disconnect the server refuses while a detail is open shows the refusal on that detail, gone on return to the list, and no dialog', async () => {
    const refused = deferred<unknown>();
    const { visit } = renderRoutedPage(
      twoRecords({ deleteConnection: vi.fn().mockReturnValue(refused.promise) }),
    );
    await confirmListDisconnect();
    visit({ connector: 'other' });
    await screen.findByRole('heading', { name: 'Other' });
    await act(async () => {
      refused.reject(new Error('disconnect refused'));
      await refused.promise.catch(() => undefined);
    });
    expect(
      await screen.findByText('Could not disconnect Acme Files: disconnect refused'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Other' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    visit({});
    await screen.findByRole('table', { name: 'Connectors' });
    expect(screen.queryByText(/disconnect refused/)).not.toBeInTheDocument();
  });

  it('whose Disconnect goes through while a detail is open leaves its line on that detail, and no dialog', async () => {
    const done = deferred<unknown>();
    const { visit } = renderRoutedPage(
      twoRecords({ deleteConnection: vi.fn().mockReturnValue(done.promise) }),
    );
    await confirmListDisconnect();
    visit({ connector: 'other' });
    await screen.findByRole('heading', { name: 'Other' });
    await act(async () => {
      done.resolve({
        connection_id: 'conn-1',
        vendor_revocation: 'failed',
        vendor_status: 500,
      });
      await done.promise;
    });
    expect(await screen.findByText(VENDOR_GRANT_LIVE)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Other' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("whose detail's Disconnect the server refuses while the list is open shows the refusal under the list's header, gone on return to that detail, and no dialog", async () => {
    const refused = deferred<unknown>();
    const { visit } = renderRoutedPage(
      twoRecords({ deleteConnection: vi.fn().mockReturnValue(refused.promise) }),
      { connector: 'acme_files' },
    );
    await screen.findByRole('heading', { name: 'Acme Files' });
    await readsDelivered();
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    const confirm = screen.getByRole('dialog', { name: 'Disconnect alice@acme.example?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    visit({});
    await screen.findByRole('table', { name: 'Connectors' });
    await act(async () => {
      refused.reject(new Error('disconnect refused'));
      await refused.promise.catch(() => undefined);
    });
    const failure = await screen.findByText('Could not disconnect Acme Files: disconnect refused');
    expect(follows(screen.getByRole('heading', { name: 'Connectors' }), failure)).toBe(true);
    expect(follows(failure, connectorsTable())).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    visit({ connector: 'acme_files' });
    await screen.findByRole('heading', { name: 'Acme Files' });
    expect(screen.queryByText(/disconnect refused/)).not.toBeInTheDocument();
  });
});

describe('an open over an open connect dialog', () => {
  it('of another connect page is a new dialog, its field empty, its Connect held by the required field', async () => {
    const startConnect = vi.fn().mockReturnValue(new Promise(() => undefined));
    const { visit } = renderRoutedPage(
      { startConnect, listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([acme, other])) },
      { connector: 'acme_files', connect: 1 },
    );
    const first = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(within(first).getByLabelText('Key'), { target: { value: 'secret-of-A' } });
    visit({ connector: 'other', connect: 1 });
    const second = await screen.findByRole('dialog', { name: 'Connect Other' });
    expect(second).not.toBe(first);
    expect(within(second).getByLabelText('Key')).toHaveValue('');
    await act(async () => {
      fireEvent.click(within(second).getByRole('button', { name: 'Connect' }));
      await Promise.resolve();
    });
    expect(startConnect).not.toHaveBeenCalled();
  });

  it('of another connect page stands, not busy, when the first connect ends; the first leaves its line and the person on that page', async () => {
    const first = deferred<unknown>();
    const startConnect = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValue(new Promise(() => undefined));
    const { visit, search } = renderRoutedPage(
      { startConnect, listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([acme, other])) },
      { connector: 'acme_files', connect: 1 },
    );
    const pressed = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(within(pressed).getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(pressed).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledTimes(1);
    });
    visit({ connector: 'other', connect: 1 });
    const opened = await screen.findByRole('dialog', { name: 'Connect Other' });
    expect(within(opened).getByRole('button', { name: 'Connect' })).toBeEnabled();
    await act(async () => {
      first.resolve({
        ...connection({ way: 'key', kind: 'form', connection_id: 'conn-9' }),
        ask_held: null,
        ask_closed: null,
        ask: null,
        ask_confirm: null,
      });
      await first.promise;
    });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Connect Other' })).toBe(opened);
    expect(search()).toEqual({ connector: 'other', connect: 1 });
  });

  it("of a connect page whose returning sign-in failed waits for the person's own to be gone, then is a new dialog, its field empty, carrying the notice", async () => {
    window.sessionStorage.setItem(
      OAUTH_REDIRECT_STORAGE_KEY,
      JSON.stringify({
        path: '/connectors?connector=other&connect=1',
        state: 'st',
        flow: { connector: 'other', ask: null, pendingAct: null },
      }),
    );
    window.history.replaceState(
      null,
      '',
      `/connectors?connector=other&connect=1&${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const completed = deferred<unknown>();
    renderPage(
      {
        completeOAuth: vi.fn().mockReturnValue(completed.promise),
        startConnect: vi.fn().mockReturnValue(new Promise(() => undefined)),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([acme, other])),
      },
      { search: { connector: 'other', connect: 1 } },
    );
    await pressPageConnect();
    const first = await screen.findByRole('dialog', { name: 'Connect Other' });
    fireEvent.change(within(first).getByLabelText('Key'), { target: { value: 'typed-before' } });
    await act(async () => {
      completed.resolve({ kind: 'failed', reason: 'denied' });
      await completed.promise;
    });
    expect(screen.getAllByRole('dialog')).toEqual([first]);
    expect(within(first).getByLabelText('Key')).toHaveValue('typed-before');
    fireEvent.click(within(first).getByRole('button', { name: 'Cancel' }));
    const second = await screen.findByRole('dialog', { name: 'Connect Other' });
    expect(within(second).getByLabelText('Key')).toHaveValue('');
    expect(within(second).getByText('Sign-in failed')).toBeInTheDocument();
  });
});
