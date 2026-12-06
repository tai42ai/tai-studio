/**
 * The Connections screen: its three parts, each connection listed once in the part
 * its visibility names, the owner's menu, the share and its replacement dialog, the
 * Connect that opens Reconnect over the caller's record, the connect page with its
 * ask, the completion of a sign-in no page awaits, install and connect, and the line
 * a finished act leaves on the view it lands on.
 */
import type { ConnectionView } from '@tai42/api-client';
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  SHARED_ADMIN_LINE_EMPTY,
  SHARED_ADMIN_LINE_ROWS,
  SHARED_EMPTY,
  YOURS_EMPTY,
} from './connection-rows';
import { VENDOR_GRANT_LIVE } from './connection-text';
import { OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS } from './oauth';
import { SERVICES_EMPTY } from './services-panel';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  twoWayConnector,
} from './test-utils';
import { part, renderPage, renderRoutedPage, theirs } from './test-utils-page';

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

/** A service whose one way is a form asking for a key. */
function keyConnector() {
  return connector({
    ways: [
      {
        id: 'key',
        label: 'API key',
        kind: 'form',
        fields: [{ key: 'key', label: 'Key', required: true, secret: true, target: 'header' }],
      },
    ],
  });
}

/** The URL a sign-in returns on, its result forwarded: on `query`'s view, or the list. */
function returnSignIn(query = ''): void {
  window.history.replaceState(
    null,
    '',
    `/connections?${query === '' ? '' : `${query}&`}${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
  );
}

const signInFailed = () => vi.fn().mockResolvedValue({ kind: 'failed', reason: 'denied' });

/** The notice headed `title` the accessibility tree exposes; throws where it exposes none. */
function exposedNotice(title: string): HTMLElement {
  const found = [...screen.queryAllByRole('alert'), ...screen.queryAllByRole('status')].find(
    (element) => within(element).queryByText(title) !== null,
  );
  if (found === undefined) throw new Error(`No exposed notice headed ${title}`);
  return found;
}

/** Whether `later` comes after `earlier` in the document. */
function follows(earlier: HTMLElement, later: HTMLElement): boolean {
  return (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

describe('the three parts', () => {
  it('lists a service with one badge per way and each connection once, in its part', async () => {
    const own = connection({ way: 'token', kind: 'form' });
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([twoWayConnector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([own, theirs])),
    });
    const services = part('Services');
    expect(await within(services).findByText('Acme Files')).toBeInTheDocument();
    expect(within(services).getByText('Sign in with Acme')).toBeInTheDocument();
    expect(within(services).getByText('Access token')).toBeInTheDocument();

    const yours = part('Your connections');
    expect(await within(yours).findByText('alice@acme.example')).toBeInTheDocument();
    expect(within(yours).getByText('· Access token')).toBeInTheDocument();
    expect(within(yours).queryByText('bob@acme.example')).not.toBeInTheDocument();
    expect(within(part('Shared connections')).getByText('bob@acme.example')).toBeInTheDocument();
  });

  it('says what each part holds when it is empty', async () => {
    renderPage({});
    expect(await screen.findByText(SERVICES_EMPTY)).toBeInTheDocument();
    expect(await screen.findByText(YOURS_EMPTY)).toBeInTheDocument();
    expect(screen.getByText(SHARED_EMPTY)).toBeInTheDocument();
  });

  it('shows an administrator the line under Shared connections in both states', async () => {
    const { unmount } = renderPage({});
    expect(await screen.findByText(SHARED_ADMIN_LINE_EMPTY)).toBeInTheDocument();
    unmount();
    renderPage({ listConnections: vi.fn().mockResolvedValue(connectionsAnswer([theirs])) });
    expect(await screen.findByText(SHARED_ADMIN_LINE_ROWS)).toBeInTheDocument();
  });

  it('shows no administrator line to anyone else', async () => {
    renderPage({}, { admin: false });
    expect(await screen.findByText(SHARED_EMPTY)).toBeInTheDocument();
    expect(screen.queryByText(SHARED_ADMIN_LINE_EMPTY)).not.toBeInTheDocument();
  });

  it("shows a replaced row's reason and the vendor line on the owner's rows alone", async () => {
    const replaced = connection({
      state: 'revoked',
      state_text: "replaced by Bob's shared connection on 2026-12-01",
      vendor_revocation: 'failed',
      holds_slot: false,
    });
    const othersFailed = { ...theirs, vendor_revocation: 'failed' as const };
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([replaced, othersFailed])),
    });
    const yours = part('Your connections');
    expect(await within(yours).findByText('Revoked')).toBeInTheDocument();
    expect(
      within(yours).getByText("replaced by Bob's shared connection on 2026-12-01"),
    ).toBeInTheDocument();
    expect(within(yours).getByText(VENDOR_GRANT_LIVE)).toBeInTheDocument();
    expect(
      within(part('Shared connections')).queryByText(VENDOR_GRANT_LIVE),
    ).not.toBeInTheDocument();
  });
});

describe("the owner's shared connection", () => {
  it('is listed once, under Shared connections, with Reconnect / Disconnect / Unshare', async () => {
    const mine = connection({ visibility: 'shared' });
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([mine])),
    });
    const shared = part('Shared connections');
    fireEvent.click(await within(shared).findByRole('button', { name: 'Actions for Acme Files' }));
    const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(items).toEqual(['Reconnect', 'Disconnect', 'Unshare']);
    expect(within(part('Your connections')).getByText(YOURS_EMPTY)).toBeInTheDocument();
  });

  it('is read-only for everyone but its owner', async () => {
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([theirs])),
    });
    const shared = part('Shared connections');
    expect(await within(shared).findByText('bob@acme.example')).toBeInTheDocument();
    expect(within(shared).queryByRole('button', { name: /Actions for/ })).not.toBeInTheDocument();
  });

  it('unshares through the unshare act', async () => {
    const unshareConnection = vi
      .fn()
      .mockResolvedValue({ name: 'conn-1', shared_with: null, visibility: 'private' });
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi
        .fn()
        .mockResolvedValue(connectionsAnswer([connection({ visibility: 'shared' })])),
      unshareConnection,
    });
    fireEvent.click(
      await within(part('Shared connections')).findByRole('button', {
        name: 'Actions for Acme Files',
      }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unshare' }));
    await waitFor(() => {
      expect(unshareConnection).toHaveBeenCalledWith('conn-1');
    });
  });
});

describe('Share with everyone', () => {
  async function openShare(): Promise<void> {
    fireEvent.click(
      await within(part('Your connections')).findByRole('button', {
        name: 'Actions for Acme Files',
      }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share with everyone' }));
  }

  it('shares at once where no shared connection of the service is listed', async () => {
    const shareConnection = vi
      .fn()
      .mockResolvedValue({ name: 'conn-1', shared_with: '*', visibility: 'shared' });
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
      shareConnection,
    });
    await openShare();
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('conn-1');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("confirms first where it replaces a one connector's listed shared connection", async () => {
    const shareConnection = vi
      .fn()
      .mockResolvedValue({ name: 'conn-1', shared_with: '*', visibility: 'shared' });
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), theirs])),
      shareConnection,
    });
    await openShare();
    const dialog = await screen.findByRole('dialog', { name: 'Replace the shared connection?' });
    expect(
      within(dialog).getByText(
        'Acme Files is already shared with everyone, as bob@acme.example. Sharing yours replaces that connection: it is revoked, and its owner reads why on their Connections screen.',
      ),
    ).toBeInTheDocument();
    expect(shareConnection).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('conn-1');
    });
  });

  it("shares a many connector's connection with no dialog", async () => {
    const shareConnection = vi
      .fn()
      .mockResolvedValue({ name: 'conn-1', shared_with: '*', visibility: 'shared' });
    renderPage({
      listConnectors: vi
        .fn()
        .mockResolvedValue(connectorsAnswer([connector({ cardinality: 'many' })])),
      listConnections: vi
        .fn()
        .mockResolvedValue(
          connectionsAnswer([connection({ holds_slot: null }), { ...theirs, holds_slot: null }]),
        ),
      shareConnection,
    });
    await openShare();
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('conn-1');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is offered to an administrator alone', async () => {
    renderPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
      },
      { admin: false },
    );
    fireEvent.click(
      await within(part('Your connections')).findByRole('button', {
        name: 'Actions for Acme Files',
      }),
    );
    expect(screen.queryByRole('menuitem', { name: 'Share with everyone' })).not.toBeInTheDocument();
  });
});

describe("a service's Connect", () => {
  it('opens Reconnect over the record that holds the slot, never a record beside it', async () => {
    const beside = connection({ connection_id: 'beside', holds_slot: false, state: 'revoked' });
    const holder = connection({ connection_id: 'holder', holds_slot: true });
    const reconnect = vi
      .fn()
      .mockResolvedValue({ authorize_url: 'https://login.acme.example/a', flow_id: 'f' });
    vi.spyOn(window, 'open').mockReturnValue({ closed: false, close: vi.fn() } as never);
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([beside, holder])),
      reconnect,
    });
    await within(part('Your connections')).findAllByText('alice@acme.example');
    fireEvent.click(screen.getByRole('button', { name: 'Connect Acme Files' }));
    expect(screen.getByRole('dialog', { name: 'Reconnect Acme Files' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Acme Files' }));
    await waitFor(() => {
      expect(reconnect).toHaveBeenCalledWith('holder', {});
    });
  });

  it('opens Connect where the caller has no record of the service', async () => {
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
    expect(screen.getByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
  });
});

describe('the connect page', () => {
  it('opens the dialog for its connector and ends in the line the answer says', async () => {
    const form = keyConnector();
    const startConnect = vi.fn().mockResolvedValue({
      ...connection({ way: 'key', kind: 'form' }),
      ask_held: null,
      ask_closed: 'Interaction already answered',
    });
    const { nav } = renderPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([form])),
        startConnect,
      },
      { search: { connect: 'acme_files', ask: 'ask-9' } },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(within(dialog).getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledWith({
        connector_id: 'acme_files',
        fields: { key: 'k' },
        ask: 'ask-9',
      });
    });
    expect(
      await screen.findByText(
        'Connected. The question this answered is no longer open: Interaction already answered.',
      ),
    ).toBeInTheDocument();
    expect(nav.navigate).toHaveBeenCalledWith('connections', {}, { replace: true });
  });

  it('says so where no installed service carries its connector', async () => {
    renderPage({}, { search: { connect: 'nowhere' } });
    expect(
      await screen.findByText('No installed service carries the connector nowhere.'),
    ).toBeInTheDocument();
  });

  it.each([
    ['fails', { kind: 'failed', reason: 'denied' }, 'Sign-in failed', 'denied'],
    [
      'is cancelled',
      { kind: 'cancelled', message: 'Sign-in cancelled.' },
      'Sign-in cancelled',
      'Sign-in cancelled.',
    ],
  ] as const)(
    'holds its dialog while a sign-in returning to it completes, and opens it naming the ask and carrying the notice where the sign-in %s; a retry that connects leaves none of it',
    async (_name, outcome, title, message) => {
      window.history.replaceState(
        null,
        '',
        `/connections?connect=acme_files&ask=ask-9&${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
      );
      const form = keyConnector();
      const completion = deferred<unknown>();
      const startConnect = vi.fn().mockResolvedValue({
        ...connection({ way: 'key', kind: 'form' }),
        ask_held: null,
        ask_closed: null,
      });
      const listConnectors = vi.fn().mockResolvedValue(connectorsAnswer([form]));
      renderPage(
        {
          completeOAuth: vi.fn().mockReturnValue(completion.promise),
          listConnectors,
          startConnect,
        },
        { search: { connect: 'acme_files', ask: 'ask-9' } },
      );
      expect(await screen.findByRole('heading', { name: 'Connections' })).toBeInTheDocument();
      await waitFor(() => {
        expect(listConnectors).toHaveBeenCalled();
      });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      completion.resolve(outcome);
      const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
      expect(dialog).toContainElement(exposedNotice(title));
      expect(within(dialog).getByText(message)).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Dismiss notice' })).toBeInTheDocument();
      expect(screen.getAllByText(title)).toHaveLength(1);
      fireEvent.change(within(dialog).getByLabelText('Key *'), { target: { value: 'k' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
      await waitFor(() => {
        expect(startConnect).toHaveBeenCalledWith({
          connector_id: 'acme_files',
          fields: { key: 'k' },
          ask: 'ask-9',
        });
      });
      expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
      expect(screen.queryByText(title)).not.toBeInTheDocument();
      expect(screen.queryByText(message)).not.toBeInTheDocument();
    },
  );

  it('after a sign-in returning to it fails, closes on Cancel and leaves no failure behind', async () => {
    returnSignIn('connect=acme_files');
    const { nav } = renderPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
      },
      { search: { connect: 'acme_files' } },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(nav.navigate).toHaveBeenCalledWith('connections', {}, { replace: true });
  });

  it('after a sign-in returning to it fails, ends the notice on its Dismiss and keeps the dialog', async () => {
    returnSignIn('connect=acme_files');
    renderPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
      },
      { search: { connect: 'acme_files' } },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dismiss notice' }));
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
  });

  it('says so where a sign-in returning to it fails and no installed service carries its connector, its notice under the header', async () => {
    returnSignIn('connect=nowhere');
    renderPage({ completeOAuth: signInFailed() }, { search: { connect: 'nowhere' } });
    const line = await screen.findByText('No installed service carries the connector nowhere.');
    expect(screen.getAllByRole('alert')).toContain(line.closest('[role="alert"]'));
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), notice)).toBe(true);
  });
});

describe('a sign-in no page awaits', () => {
  it('is completed on arrival and shows its line', async () => {
    window.history.replaceState(
      null,
      '',
      `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const completeOAuth = vi.fn().mockResolvedValue({
      kind: 'success',
      connection_id: 'c1',
      return_url: '/',
      ask_held: 'Pick the number to bind',
      ask_closed: null,
    });
    renderPage({ completeOAuth });
    expect(
      await screen.findByText(
        "Connected. Your session's question is still open: Pick the number to bind.",
      ),
    ).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledWith('st', 'cd', undefined, undefined);
  });

  it('shows its line on the connection detail it returns to', async () => {
    window.history.replaceState(
      null,
      '',
      `/connections?connection=conn-1&${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const completeOAuth = vi.fn().mockResolvedValue({
      kind: 'success',
      connection_id: 'conn-1',
      return_url: '/',
      ask_held: null,
      ask_closed: null,
    });
    renderPage(
      {
        completeOAuth,
        getConnection: vi.fn().mockResolvedValue(connection()),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      },
      { search: { connection: 'conn-1' } },
    );
    expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    expect(await screen.findByText('Connected successfully.')).toBeInTheDocument();
  });
});

describe('the line a finished act leaves', () => {
  const signedIn = (connectionId: string) =>
    vi.fn().mockResolvedValue({
      kind: 'success',
      connection_id: connectionId,
      return_url: '/',
      ask_held: null,
      ask_closed: null,
    });
  const disconnected = (outcome: 'success' | 'failed') =>
    vi.fn().mockResolvedValue({
      connection_id: 'conn-1',
      upstream_revoke_outcome: outcome,
      upstream_revoke_status: outcome === 'failed' ? 500 : 200,
    });
  const byId = (...records: ConnectionView[]) =>
    vi.fn((id: string) => {
      const found = records.find((record) => record.connection_id === id);
      return found === undefined
        ? Promise.reject(new ApiError('connection not found', 404))
        : Promise.resolve(found);
    });

  async function confirmDisconnect(): Promise<void> {
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Disconnect' }),
    );
  }

  it('of a sign-in on the list is not shown on a detail opened after it', async () => {
    window.history.replaceState(
      null,
      '',
      `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const failing = connection({ connection_id: 'conn-2', state: 'error', state_text: 'boom' });
    renderRoutedPage({
      completeOAuth: signedIn('c-new'),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([failing])),
      getConnection: byId(failing),
    });
    expect(await screen.findByText('Connected successfully.')).toBeInTheDocument();
    fireEvent.click(
      await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
    );
    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(screen.queryByText('Connected successfully.')).not.toBeInTheDocument();
  });

  it('of a reconnect on the detail is gone from the list its disconnect returns to', async () => {
    window.history.replaceState(
      null,
      '',
      `/connections?connection=conn-1&${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    renderRoutedPage(
      {
        completeOAuth: signedIn('conn-1'),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        getConnection: byId(connection()),
        disconnect: disconnected('success'),
      },
      { connection: 'conn-1' },
    );
    expect(await screen.findByText('Connected successfully.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    await confirmDisconnect();
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeInTheDocument();
    expect(screen.queryByText('Connected successfully.')).not.toBeInTheDocument();
  });

  it('of a disconnect the vendor did not revoke does not return after a detail is visited', async () => {
    const other = connection({ connection_id: 'conn-2' });
    renderRoutedPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([other])),
        getConnection: byId(connection(), other),
        disconnect: disconnected('failed'),
      },
      { connection: 'conn-1' },
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    await confirmDisconnect();
    expect(await screen.findByText(VENDOR_GRANT_LIVE)).toBeInTheDocument();
    fireEvent.click(
      await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
    );
    fireEvent.click(await screen.findByRole('link', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeInTheDocument();
    expect(screen.queryByText(VENDOR_GRANT_LIVE)).not.toBeInTheDocument();
  });

  it('of a sign-in owing a share lands on the list it returned to, never on a detail opened before the share finished', async () => {
    window.sessionStorage.setItem(
      OAUTH_REDIRECT_STORAGE_KEY,
      JSON.stringify({ path: '/connections', pendingAct: { kind: 'share' } }),
    );
    window.history.replaceState(
      null,
      '',
      `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const failing = connection({ connection_id: 'conn-2', state: 'error', state_text: 'boom' });
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    const listConnections = vi.fn().mockResolvedValue(connectionsAnswer([failing]));
    renderRoutedPage({
      completeOAuth: signedIn('c-new'),
      shareConnection,
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections,
      getConnection: byId(failing),
    });
    fireEvent.click(
      await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
    );
    expect(await screen.findByText('boom')).toBeInTheDocument();
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('c-new');
    });
    const listed = listConnections.mock.calls.length;
    share.resolve({ name: 'c-new', shared_with: '*', visibility: 'shared' });
    await waitFor(() => {
      expect(listConnections.mock.calls.length).toBeGreaterThan(listed);
    });
    expect(screen.queryByText('Connected successfully.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(await screen.findByText('Connected successfully.')).toBeInTheDocument();
  });

  it("of a connect page's sign-in finishing after a detail was opened leaves the person on that detail", async () => {
    window.history.replaceState(
      null,
      '',
      `/connections?connect=acme_files&${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const other = connection({ connection_id: 'conn-2' });
    const completion = deferred<unknown>();
    const listConnections = vi.fn().mockResolvedValue(connectionsAnswer([other]));
    renderRoutedPage(
      {
        completeOAuth: vi.fn().mockReturnValue(completion.promise),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections,
        getConnection: byId(other),
      },
      { connect: 'acme_files' },
    );
    fireEvent.click(
      await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
    );
    expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    const listed = listConnections.mock.calls.length;
    completion.resolve({
      kind: 'success',
      connection_id: 'c-new',
      return_url: '/',
      ask_held: null,
      ask_closed: null,
    });
    await waitFor(() => {
      expect(listConnections.mock.calls.length).toBeGreaterThan(listed);
    });
    expect(screen.getByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    expect(screen.queryByText('Connected successfully.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(await screen.findByText('Connected successfully.')).toBeInTheDocument();
  });

  it("of a sign-in that ended without a connection stands under the list's header until a connect finished after it replaces it", async () => {
    returnSignIn();
    renderPage({
      completeOAuth: signInFailed(),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
      startConnect: vi.fn().mockResolvedValue({
        ...connection({ way: 'key', kind: 'form' }),
        ask_held: null,
        ask_closed: null,
      }),
    });
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), notice)).toBe(true);
    expect(within(notice).getByText('denied')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
    const dialog = screen.getByRole('dialog', { name: 'Connect Acme Files' });
    expect(within(dialog).queryByText('Sign-in failed')).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText('Connected successfully.')).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  it('of a sign-in that ended without a connection is not shown on a detail opened after it', async () => {
    returnSignIn();
    renderRoutedPage({
      completeOAuth: signInFailed(),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
      getConnection: byId(connection()),
    });
    await waitFor(() => exposedNotice('Sign-in failed'));
    fireEvent.click(
      await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
    );
    expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  it('of a reconnect that ended without a connection stands on the detail it returned to, never on the list it leaves for', async () => {
    returnSignIn('connection=conn-1');
    renderRoutedPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        getConnection: byId(connection()),
      },
      { connection: 'conn-1' },
    );
    expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    expect(follows(screen.getByRole('link', { name: 'Back' }), notice)).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  it.each([
    ['says the grant is still live where the vendor did not revoke it', 'failed', true],
    ['says nothing of the vendor where it revoked the grant', 'success', false],
  ] as const)("of the list's Disconnect %s", async (_name, outcome, shown) => {
    const disconnect = disconnected(outcome);
    renderRoutedPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
      disconnect,
    });
    fireEvent.click(
      await within(part('Your connections')).findByRole('button', {
        name: 'Actions for Acme Files',
      }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Disconnect' }));
    await confirmDisconnect();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(disconnect).toHaveBeenCalledWith('conn-1');
    expect(screen.queryByText(VENDOR_GRANT_LIVE) !== null).toBe(shown);
  });
});
