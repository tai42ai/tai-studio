/**
 * The Connectors page: its header and what stands under the list, the acts of the caller's
 * connection from its row, the share and its replacement dialog, the Connect that opens
 * Reconnect over the caller's record, the connect page over its connector's own with its
 * ask, the completion of a sign-in no page awaits, and the line a finished act leaves on the
 * view it lands on.
 */
import type { ConnectionView } from '@tai42/api-client';
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog, refocusWindow } from '@tai42/test-support';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VENDOR_GRANT_LIVE } from './connection-text';
import { ConnectionsPage } from './connections-page';
import { OAUTH_REDIRECT_STORAGE_KEY } from './oauth-callback';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorDetail,
  connectorsAnswer,
  escapeDialog,
  type FakePopup,
  firstAnswerHeld,
  follows,
  listing,
  makeClient,
  makeFakePopup,
  postMessageFrom,
  READ_ONLY_ROUTES,
  readsDelivered,
  renderWithProviders,
  scopedProjection,
  searchPage,
  signedIn,
  trustedCallback,
} from './test-utils';
import { offered, storedConnector, urlType } from './test-utils-custom-connector';
import {
  connectorsTable,
  renderPage,
  renderRoutedPage,
  returnSignIn,
  signInFailed,
  stashSignIn,
  theirs,
} from './test-utils-page';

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
    ],
  });
}

/** The redirect stash of a sign-in returning to `path`, owing a share. */
function stashOwedShare(path: string, connector: string, ask: string | null): void {
  stashSignIn(path, connector, ask, { kind: 'share' });
}

/** The notice headed `title` the accessibility tree exposes; throws where it exposes none. */
function exposedNotice(title: string): HTMLElement {
  const found = [...screen.queryAllByRole('alert'), ...screen.queryAllByRole('status')].find(
    (element) => within(element).queryByText(title) !== null,
  );
  if (found === undefined) throw new Error(`No exposed notice headed ${title}`);
  return found;
}

/**
 * Asserts the row trigger in `region` is in flight: it reads `word` alone, holds
 * `aria-disabled`, a press or ArrowDown opens nothing, and one status says the word.
 */
function expectTriggerInFlight(region: HTMLElement, word: string): void {
  const trigger = screen.getByRole('button', { name: word });
  expect(trigger).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(trigger);
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(
    within(region)
      .getAllByRole('status')
      .filter((s) => s.textContent === word),
  ).toHaveLength(1);
}

/** The status region beside a row's actions trigger, or null where it holds none. */
function triggerStatus(trigger: HTMLElement): HTMLElement | null {
  const menu = trigger.parentElement;
  if (menu === null) throw new Error('A row trigger outside its menu');
  return within(menu).queryByRole('status');
}

const REFUSED = new Error('share refused');
const DISCONNECT_REFUSED = new Error('disconnect refused');

/** A refused write's reply carrying a recycle roll, whose heading names the write. */
const stoppedRoll = (error: unknown) =>
  error === REFUSED || error === DISCONNECT_REFUSED
    ? {
        summary: null,
        recycle: {
          recycle: [],
          skipped: [],
          fresh: [],
          recycle_stopped: { kind: 'serve' as const, name: 'serve-a', detail: 'timed out' },
        },
      }
    : null;

/**
 * Watch every insertion of a notice headed `title`; `stop` ends the watch and gives each
 * one's seat in order: `dialog` inside a dialog, `page` anywhere else.
 */
function watchNoticeSeats(title: string): { readonly stop: () => string[] } {
  const seats: string[] = [];
  const read = (records: MutationRecord[]): void => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        const element = node instanceof Element ? node : node.parentElement;
        if (element === null) continue;
        const notices = [
          element.closest('[data-kind]'),
          ...element.querySelectorAll('[data-kind]'),
        ];
        for (const notice of notices) {
          if (notice?.textContent.includes(title) !== true) continue;
          seats.push(notice.closest('[role="dialog"]') !== null ? 'dialog' : 'page');
        }
      }
    }
  };
  const observer = new MutationObserver(read);
  observer.observe(document.body, { childList: true, subtree: true });
  return {
    stop: () => {
      read(observer.takeRecords());
      observer.disconnect();
      return seats;
    },
  };
}

/** The labels of the open menu's acts. */
const menuItems = (): (string | null)[] =>
  screen.getAllByRole('menuitem').map((item) => item.textContent);

describe("the list's header", () => {
  it('names the screen, says how a connector comes to it, and offers an administrator both ways', async () => {
    renderPage({});
    expect(screen.getByRole('heading', { name: 'Connectors' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Services your agents reach through your accounts. Administrators install connectors from the marketplace; anyone with write access adds a custom connector.',
      ),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Browse marketplace' })).toBeInTheDocument();
    const add = screen.getByRole('button', { name: 'Add custom connector' });
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    fireEvent.click(add);
    expect(await screen.findByRole('dialog', { name: 'Add custom connector' })).toBeInTheDocument();
  });

  it.each([
    ['may write connectors alone', [{ path: '/api/connectors', methods: ['POST'] }], true],
    ['may write none', [], false],
  ] as const)('to a session that %s, offers no marketplace', async (_name, admitted, adds) => {
    renderWithProviders(<ConnectionsPage search={{}} />, {
      client: makeClient({
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      }),
      projection: scopedProjection({
        routes: [
          ...READ_ONLY_ROUTES,
          ...admitted.map(({ path, methods }) => ({ path, methods: [...methods] })),
        ],
      }),
    });
    expect(await screen.findByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Add custom connector' })).toHaveLength(
      adds ? 1 : 0,
    );
    expect(screen.queryByRole('link', { name: 'Browse marketplace' })).not.toBeInTheDocument();
  });
});

describe('the connections no listed connector stands for', () => {
  const orphan = connection({
    connector_id: 'gone',
    connector_display_name: 'Gone Service',
    unavailable: 'its connector was unshared',
  });

  it('are listed under the connectors, each with why, and Disconnect alone', async () => {
    const deleteConnection = vi.fn().mockReturnValue(new Promise(() => undefined));
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([orphan])),
      deleteConnection,
    });
    const card = within(await screen.findByRole('region', { name: 'Connections you cannot use' }));
    expect(card.getByText('Gone Service')).toBeInTheDocument();
    expect(card.getByText('alice@acme.example')).toBeInTheDocument();
    expect(card.getByText('Not available: its connector was unshared')).toBeInTheDocument();
    expect(card.getByText(/^Connected .*20/)).toBeInTheDocument();
    expect(card.getAllByRole('button').map((each) => each.textContent)).toEqual(['Disconnect']);
    fireEvent.click(card.getByRole('button', { name: 'Disconnect' }));
    const confirm = await screen.findByRole('dialog', { name: 'Disconnect alice@acme.example?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => {
      expect(deleteConnection).toHaveBeenCalledWith('conn-1');
    });
  });

  it.each([
    ["another person's", { ...orphan, owner: 'u-other', visibility: 'shared' as const }],
    ['a connection whose connector is listed', { ...orphan, connector_id: 'acme_files' }],
  ])('leave out %s', async (_name, record) => {
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([record])),
    });
    expect(await screen.findByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Connections you cannot use' }),
    ).not.toBeInTheDocument();
  });
});

describe('Install and connect', () => {
  it('is listed under the connectors where a listing ships one, and not at all where none does', async () => {
    const { unmount } = renderPage({
      searchMarketplace: vi.fn().mockResolvedValue(searchPage([listing()])),
    });
    const card = await screen.findByRole('region', { name: 'Install and connect' });
    expect(
      within(card).getByRole('button', { name: 'Install and connect Acme Mail' }),
    ).toHaveTextContent('Install and connect');
    unmount();
    renderPage({});
    expect(await screen.findByText('No connectors yet.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Install and connect' })).not.toBeInTheDocument();
  });

  it('says that the listings could not be read, beside the connectors', async () => {
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      searchMarketplace: vi.fn().mockRejectedValue(new Error('marketplace down')),
    });
    expect(
      await screen.findByText('Could not load marketplace listings: marketplace down'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
  });
});

describe('a custom connector', () => {
  it("opens its maker's edit from its row", async () => {
    const made = storedConnector();
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(offered([urlType()], [made])),
      getConnector: vi.fn().mockResolvedValue(made),
      editConnector: vi.fn().mockResolvedValue({ connector: made, revoked_connections: 2 }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Acme Tools' }));
    expect(menuItems()).toEqual(['Details', 'Edit', 'Share…', 'Delete']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit Acme Tools' });
    fireEvent.change(await within(dialog).findByRole('textbox', { name: 'Display name' }), {
      target: { value: 'Acme Two' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved. Revoked 2 connections.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('a failed re-read', () => {
  it("keeps the connectors and the connections, said on the screen's line", async () => {
    const listConnections = vi
      .fn()
      .mockResolvedValueOnce(connectionsAnswer([theirs]))
      .mockRejectedValue(new ApiError('connections down', 502));
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections,
    });
    expect(await screen.findByText('Shared · bob@acme.example')).toBeInTheDocument();
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh connectors: connections down'),
    ).toBeInTheDocument();
    expect(screen.getByText('Shared · bob@acme.example')).toBeInTheDocument();
  });

  it("says a grant withdrawn on a re-read by the list's own notice, never on the screen's line", async () => {
    const listConnections = vi
      .fn()
      .mockResolvedValueOnce(connectionsAnswer([theirs]))
      .mockRejectedValue(new ApiError('forbidden', 403));
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections,
    });
    expect(await screen.findByText('Shared · bob@acme.example')).toBeInTheDocument();
    refocusWindow();
    expect(await screen.findByText('Your connections are not available')).toBeInTheDocument();
    expect(screen.queryByText(/^Could not refresh/)).toBeNull();
  });

  it("keeps the connector's detail, said on the screen's line", async () => {
    const getConnector = vi
      .fn()
      .mockResolvedValueOnce(connectorDetail())
      .mockRejectedValue(new ApiError('record down', 502));
    renderPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([theirs])),
        getConnector,
      },
      { search: { connector: 'acme_files' } },
    );
    expect(await screen.findByText('bob@acme.example')).toBeInTheDocument();
    refocusWindow();
    expect(await screen.findByText('Could not refresh connector: record down')).toBeInTheDocument();
    expect(screen.getByText('bob@acme.example')).toBeInTheDocument();
  });
});

describe("the owner's shared connection", () => {
  it('offers no act to an owner whose role only reads connections', async () => {
    renderWithProviders(<ConnectionsPage search={{}} />, {
      client: makeClient({
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi
          .fn()
          .mockResolvedValue(connectionsAnswer([connection({ visibility: 'shared' })])),
      }),
      projection: scopedProjection({ routes: READ_ONLY_ROUTES }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Acme Files' }));
    expect(menuItems()).toEqual(['Details']);
  });

  it('offers nobody else an act on it', async () => {
    renderPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([theirs])),
      },
      { admin: false },
    );
    expect(await screen.findByText('Shared · bob@acme.example')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Acme Files' }));
    expect(menuItems()).toEqual(['Details']);
  });

  it('stands as their account, marked shared, with Reconnect / Disconnect / Unshare', async () => {
    const mine = connection({ visibility: 'shared' });
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([mine])),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Acme Files' }));
    expect(menuItems()).toEqual([
      'Details',
      'Reconnect',
      'Disconnect',
      'Sub-services',
      'Unshare',
      'Client credentials…',
    ]);
    const row = within(screen.getByRole('row', { name: /Acme Files/ }));
    expect(row.getByText('alice@acme.example')).toBeInTheDocument();
    expect(row.getByText('Shared')).toBeInTheDocument();
    expect(row.getByText('—')).toBeInTheDocument();
  });

  it('offers its owner no Unshare once they are no administrator', async () => {
    renderPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi
          .fn()
          .mockResolvedValue(connectionsAnswer([connection({ visibility: 'shared' })])),
      },
      { admin: false },
    );
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Actions for Acme Files',
      }),
    );
    expect(menuItems()).toEqual(['Details', 'Reconnect', 'Disconnect']);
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
      await screen.findByRole('button', {
        name: 'Actions for Acme Files',
      }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unshare' }));
    await waitFor(() => {
      expect(unshareConnection).toHaveBeenCalledWith('conn-1');
    });
  });
  it('reads "Unsharing…" on its trigger while the unshare is in flight', async () => {
    const unshare = deferred<unknown>();
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi
        .fn()
        .mockResolvedValue(connectionsAnswer([connection({ visibility: 'shared' })])),
      unshareConnection: vi.fn().mockReturnValue(unshare.promise),
    });
    const trigger = await screen.findByRole('button', { name: 'Actions for Acme Files' });
    const status = triggerStatus(trigger);
    expect(status).toBeEmptyDOMElement();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unshare' }));
    await screen.findByRole('button', { name: 'Unsharing…' });
    expectTriggerInFlight(connectorsTable(), 'Unsharing…');
    expect(triggerStatus(trigger)).toBe(status);
    expect(status).toHaveTextContent(/^Unsharing…$/);
    await act(async () => {
      unshare.resolve({ name: 'conn-1', shared_with: null, visibility: 'private' });
      await unshare.promise;
    });
    expect(
      await screen.findByRole('button', { name: 'Actions for Acme Files' }),
    ).not.toHaveAttribute('aria-disabled');
  });
});

describe('Share with everyone', () => {
  async function openShare(): Promise<void> {
    fireEvent.click(
      await screen.findByRole('button', {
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
    const dialog = await screen.findByRole('dialog', { name: 'Replace the shared account?' });
    expect(
      within(dialog).getByText(
        'This replaces the shared account bob@acme.example, owned by Alice: it is revoked, and its owner reads why on their Connectors screen. Everyone without their own account switches to yours.',
      ),
    ).toBeInTheDocument();
    expect(shareConnection).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share and replace' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('conn-1');
    });
  });

  it('reads "Sharing…" on its trigger while a share with no dialog is in flight, other rows at rest', async () => {
    const share = deferred<unknown>();
    const other = connector({ id: 'beta_docs', display_name: 'Beta Docs' });
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector(), other])),
      listConnections: vi
        .fn()
        .mockResolvedValue(
          connectionsAnswer([
            connection(),
            connection({ connection_id: 'conn-2', connector_id: 'beta_docs' }),
          ]),
        ),
      shareConnection: vi.fn().mockReturnValue(share.promise),
    });
    const trigger = await screen.findByRole('button', { name: 'Actions for Acme Files' });
    const status = triggerStatus(trigger);
    expect(status).toBeEmptyDOMElement();
    await openShare();
    await screen.findByRole('button', { name: 'Sharing…' });
    expectTriggerInFlight(connectorsTable(), 'Sharing…');
    expect(triggerStatus(trigger)).toBe(status);
    expect(status).toHaveTextContent(/^Sharing…$/);
    const rest = screen.getByRole('button', { name: 'Actions for Beta Docs' });
    expect(rest).not.toHaveAttribute('aria-disabled');
    expect(triggerStatus(rest)).toBeEmptyDOMElement();
    fireEvent.click(rest);
    expect(menuItems()).toEqual([
      'Details',
      'Reconnect',
      'Disconnect',
      'Sub-services',
      'Share with everyone',
      'Client credentials…',
    ]);
    await act(async () => {
      share.resolve({ name: 'conn-1', shared_with: '*', visibility: 'shared' });
      await share.promise;
    });
    expect(
      await screen.findByRole('button', { name: 'Actions for Acme Files' }),
    ).not.toHaveAttribute('aria-disabled');
  });

  it('keeps "Sharing…" on each row whose share is in flight while another row shares', async () => {
    const shareConnection = vi
      .fn()
      .mockReturnValueOnce(deferred<unknown>().promise)
      .mockReturnValueOnce(deferred<unknown>().promise);
    const other = connector({ id: 'beta_docs', display_name: 'Beta Docs' });
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector(), other])),
      listConnections: vi
        .fn()
        .mockResolvedValue(
          connectionsAnswer([
            connection(),
            connection({ connection_id: 'conn-2', connector_id: 'beta_docs' }),
          ]),
        ),
      shareConnection,
    });
    await openShare();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Beta Docs' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share with everyone' }));
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Sharing…' })).toHaveLength(2);
    });
    expect(shareConnection.mock.calls).toEqual([['conn-1'], ['conn-2']]);
  });

  it('reads "Sharing…" in its dialog, never on the trigger, while a replacing share is in flight', async () => {
    const share = deferred<unknown>();
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), theirs])),
      shareConnection: vi.fn().mockReturnValue(share.promise),
    });
    await openShare();
    const dialog = await screen.findByRole('dialog', { name: 'Replace the shared account?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share and replace' }));
    expect(await within(dialog).findByRole('button', { name: 'Sharing…' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Actions for Acme Files', hidden: true }),
    ).not.toHaveAttribute('aria-disabled');
  });

  it('is offered to an administrator alone', async () => {
    renderPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
      },
      { admin: false },
    );
    const trigger = await screen.findByRole('button', {
      name: 'Actions for Acme Files',
    });
    fireEvent.click(trigger);
    expect(screen.queryByRole('menuitem', { name: 'Share with everyone' })).not.toBeInTheDocument();
  });
});

describe("a service's Connect", () => {
  it('opens Reconnect over the record that holds the slot, never a record beside it', async () => {
    const beside = connection({ connection_id: 'beside', holds_slot: false, state: 'revoked' });
    const holder = connection({ connection_id: 'holder', holds_slot: true, state: 'expired' });
    const reconnectConnection = vi
      .fn()
      .mockResolvedValue({ authorize_url: 'https://login.acme.example/a', flow_id: 'f' });
    vi.spyOn(window, 'open').mockReturnValue({ closed: false, close: vi.fn() } as never);
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([beside, holder])),
      reconnectConnection,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Reconnect Acme Files' }));
    expect(screen.getByRole('dialog', { name: 'Reconnect Acme Files' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(reconnectConnection).toHaveBeenCalledWith('holder', { way: 'oauth' });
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
  /** The heading of the connector's page the connect page stands on; a dialog may hide it. */
  const findConnectorPage = () =>
    screen.findByRole('heading', { level: 1, name: 'Acme Files', hidden: true });

  it('opens the dialog for its connector and ends in the line the answer says', async () => {
    const form = keyConnector();
    const startConnect = vi.fn().mockResolvedValue({
      ...connection({ way: 'key', kind: 'form' }),
      ask_held: null,
      ask_closed: 'Interaction already answered',
      ask: 'ask-9',
      ask_confirm: null,
    });
    const { nav } = renderPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([form])),
        startConnect,
      },
      { search: { connector: 'acme_files', connect: 1, ask: 'ask-9' } },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(within(dialog).getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledWith({
        connector_id: 'acme_files',
        way: 'key',
        fields: { key: 'k' },
        ask: 'ask-9',
      });
    });
    expect(
      await screen.findByText(
        'Connected. The question this answered is no longer open: Interaction already answered.',
      ),
    ).toBeInTheDocument();
    expect(nav.navigate).toHaveBeenCalledWith(
      'connectors',
      { connector: 'acme_files' },
      { replace: true },
    );
  });

  it.each([
    ["is left for its connector's page, replaced, where the person is still on it", false],
    ['moves no one where the page was left', true],
  ] as const)('when a sign-in returning to it completes, %s', async (_shape, left) => {
    stashSignIn('/connectors?connector=acme_files&connect=1', 'acme_files', null);
    returnSignIn('connector=acme_files&connect=1');
    const completed = deferred<unknown>();
    const { nav, unmount } = renderPage(
      {
        completeOAuth: vi.fn().mockReturnValue(completed.promise),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      },
      { search: { connector: 'acme_files', connect: 1 } },
    );
    await findConnectorPage();
    if (left) unmount();
    await act(async () => {
      completed.resolve(signedIn('c1'));
      await completed.promise;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(vi.mocked(nav.navigate).mock.calls).toEqual(
      left ? [] : [['connectors', { connector: 'acme_files' }, { replace: true }]],
    );
  });

  it('says so, and opens no dialog, where its connector is not in reach', async () => {
    renderPage({}, { search: { connector: 'nowhere', connect: 1 } });
    expect(
      await screen.findByText('This connector is not yours or does not exist.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['loading', () => vi.fn(() => new Promise<never>(() => undefined))],
    ['failed', () => vi.fn().mockRejectedValue(new ApiError('connector down', 500))],
  ] as const)(
    'opens no dialog while the read of its connector is %s',
    async (_state, getConnector) => {
      renderPage(
        { getConnector: getConnector() },
        { search: { connector: 'acme_files', connect: 1 } },
      );
      await readsDelivered();
      expect(screen.getByRole('link', { name: 'Connectors' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    },
  );

  it.each([
    ['fails', { kind: 'failed', reason: 'denied' }, 'Sign-in failed', 'denied'],
    [
      'is cancelled',
      { kind: 'cancelled', message: 'Sign-in cancelled.' },
      'Sign-in cancelled.',
      'Sign-in cancelled.',
    ],
  ] as const)(
    'holds its dialog while a sign-in returning to it completes, and opens it naming the ask and carrying the notice where the sign-in %s; a retry that connects leaves none of it',
    async (_name, outcome, title, message) => {
      stashSignIn('/connectors?connector=acme_files&connect=1&ask=ask-9', 'acme_files', 'ask-9');
      returnSignIn('connector=acme_files&connect=1&ask=ask-9');
      const form = keyConnector();
      const completion = deferred<unknown>();
      const startConnect = vi.fn().mockResolvedValue({
        ...connection({ way: 'key', kind: 'form' }),
        ask_held: null,
        ask_closed: null,
        ask: 'ask-9',
        ask_confirm: null,
      });
      const listConnectors = vi.fn().mockResolvedValue(connectorsAnswer([form]));
      renderPage(
        {
          completeOAuth: vi.fn().mockReturnValue(completion.promise),
          listConnectors,
          startConnect,
        },
        { search: { connector: 'acme_files', connect: 1, ask: 'ask-9' } },
      );
      expect(await findConnectorPage()).toBeInTheDocument();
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
      fireEvent.change(within(dialog).getByLabelText('Key'), { target: { value: 'k' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
      await waitFor(() => {
        expect(startConnect).toHaveBeenCalledWith({
          connector_id: 'acme_files',
          way: 'key',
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
    stashSignIn('/connectors?connector=acme_files&connect=1', 'acme_files', null);
    returnSignIn('connector=acme_files&connect=1');
    const { nav } = renderPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
      },
      { search: { connector: 'acme_files', connect: 1 } },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    await cancelDialog(dialog);
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(nav.navigate).toHaveBeenCalledWith(
      'connectors',
      { connector: 'acme_files' },
      { replace: true },
    );
  });

  it('after a sign-in returning to it fails, ends the notice on its Dismiss and keeps the dialog', async () => {
    stashSignIn('/connectors?connector=acme_files&connect=1', 'acme_files', null);
    returnSignIn('connector=acme_files&connect=1');
    renderPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
      },
      { search: { connector: 'acme_files', connect: 1 } },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dismiss notice' }));
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
  });

  it("after a sign-in returning to it fails, ends the notice at the dialog's form Connect, while it runs and after it fails", async () => {
    stashSignIn('/connectors?connector=acme_files&connect=1', 'acme_files', null);
    returnSignIn('connector=acme_files&connect=1');
    const start = deferred<unknown>();
    renderPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
        startConnect: vi.fn().mockReturnValue(start.promise),
      },
      { search: { connector: 'acme_files', connect: 1 } },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    expect(within(dialog).getByText('Sign-in failed')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    expect(await within(dialog).findByRole('button', { name: 'Connecting…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    start.reject(new Error('key refused'));
    expect(await within(dialog).findByText(/key refused/)).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(screen.queryByText('denied')).not.toBeInTheDocument();
  });

  it("after a sign-in returning to it fails, ends the notice at the dialog's Continue whose start request fails", async () => {
    stashSignIn('/connectors?connector=acme_files&connect=1', 'acme_files', null);
    returnSignIn('connector=acme_files&connect=1');
    renderPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        startConnect: vi.fn().mockRejectedValue(new Error('start refused')),
      },
      { search: { connector: 'acme_files', connect: 1 } },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    expect(within(dialog).getByText('Sign-in failed')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    expect(await within(dialog).findByText(/start refused/)).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(screen.queryByText('denied')).not.toBeInTheDocument();
  });

  it.each([
    ['the completion settles after the reads', 'completion-last'],
    ['the completion settles before the reads', 'reads-last'],
    ['the redirect stash cannot be read', 'stash-unreadable'],
  ] as const)(
    'shows the failure of a sign-in returning to it on the page until its dialog opens, then inside the dialog alone, where %s',
    async (_name, order) => {
      returnSignIn('connector=acme_files&connect=1');
      const title = order === 'stash-unreadable' ? 'Something went wrong' : 'Sign-in failed';
      if (order === 'stash-unreadable') {
        window.sessionStorage.setItem(OAUTH_REDIRECT_STORAGE_KEY, 'not json');
      } else {
        stashSignIn('/connectors?connector=acme_files&connect=1', 'acme_files', null);
      }
      const completion = deferred<unknown>();
      const reads = deferred<unknown>();
      const listConnectors = vi
        .fn()
        .mockReturnValue(
          order === 'reads-last' ? reads.promise : Promise.resolve(connectorsAnswer([connector()])),
        );
      const watch = watchNoticeSeats(title);
      renderPage(
        { completeOAuth: vi.fn().mockReturnValue(completion.promise), listConnectors },
        { search: { connector: 'acme_files', connect: 1 } },
      );
      expect(await screen.findByRole('link', { name: 'Connectors' })).toBeInTheDocument();
      await waitFor(() => {
        expect(listConnectors).toHaveBeenCalled();
      });
      if (order === 'completion-last') {
        expect(await screen.findAllByRole('button', { name: 'Connect' })).not.toHaveLength(0);
      }
      await act(async () => {
        completion.resolve({ kind: 'failed', reason: 'denied' });
        await completion.promise;
      });
      if (order === 'reads-last') {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        reads.resolve(connectorsAnswer([connector()]));
      }
      const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
      expect(dialog).toContainElement(exposedNotice(title));
      expect(screen.getAllByText(title)).toHaveLength(1);
      const seats = watch.stop();
      expect(seats).toContain('dialog');
      expect(seats.slice(seats.indexOf('dialog'))).not.toContain('page');
    },
  );

  it('says so where a sign-in returning to it fails and its connector is not in reach, its notice above', async () => {
    returnSignIn('connector=nowhere&connect=1');
    renderPage({ completeOAuth: signInFailed() }, { search: { connector: 'nowhere', connect: 1 } });
    const line = await screen.findByText('This connector is not yours or does not exist.');
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    expect(follows(notice, line)).toBe(true);
  });

  it('leaves the failure of a sign-in returning to it on the page where its connector cannot be read', async () => {
    returnSignIn('connector=acme_files&connect=1');
    renderPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockRejectedValue(new Error('services unreadable')),
      },
      { search: { connector: 'acme_files', connect: 1 } },
    );
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    expect(follows(screen.getByRole('link', { name: 'Connectors' }), notice)).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  describe('left for the list before its services are read, after a sign-in returning to it failed', () => {
    const other = connector({ id: 'other', display_name: 'Other' });

    /** The routed connect page left for the list once the failed sign-in settled, its services read after. */
    async function leaveBeforeTheReads() {
      stashSignIn('/connectors?connector=acme_files&connect=1', 'acme_files', null);
      returnSignIn('connector=acme_files&connect=1');
      const completion = deferred<unknown>();
      const reads = deferred<unknown>();
      const page = renderRoutedPage(
        {
          completeOAuth: vi.fn().mockReturnValue(completion.promise),
          listConnectors: vi.fn().mockReturnValue(reads.promise),
        },
        { connector: 'acme_files', connect: 1 },
      );
      await act(async () => {
        completion.resolve({ kind: 'failed', reason: 'denied' });
        await completion.promise;
      });
      page.visit({});
      await act(async () => {
        reads.resolve(connectorsAnswer([connector(), other]));
        await reads.promise;
      });
      return page;
    }

    it('leaves the notice with the page', async () => {
      await leaveBeforeTheReads();
      expect(await screen.findByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
      expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    });

    it.each([
      ['another connector', 'other', 'Connect Other'],
      ['the same connector', 'acme_files', 'Connect Acme Files'],
    ])('opens the connect page of %s without the notice', async (_name, id, title) => {
      const { visit } = await leaveBeforeTheReads();
      await screen.findByRole('button', { name: 'Connect Acme Files' });
      visit({ connector: id, connect: 1 });
      expect(await screen.findByRole('dialog', { name: title })).toBeInTheDocument();
      expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    });
  });

  it('opens with no notice after a sign-in that returned to the list failed', async () => {
    returnSignIn();
    const { visit } = renderRoutedPage({
      completeOAuth: signInFailed(),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    await waitFor(() => exposedNotice('Sign-in failed'));
    visit({ connector: 'acme_files', connect: 1 });
    expect(await screen.findByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  describe('a second connect page on the same mount', () => {
    const other = connector({ id: 'other', display_name: 'Other' });
    const bothServices = () => vi.fn().mockResolvedValue(connectorsAnswer([keyConnector(), other]));

    /** The routed connect page for Acme Files, its dialog cancelled, which leaves for its connector's page. */
    async function cancelFirstConnectPage() {
      const page = renderRoutedPage(
        { listConnectors: bothServices() },
        { connector: 'acme_files', connect: 1 },
      );
      const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
      await cancelDialog(dialog);
      return page;
    }

    it("opens another connector's dialog after the first's was cancelled", async () => {
      const { visit } = await cancelFirstConnectPage();
      visit({ connector: 'other', connect: 1 });
      expect(await screen.findByRole('dialog', { name: 'Connect Other' })).toBeInTheDocument();
    });

    it("opens the same connector's dialog again after it was cancelled", async () => {
      const { visit } = await cancelFirstConnectPage();
      visit({ connector: 'acme_files', connect: 1 });
      expect(await screen.findByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
    });

    it('opens its dialog after a sign-in returning to the first connected and left it', async () => {
      stashSignIn('/connectors?connector=acme_files&connect=1', 'acme_files', null);
      returnSignIn('connector=acme_files&connect=1');
      const { visit } = renderRoutedPage(
        {
          completeOAuth: vi.fn().mockResolvedValue(signedIn('c1')),
          listConnectors: bothServices(),
        },
        { connector: 'acme_files', connect: 1 },
      );
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      visit({ connector: 'other', connect: 1 });
      expect(await screen.findByRole('dialog', { name: 'Connect Other' })).toBeInTheDocument();
    });
  });

  it("is left for its connector's page where the share a sign-in returning to it owes fails, the share's failure under the header", async () => {
    stashOwedShare('/connectors?connector=acme_files&connect=1', 'acme_files', null);
    returnSignIn('connector=acme_files&connect=1');
    const { visit } = renderRoutedPage(
      {
        completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
        shareConnection: vi.fn().mockRejectedValue(new Error('share refused')),
        listConnectors: vi
          .fn()
          .mockResolvedValue(
            connectorsAnswer([keyConnector(), connector({ id: 'other', display_name: 'Other' })]),
          ),
      },
      { connector: 'acme_files', connect: 1 },
    );
    const failure = await screen.findByText(/share refused/);
    expect(follows(screen.getByRole('link', { name: 'Connectors' }), failure)).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    visit({ connector: 'other', connect: 1 });
    expect(await screen.findByRole('dialog', { name: 'Connect Other' })).toBeInTheDocument();
  });

  it('holds its dialog while the share a sign-in returning to it owes runs, and opens none once it went through', async () => {
    stashOwedShare('/connectors?connector=acme_files&connect=1', 'acme_files', null);
    returnSignIn('connector=acme_files&connect=1');
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    renderRoutedPage(
      {
        completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
        shareConnection,
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
      },
      { connector: 'acme_files', connect: 1 },
    );
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('c-new');
    });
    expect(await screen.findByText('You have no account for Acme Files.')).toBeInTheDocument();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await act(async () => {
      share.resolve({ name: 'c-new', shared_with: '*', visibility: 'shared' });
      await share.promise;
    });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('a sign-in no page awaits', () => {
  it('is completed on arrival and shows its line', async () => {
    returnSignIn();
    const completeOAuth = vi
      .fn()
      .mockResolvedValue({ ...signedIn('c1'), ask_held: 'Pick the number to bind' });
    renderPage({ completeOAuth });
    expect(
      await screen.findByText(
        "Connected. Your session's question is still open: Pick the number to bind.",
      ),
    ).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledWith('st', 'cd', undefined, undefined, undefined);
  });

  it("says the session continues where its answer names the session's question", async () => {
    returnSignIn();
    renderPage({ completeOAuth: vi.fn().mockResolvedValue(signedIn('c1', 'ask-9')) });
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
  });

  it('shows its line on the connection detail it returns to', async () => {
    returnSignIn('connector=acme_files');
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-1'));
    renderPage(
      {
        completeOAuth,
        getConnection: vi.fn().mockResolvedValue(connection()),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      },
      { search: { connector: 'acme_files' } },
    );
    expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
  });

  it('shows its connection on the list it returns to, completed before the first read answered', async () => {
    let items: ConnectionView[] = [];
    const { read: listConnections, release } = firstAnswerHeld(() => connectionsAnswer(items));
    const exchanged = deferred<undefined>();
    returnSignIn();
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections,
      completeOAuth: vi.fn(async () => {
        await exchanged.promise;
        items = [connection()];
        return signedIn('conn-1');
      }),
    });
    await waitFor(() => {
      expect(listConnections).toHaveBeenCalledTimes(1);
    });
    exchanged.resolve(undefined);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    await release();
    expect(screen.getByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
    expect(screen.getByText('alice@acme.example')).toBeInTheDocument();
    expect(listConnections).toHaveBeenCalledTimes(2);
  });

  it('says under the header that the share it owes failed', async () => {
    stashOwedShare('/connectors', 'acme_files', null);
    returnSignIn();
    renderPage({
      completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
      shareConnection: vi.fn().mockRejectedValue(new Error('share refused')),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    const failure = await screen.findByText(/share refused/);
    expect(follows(screen.getByRole('heading', { name: 'Connectors' }), failure)).toBe(true);
  });
});

describe('the line a finished act leaves', () => {
  const disconnected = (outcome: 'revoked' | 'failed') =>
    vi.fn().mockResolvedValue({
      connection_id: 'conn-1',
      vendor_revocation: outcome,
      vendor_status: outcome === 'failed' ? 500 : 200,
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
    returnSignIn();
    const failing = connection({ connection_id: 'conn-2', state: 'error', state_text: 'boom' });
    renderRoutedPage({
      completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([failing])),
      getConnection: byId(failing),
    });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('link', { name: 'Acme Files' }));
    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  /** Opens the detail of the one connection listed, and waits until it is drawn. */
  async function openItsDetail(): Promise<void> {
    fireEvent.click(await screen.findByRole('link', { name: 'Acme Files' }));
    expect(await screen.findByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
  }

  it('of a sign-in that failed to a connector not in reach is gone once the person left for the list: its connect page visited again does not say it', async () => {
    returnSignIn('connector=nowhere&connect=1');
    const { visit } = renderRoutedPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      },
      { connector: 'nowhere', connect: 1 },
    );
    await waitFor(() => exposedNotice('Sign-in failed'));
    fireEvent.click(screen.getByRole('link', { name: 'Connectors' }));
    expect(await screen.findByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    visit({ connector: 'nowhere', connect: 1 });
    expect(
      await screen.findByText('This connector is not yours or does not exist.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  it("of a sign-in that failed on the list is gone once a detail was opened: its connector's connect page opens its dialog without it", async () => {
    stashSignIn('/connectors', 'acme_files', null);
    returnSignIn();
    const { visit } = renderRoutedPage({
      completeOAuth: signInFailed(),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
      getConnection: byId(connection()),
    });
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    expect(follows(screen.getByRole('heading', { name: 'Connectors' }), notice)).toBe(true);
    await openItsDetail();
    visit({});
    expect(await screen.findByRole('heading', { name: 'Connectors' })).toBeInTheDocument();
    visit({ connector: 'acme_files', connect: 1 });
    expect(await screen.findByRole('dialog', { name: 'Reconnect Acme Files' })).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  it('of a connect ends as a sign-in returning to the list makes its connection, before the share that sign-in owes', async () => {
    stashOwedShare('/connectors', 'acme_files', null);
    returnSignIn();
    const completion = deferred<unknown>();
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    const other = { ...keyConnector(), id: 'other', display_name: 'Other' };
    renderRoutedPage({
      completeOAuth: vi.fn().mockReturnValue(completion.promise),
      shareConnection,
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector(), other])),
      startConnect: vi.fn().mockResolvedValue({
        ...connection({ connection_id: 'c-other', connector_id: 'other', way: 'key' }),
        ask_held: null,
        ask_closed: null,
        ask: null,
        ask_confirm: null,
      }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Other' }));
    const dialog = await screen.findByRole('dialog', { name: 'Connect Other' });
    fireEvent.change(within(dialog).getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    await act(async () => {
      completion.resolve(signedIn('c-new'));
      await completion.promise;
    });
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledExactlyOnceWith('c-new');
    });
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
    await act(async () => {
      share.resolve({ name: 'c-new', shared_with: '*', visibility: 'shared' });
      await share.promise;
    });
    expect(await screen.findAllByText('Connected.')).toHaveLength(1);
  });

  it('of a reconnect on the detail is gone once a disconnect there goes through', async () => {
    returnSignIn('connector=acme_files');
    const deleteConnection = disconnected('revoked');
    renderRoutedPage(
      {
        completeOAuth: vi.fn().mockResolvedValue(signedIn('conn-1')),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn(() =>
          Promise.resolve(
            connectionsAnswer(deleteConnection.mock.calls.length > 0 ? [] : [connection()]),
          ),
        ),
        getConnection: byId(connection()),
        deleteConnection,
      },
      { connector: 'acme_files' },
    );
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    await confirmDisconnect();
    expect(await screen.findByText('You have no account for Acme Files.')).toBeInTheDocument();
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  it("of a disconnect cancelled, then left for the list, then refused shows the failure under the list's header", async () => {
    const refusal = deferred<never>();
    renderRoutedPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
        deleteConnection: vi.fn(() => refusal.promise),
      },
      { connector: 'acme_files' },
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    await confirmDisconnect();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Connectors' }));
    expect(await screen.findByRole('heading', { name: 'Connectors' })).toBeInTheDocument();

    refusal.reject(new ApiError('the vendor is unreachable', 503));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not disconnect Acme Files: the vendor is unreachable',
    );
    fireEvent.click(await screen.findByRole('link', { name: 'Acme Files' }));
    expect(await screen.findByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('of a disconnect the vendor did not revoke is gone from the list the person leaves for', async () => {
    renderRoutedPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
        deleteConnection: disconnected('failed'),
      },
      { connector: 'acme_files' },
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    await confirmDisconnect();
    expect(await screen.findByText(VENDOR_GRANT_LIVE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Connectors' }));
    expect(await screen.findByRole('heading', { name: 'Connectors' })).toBeInTheDocument();
    expect(screen.queryByText(VENDOR_GRANT_LIVE)).not.toBeInTheDocument();
  });

  it('of a sign-in owing a share lands on the detail the person is on when the share finishes, gone on return to the list', async () => {
    stashOwedShare('/connectors', 'acme_files', null);
    returnSignIn();
    const failing = connection({ connection_id: 'conn-2', state: 'error', state_text: 'boom' });
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    const listConnections = vi.fn().mockResolvedValue(connectionsAnswer([failing]));
    renderRoutedPage({
      completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
      shareConnection,
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections,
      getConnection: byId(failing),
    });
    fireEvent.click(await screen.findByRole('link', { name: 'Acme Files' }));
    expect(await screen.findByText('boom')).toBeInTheDocument();
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('c-new');
    });
    share.resolve({ name: 'c-new', shared_with: '*', visibility: 'shared' });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.getByText('boom')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Connectors' }));
    expect(await screen.findByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  it("of a connect page's sign-in finishing after the person left it for its connector's page leaves them there, its line there", async () => {
    returnSignIn('connector=acme_files&connect=1');
    const other = connection({ connection_id: 'conn-2' });
    const completion = deferred<unknown>();
    const listConnections = vi.fn().mockResolvedValue(connectionsAnswer([other]));
    const { visit } = renderRoutedPage(
      {
        completeOAuth: vi.fn().mockReturnValue(completion.promise),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections,
        getConnection: byId(other),
      },
      { connector: 'acme_files', connect: 1 },
    );
    visit({ connector: 'acme_files' });
    expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    const listed = listConnections.mock.calls.length;
    completion.resolve(signedIn('c-new'));
    await waitFor(() => {
      expect(listConnections.mock.calls.length).toBeGreaterThan(listed);
    });
    expect(screen.getByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Connectors' }));
    expect(await screen.findByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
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
        ask: null,
        ask_confirm: null,
      }),
    });
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    expect(follows(screen.getByRole('heading', { name: 'Connectors' }), notice)).toBe(true);
    expect(within(notice).getByText('denied')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
    const dialog = screen.getByRole('dialog', { name: 'Connect Acme Files' });
    expect(within(dialog).queryByText('Sign-in failed')).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  it('of a refused connect is replaced by the line of the connect that succeeds after it', async () => {
    const refused = deferred<never>();
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
      startConnect: vi
        .fn()
        .mockReturnValueOnce(refused.promise)
        .mockResolvedValue({
          ...connection({ way: 'key', kind: 'form' }),
          ask_held: null,
          ask_closed: null,
          ask: null,
          ask_confirm: null,
        }),
    });
    const connect = async (): Promise<HTMLElement> => {
      fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
      const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
      fireEvent.change(within(dialog).getByLabelText('Key'), { target: { value: 'k' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
      return dialog;
    };
    await cancelDialog(await connect());
    refused.reject(new Error('the store is away'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not connect Acme Files: the store is away',
    );
    await connect();
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/the store is away/)).not.toBeInTheDocument();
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
    fireEvent.click(await screen.findByRole('link', { name: 'Acme Files' }));
    expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  it('of a reconnect that ended without a connection stands on the detail it returned to, never on the list it leaves for', async () => {
    returnSignIn('connector=acme_files');
    renderRoutedPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        getConnection: byId(connection()),
      },
      { connector: 'acme_files' },
    );
    expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    expect(follows(screen.getByRole('link', { name: 'Connectors' }), notice)).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Connectors' }));
    expect(await screen.findByRole('heading', { name: 'Connectors' })).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  describe('of a sign-in whose owed share failed', () => {
    /** The URL and the redirect stash of a sign-in returning to the list, owing a share. */
    function returnOwingShare(): void {
      stashOwedShare('/connectors', 'acme_files', null);
      returnSignIn();
    }

    it("stands under the list's header, and is gone on a detail opened after it and on the list after that", async () => {
      returnOwingShare();
      renderRoutedPage({
        completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
        shareConnection: vi.fn().mockRejectedValue(new Error('share refused')),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
        getConnection: byId(connection()),
      });
      const failure = await screen.findByText(/share refused/);
      expect(follows(screen.getByRole('heading', { name: 'Connectors' }), failure)).toBe(true);
      fireEvent.click(await screen.findByRole('link', { name: 'Acme Files' }));
      expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
      expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('link', { name: 'Connectors' }));
      expect(await screen.findByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
      expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
    });

    it('is replaced by the line of a connect finished on the list after it', async () => {
      returnOwingShare();
      renderPage({
        completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
        shareConnection: vi.fn().mockRejectedValue(new Error('share refused')),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
        startConnect: vi.fn().mockResolvedValue({
          ...connection({ way: 'key', kind: 'form' }),
          ask_held: null,
          ask_closed: null,
          ask: null,
          ask_confirm: null,
        }),
      });
      expect(await screen.findByText(/share refused/)).toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
      const dialog = screen.getByRole('dialog', { name: 'Connect Acme Files' });
      fireEvent.change(within(dialog).getByLabelText('Key'), { target: { value: 'k' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
    });
  });

  describe("of a row's share or unshare", () => {
    const shared = { name: 'conn-1', shared_with: '*', visibility: 'shared' };
    const unshared = { name: 'conn-1', shared_with: null, visibility: 'private' };

    /** Opens the row menu of the caller's connection and picks `item`. */
    async function pickRowAct(item: string): Promise<void> {
      fireEvent.click(await screen.findByRole('button', { name: 'Actions for Acme Files' }));
      fireEvent.click(screen.getByRole('menuitem', { name: item }));
    }

    it.each([
      ['share', 'Share with everyone', connection()],
      ['unshare', 'Unshare', connection({ visibility: 'shared' })],
    ] as const)(
      'that goes through, the %s, ends the line standing before it',
      async (scope, item, record) => {
        returnSignIn();
        const write = vi.fn().mockResolvedValue(scope === 'share' ? shared : unshared);
        const listConnections = vi.fn().mockResolvedValue(connectionsAnswer([record]));
        renderPage({
          completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
          [scope === 'share' ? 'shareConnection' : 'unshareConnection']: write,
          listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
          listConnections,
        });
        expect(await screen.findByText('Connected.')).toBeInTheDocument();
        await pickRowAct(item);
        await waitFor(() => {
          expect(write).toHaveBeenCalledWith('conn-1');
        });
        await waitFor(() => {
          expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
        });
      },
    );

    it.each([
      ['share', 'Share with everyone', connection()],
      ['unshare', 'Unshare', connection({ visibility: 'shared' })],
    ] as const)(
      "that the server refused, the %s, stands under the list's header named by that write in place of the line before it, and is gone on a detail opened after it and on the list after that",
      async (scope, item, record) => {
        returnSignIn();
        renderRoutedPage({
          completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
          [scope === 'share' ? 'shareConnection' : 'unshareConnection']: vi
            .fn()
            .mockRejectedValue(REFUSED),
          failedReplyRoll: stoppedRoll,
          listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
          listConnections: vi.fn().mockResolvedValue(connectionsAnswer([record])),
          getConnection: byId(record),
        });
        expect(await screen.findByText('Connected.')).toBeInTheDocument();
        await pickRowAct(item);
        const failure = await screen.findByText(/share refused/);
        expect(follows(screen.getByRole('heading', { name: 'Connectors' }), failure)).toBe(true);
        expect(follows(failure, connectorsTable())).toBe(true);
        expect(
          screen.getByRole('region', { name: `Worker recycle — ${scope}` }),
        ).toBeInTheDocument();
        expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
        fireEvent.click(await screen.findByRole('link', { name: 'Acme Files' }));
        expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
        expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('link', { name: 'Connectors' }));
        expect(await screen.findByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
        expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
      },
    );

    it.each([
      ['share', 'Share with everyone', 'Sharing…', connection()],
      ['unshare', 'Unshare', 'Unsharing…', connection({ visibility: 'shared' })],
    ] as const)(
      'that the server refused, the %s, returns its trigger to rest',
      async (scope, item, word, record) => {
        const write = deferred<unknown>();
        renderPage({
          [scope === 'share' ? 'shareConnection' : 'unshareConnection']: vi
            .fn()
            .mockReturnValue(write.promise),
          listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
          listConnections: vi.fn().mockResolvedValue(connectionsAnswer([record])),
        });
        const status = triggerStatus(
          await screen.findByRole('button', { name: 'Actions for Acme Files' }),
        );
        await pickRowAct(item);
        await screen.findByRole('button', { name: word });
        expectTriggerInFlight(connectorsTable(), word);
        await act(async () => {
          write.reject(REFUSED);
          await write.promise.catch(() => undefined);
        });
        expect(await screen.findByText(/share refused/)).toBeInTheDocument();
        const trigger = screen.getByRole('button', { name: 'Actions for Acme Files' });
        expect(trigger).not.toHaveAttribute('aria-disabled');
        expect(screen.queryByRole('button', { name: word })).not.toBeInTheDocument();
        expect(triggerStatus(trigger)).toBe(status);
        expect(status).toBeEmptyDOMElement();
        fireEvent.click(trigger);
        expect(screen.getByRole('menuitem', { name: item })).toBeInTheDocument();
      },
    );

    it('that the server refused while a detail was open lands on that detail, gone on return to the list', async () => {
      const share = deferred<unknown>();
      renderRoutedPage({
        shareConnection: vi.fn().mockReturnValue(share.promise),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
        getConnection: byId(connection()),
      });
      await pickRowAct('Share with everyone');
      fireEvent.click(await screen.findByRole('link', { name: 'Acme Files' }));
      expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
      await act(async () => {
        share.reject(REFUSED);
        await share.promise.catch(() => undefined);
      });
      expect(
        await screen.findByText(/^Could not share Acme Files: .*share refused/),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('link', { name: 'Connectors' }));
      expect(await screen.findByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
      expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
    });

    it('that the server refused is replaced by the line of a connect finished on the list after it', async () => {
      const other = connector({ id: 'other', display_name: 'Other' });
      renderPage({
        shareConnection: vi.fn().mockRejectedValue(REFUSED),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector(), other])),
        listConnections: vi
          .fn()
          .mockResolvedValue(connectionsAnswer([connection({ connector_id: 'other' })])),
        startConnect: vi.fn().mockResolvedValue({
          ...connection({ way: 'key', kind: 'form', connection_id: 'conn-2' }),
          ask_held: null,
          ask_closed: null,
          ask: null,
          ask_confirm: null,
        }),
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Actions for Other' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Share with everyone' }));
      expect(await screen.findByText(/share refused/)).toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
      const dialog = screen.getByRole('dialog', { name: 'Connect Acme Files' });
      fireEvent.change(within(dialog).getByLabelText('Key'), { target: { value: 'k' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
    });

    it('through the replace dialog: its refusal stands in the dialog alone, Cancel leaves the line before it standing, and a Replace that goes through ends that line', async () => {
      returnSignIn();
      const shareConnection = vi.fn().mockRejectedValueOnce(REFUSED).mockResolvedValue(shared);
      renderPage({
        completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
        shareConnection,
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), theirs])),
      });
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      await pickRowAct('Share with everyone');
      const dialog = await screen.findByRole('dialog', { name: 'Replace the shared account?' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Share and replace' }));
      expect(await within(dialog).findByText(/share refused/)).toBeInTheDocument();
      expect(screen.getAllByText(/share refused/)).toHaveLength(1);
      await cancelDialog(dialog);
      expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
      expect(screen.getByText('Connected.')).toBeInTheDocument();
      await pickRowAct('Share with everyone');
      const again = await screen.findByRole('dialog', { name: 'Replace the shared account?' });
      fireEvent.click(within(again).getByRole('button', { name: 'Share and replace' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(shareConnection).toHaveBeenCalledTimes(2);
      expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
      expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
    });

    it('that the server refused, an unshare, while the replace dialog is open stands on the page, and still stands after Cancel', async () => {
      const unshare = deferred<unknown>();
      const unshareConnection = vi.fn().mockReturnValue(unshare.promise);
      const shareConnection = vi.fn().mockResolvedValue(shared);
      renderPage({
        unshareConnection,
        shareConnection,
        listConnectors: vi
          .fn()
          .mockResolvedValue(
            connectorsAnswer([connector(), connector({ id: 'other', display_name: 'Other' })]),
          ),
        listConnections: vi
          .fn()
          .mockResolvedValue(
            connectionsAnswer([
              connection({ connection_id: 'conn-x', connector_id: 'other', visibility: 'shared' }),
              connection({ connection_id: 'conn-y' }),
              theirs,
            ]),
          ),
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Actions for Other' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Unshare' }));
      await waitFor(() => {
        expect(unshareConnection).toHaveBeenCalledWith('conn-x');
      });
      await pickRowAct('Share with everyone');
      const dialog = await screen.findByRole('dialog', { name: 'Replace the shared account?' });
      await act(async () => {
        unshare.reject(new Error('unshare refused'));
        await unshare.promise.catch(() => undefined);
      });
      const failure = await screen.findByText(/unshare refused/);
      expect(dialog.contains(failure)).toBe(false);
      await cancelDialog(dialog);
      expect(screen.getByText(/unshare refused/)).toBeInTheDocument();
      expect(shareConnection).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['says the grant is still live where the vendor did not revoke it', 'failed', true],
    ['says nothing of the vendor where it revoked the grant', 'revoked', false],
  ] as const)("of the list's Disconnect %s", async (_name, outcome, shown) => {
    const deleteConnection = disconnected(outcome);
    renderRoutedPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
      deleteConnection,
    });
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Actions for Acme Files',
      }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Disconnect' }));
    await confirmDisconnect();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(deleteConnection).toHaveBeenCalledWith('conn-1');
    expect(screen.queryByText(VENDOR_GRANT_LIVE) !== null).toBe(shown);
  });
});

describe("a dialog's act that ends after its Cancel", () => {
  /** Opens the row menu of `service` and picks `item`. */
  async function pickYours(service: string, item: string): Promise<void> {
    fireEvent.click(
      await screen.findByRole('button', {
        name: `Actions for ${service}`,
      }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: item }));
  }

  it('a Replace that goes through leaves the dialog opened after it open', async () => {
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    renderPage({
      shareConnection,
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), theirs])),
    });
    await pickYours('Acme Files', 'Share with everyone');
    const replace = await screen.findByRole('dialog', { name: 'Replace the shared account?' });
    fireEvent.click(within(replace).getByRole('button', { name: 'Share and replace' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('conn-1');
    });
    await cancelDialog(replace);
    await pickYours('Acme Files', 'Disconnect');
    const opened = await screen.findByRole('dialog', { name: 'Disconnect alice@acme.example?' });
    await act(async () => {
      share.resolve({ name: 'conn-1', shared_with: '*', visibility: 'shared' });
      await share.promise;
    });
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('dialog', { name: 'Disconnect alice@acme.example?' })).toBe(opened);
  });

  it('a Disconnect that goes through leaves the dialog opened after it open, and its line', async () => {
    const deleteConnection = deferred<unknown>();
    renderPage({
      deleteConnection: vi.fn().mockReturnValue(deleteConnection.promise),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), theirs])),
    });
    await pickYours('Acme Files', 'Disconnect');
    const confirm = await screen.findByRole('dialog', { name: 'Disconnect alice@acme.example?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    await cancelDialog(confirm);
    await pickYours('Acme Files', 'Share with everyone');
    const opened = await screen.findByRole('dialog', { name: 'Replace the shared account?' });
    await act(async () => {
      deleteConnection.resolve({
        connection_id: 'conn-1',
        vendor_revocation: 'failed',
        vendor_status: 500,
      });
      await deleteConnection.promise;
    });
    expect(await screen.findByText(VENDOR_GRANT_LIVE)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Replace the shared account?' })).toBe(opened);
  });

  it('a Connect that goes through leaves the dialog opened after it open, and its line', async () => {
    const started = deferred<unknown>();
    const other = connector({ id: 'other', display_name: 'Other' });
    renderPage({
      startConnect: vi.fn().mockReturnValue(started.promise),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector(), other])),
      listConnections: vi
        .fn()
        .mockResolvedValue(connectionsAnswer([connection({ connector_id: 'other' })])),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
    const connect = screen.getByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(within(connect).getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(connect).getByRole('button', { name: 'Connect' }));
    await cancelDialog(connect);
    await pickYours('Other', 'Disconnect');
    const opened = await screen.findByRole('dialog', { name: 'Disconnect alice@acme.example?' });
    await act(async () => {
      started.resolve({
        ...connection({ way: 'key', kind: 'form', connection_id: 'conn-2' }),
        ask_held: null,
        ask_closed: null,
        ask: null,
        ask_confirm: null,
      });
      await started.promise;
    });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Disconnect alice@acme.example?' })).toBe(opened);
  });

  it('a Disconnect that goes through after another Disconnect opened leaves that dialog open, and its line', async () => {
    const first = deferred<unknown>();
    const other = connector({ id: 'other', display_name: 'Other' });
    renderPage({
      deleteConnection: vi
        .fn()
        .mockReturnValueOnce(first.promise)
        .mockReturnValue(new Promise(() => undefined)),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector(), other])),
      listConnections: vi
        .fn()
        .mockResolvedValue(
          connectionsAnswer([
            connection(),
            connection({ connection_id: 'conn-2', connector_id: 'other' }),
          ]),
        ),
    });
    await pickYours('Acme Files', 'Disconnect');
    const confirm = await screen.findByRole('dialog', { name: 'Disconnect alice@acme.example?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    await cancelDialog(confirm);
    await pickYours('Other', 'Disconnect');
    const opened = await screen.findByRole('dialog', { name: 'Disconnect alice@acme.example?' });
    await act(async () => {
      first.resolve({
        connection_id: 'conn-1',
        vendor_revocation: 'failed',
        vendor_status: 500,
      });
      await first.promise;
    });
    const line = await screen.findByText(VENDOR_GRANT_LIVE);
    expect(opened.contains(line)).toBe(false);
    expect(follows(screen.getByRole('heading', { name: 'Connectors', hidden: true }), line)).toBe(
      true,
    );
    expect(screen.getByRole('dialog', { name: 'Disconnect alice@acme.example?' })).toBe(opened);
  });

  it("a Disconnect the server refused stands under the list's header, named by the disconnect", async () => {
    const refused = deferred<unknown>();
    renderPage({
      deleteConnection: vi.fn().mockReturnValue(refused.promise),
      failedReplyRoll: stoppedRoll,
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
    });
    await pickYours('Acme Files', 'Disconnect');
    const confirm = await screen.findByRole('dialog', { name: 'Disconnect alice@acme.example?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    await cancelDialog(confirm);
    await act(async () => {
      refused.reject(DISCONNECT_REFUSED);
      await refused.promise.catch(() => undefined);
    });
    const failure = await screen.findByText(/disconnect refused/);
    expect(follows(screen.getByRole('heading', { name: 'Connectors' }), failure)).toBe(true);
    expect(follows(failure, connectorsTable())).toBe(true);
    expect(screen.getByRole('region', { name: 'Worker recycle — disconnect' })).toBeInTheDocument();
  });

  it('a Disconnect the server refused while its dialog is open stands in the dialog alone, and leaves nothing on Cancel', async () => {
    const refused = deferred<unknown>();
    renderPage({
      deleteConnection: vi.fn().mockReturnValue(refused.promise),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
    });
    await pickYours('Acme Files', 'Disconnect');
    const confirm = await screen.findByRole('dialog', { name: 'Disconnect alice@acme.example?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    await act(async () => {
      refused.reject(DISCONNECT_REFUSED);
      await refused.promise.catch(() => undefined);
    });
    expect(await within(confirm).findByText(/disconnect refused/)).toBeInTheDocument();
    expect(screen.getAllByText(/disconnect refused/)).toHaveLength(1);
    await cancelDialog(confirm);
    expect(screen.queryByText(/disconnect refused/)).not.toBeInTheDocument();
  });

  it.each([
    ['opens', { closed: false, close: () => undefined }],
    ['is blocked', null],
  ] as const)(
    'a sign-in whose start answers after its Cancel never starts: its popup %s nowhere, nothing is stashed, no notice shows',
    async (_shape, popup) => {
      const started = deferred<unknown>();
      const open = vi.spyOn(window, 'open').mockReturnValue(popup as Window | null);
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      renderPage({
        startConnect: vi.fn().mockReturnValue(started.promise),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
      const dialog = screen.getByRole('dialog', { name: 'Connect Acme Files' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
      await escapeDialog(dialog);
      const notices = screen.queryAllByRole('status').length;
      await act(async () => {
        started.resolve({ authorize_url: 'https://login.acme.example/a', flow_id: 'f' });
        await started.promise;
      });
      expect(open).not.toHaveBeenCalled();
      expect(setItem.mock.calls.some(([key]) => key === OAUTH_REDIRECT_STORAGE_KEY)).toBe(false);
      expect(screen.queryAllByRole('alert')).toHaveLength(0);
      expect(screen.queryAllByRole('status')).toHaveLength(notices);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    },
  );

  it("a connect page's Connect that goes through after the same link opened again ends that page too, closing the dialog opened since", async () => {
    const first = deferred<unknown>();
    const startConnect = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValue(new Promise(() => undefined));
    const { visit, search } = renderRoutedPage(
      {
        startConnect,
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
      },
      { connector: 'acme_files', connect: 1 },
    );
    const cancelled = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(within(cancelled).getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(cancelled).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledTimes(1);
    });
    await cancelDialog(cancelled);
    visit({ connector: 'acme_files', connect: 1 });
    expect(await screen.findByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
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
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({ connector: 'acme_files' });
  });

  it("a connect page's Connect that goes through after its connector's page opened again under another ask leaves that dialog open and the person on that page", async () => {
    const first = deferred<unknown>();
    const startConnect = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValue(new Promise(() => undefined));
    const { visit, search } = renderRoutedPage(
      {
        startConnect,
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
      },
      { connector: 'acme_files', connect: 1, ask: 'ask-1' },
    );
    const cancelled = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(within(cancelled).getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(cancelled).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledExactlyOnceWith({
        connector_id: 'acme_files',
        way: 'key',
        fields: { key: 'k' },
        ask: 'ask-1',
      });
    });
    await cancelDialog(cancelled);
    visit({ connector: 'acme_files', connect: 1, ask: 'ask-2' });
    const opened = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    await act(async () => {
      first.resolve({
        ...connection({ way: 'key', kind: 'form', connection_id: 'conn-9' }),
        ask_held: null,
        ask_closed: null,
        ask: 'ask-1',
        ask_confirm: null,
      });
      await first.promise;
    });
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Connect Acme Files' })).toBe(opened);
    expect(search()).toEqual({ connector: 'acme_files', connect: 1, ask: 'ask-2' });
  });
});

describe('a sign-in whose connect dialog is gone', () => {
  const authorize = { authorize_url: 'https://login.acme.example/a', flow_id: 'f' };

  /** The window's one popup, opened by every sign-in; `opens` counts its opens. */
  let opens: () => number = () => 0;
  function stubPopup(): FakePopup {
    const popup = makeFakePopup();
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    opens = () => open.mock.calls.length;
    return popup;
  }

  /** Opens the list's Connect dialog of Acme Files and presses Continue; the dialog, its popup open. */
  async function continueOnList(): Promise<HTMLElement> {
    const before = opens();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
    const dialog = screen.getByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(opens()).toBe(before + 1);
    });
    return dialog;
  }

  it('completes when its popup answers after its dialog closed, its line on the list', async () => {
    const popup = stubPopup();
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-9'));
    renderPage({
      startConnect: vi.fn().mockResolvedValue(authorize),
      completeOAuth,
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    await escapeDialog(await continueOnList());
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(popup.close).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opened by the connect page completes when its popup answers after its Cancel, its line on the connector’s page', async () => {
    const popup = stubPopup();
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-9'));
    const { search } = renderRoutedPage(
      {
        startConnect: vi.fn().mockResolvedValue(authorize),
        completeOAuth,
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      },
      { connector: 'acme_files', connect: 1 },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(opens()).toBe(1);
    });
    await escapeDialog(dialog);
    expect(search()).toEqual({ connector: 'acme_files' });
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("that fails after its dialog closed leaves its notice under the list's header", async () => {
    const popup = stubPopup();
    const completed = deferred<unknown>();
    renderPage({
      startConnect: vi.fn().mockResolvedValue(authorize),
      completeOAuth: vi.fn().mockReturnValue(completed.promise),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    const dialog = await continueOnList();
    postMessageFrom(popup, trustedCallback);
    await escapeDialog(dialog);
    await act(async () => {
      completed.resolve({ kind: 'failed', reason: 'denied' });
      await completed.promise;
    });
    const notice = exposedNotice('Sign-in failed');
    expect(within(notice).getByText('denied')).toBeInTheDocument();
    expect(follows(screen.getByRole('heading', { name: 'Connectors' }), notice)).toBe(true);
  });

  it("whose popup closes after its dialog closed leaves its cancel under the list's header", async () => {
    const popup = stubPopup();
    renderPage({
      startConnect: vi.fn().mockResolvedValue(authorize),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    await escapeDialog(await continueOnList());
    popup.closed = true;
    const notice = await waitFor(() => exposedNotice('Sign-in cancelled.'));
    expect(within(notice).getByText('Sign-in cancelled.')).toBeInTheDocument();
  });

  it('that fails while its dialog is open shows its notice in the dialog alone', async () => {
    const popup = stubPopup();
    renderPage({
      startConnect: vi.fn().mockResolvedValue(authorize),
      completeOAuth: signInFailed(),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    const dialog = await continueOnList();
    postMessageFrom(popup, trustedCallback);
    expect(await within(dialog).findByText('denied')).toBeInTheDocument();
    expect(screen.getAllByText('denied')).toHaveLength(1);
  });

  it('is ended as cancelled by the sign-in of the dialog opened after it, the popup answering once', async () => {
    const popup = stubPopup();
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-9'));
    renderPage({
      startConnect: vi.fn().mockResolvedValue(authorize),
      completeOAuth,
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    await escapeDialog(await continueOnList());
    const reopened = await continueOnList();
    const cancelled = await screen.findByText('Sign-in cancelled.');
    expect(cancelled.closest('[role="dialog"]')).toBeNull();
    expect(reopened).toBeInTheDocument();
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledTimes(1);
  });
});
