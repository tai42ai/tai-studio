/**
 * The Connections screen: its three parts, each connection listed once in the part
 * its visibility names, the owner's menu, the share and its replacement dialog, the
 * Connect that opens Reconnect over the caller's record, the connect page with its
 * ask, the completion of a sign-in no page awaits, install and connect, and the line
 * a finished act leaves on the view it lands on.
 */
import type { ConnectionView } from '@tai42/api-client';
import { ApiError } from '@tai42/api-client';
import { deferred, flushResizeObservers, setElementOverflow } from '@tai42/studio-sdk/testing';
import { cancelDialog, refocusWindow } from '@tai42/test-support';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  SHARED_ADMIN_LINE_EMPTY,
  SHARED_ADMIN_LINE_ROWS,
  SHARED_EMPTY,
  YOURS_EMPTY,
  YOURS_EMPTY_CONNECT,
} from './connection-rows';
import { NO_SERVICE_CARRIES, VENDOR_GRANT_LIVE } from './connection-text';
import { ConnectionsPage } from './connections-page';
import { OAUTH_REDIRECT_STORAGE_KEY } from './oauth';
import { SERVICES_EMPTY } from './services-panel';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  type FakePopup,
  firstAnswerHeld,
  follows,
  makeClient,
  makeFakePopup,
  postMessageFrom,
  READ_ONLY_ROUTES,
  renderWithProviders,
  scopedProjection,
  signedIn,
  trustedCallback,
  twoWayConnector,
} from './test-utils';
import {
  part,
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
        fields: [{ key: 'key', label: 'Key', required: true, secret: true, target: 'header' }],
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
  const trigger = within(region).getByRole('button', { name: word });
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

  it("names a part's scrolling table apart from the part, so each region is listed once", async () => {
    renderPage({
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), theirs])),
    });
    for (const name of ['Your connections', 'Shared connections']) {
      const table = await screen.findByRole('table', { name });
      const pane = table.parentElement;
      if (pane === null) throw new Error(`The ${name} table has no pane`);
      setElementOverflow(pane, true);
      act(() => {
        flushResizeObservers();
      });
      expect(screen.getByRole('region', { name: `${name}, table` })).toBe(pane);
      expect(part(name)).toContainElement(pane);
    }
  });

  it('says what each part holds when it is empty', async () => {
    renderPage({});
    expect(await screen.findByText(SERVICES_EMPTY)).toBeInTheDocument();
    expect(await screen.findByText(YOURS_EMPTY)).toBeInTheDocument();
    expect(screen.getByText(SHARED_EMPTY)).toBeInTheDocument();
  });

  it.each([
    ['a session that may connect one', false, 1, 'Connect a service above.'],
    ['an administrator with one installed', true, 1, 'Connect a service above.'],
    ['an administrator with none installed', true, 0, null],
  ] as const)(
    'invites to connect a service only where one is offered: %s',
    async (_name, admin, installed, invitation) => {
      renderPage(
        {
          listConnectors: vi
            .fn()
            .mockResolvedValue(connectorsAnswer(installed === 1 ? [connector()] : [])),
        },
        { admin },
      );
      const text = [
        'You have no private connections.',
        ...(invitation === null ? [] : [invitation]),
      ];
      expect(await within(part('Your connections')).findByText(text.join(' '))).toBeInTheDocument();
      expect(screen.queryAllByRole('button', { name: 'Connect Acme Files' })).toHaveLength(
        installed,
      );
    },
  );

  it('invites a session that may only read connections to connect none', async () => {
    renderWithProviders(<ConnectionsPage search={{}} />, {
      client: makeClient({
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      }),
      projection: scopedProjection({ routes: READ_ONLY_ROUTES }),
    });
    expect(await within(part('Services')).findByText('Acme Files')).toBeInTheDocument();
    expect(
      await within(part('Your connections')).findByText('You have no private connections.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect Acme Files' })).not.toBeInTheDocument();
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

  it('says each part is not available where its read is refused', async () => {
    const forbidden = () => vi.fn().mockRejectedValue(new ApiError('forbidden', 403));
    renderPage({ listConnectors: forbidden(), listConnections: forbidden() });
    for (const name of ['Services', 'Your connections', 'Shared connections']) {
      const region = part(name);
      expect(await within(region).findByText(`${name} are not available`)).toBeInTheDocument();
      expect(
        within(region).getByText(
          'Reading them needs read access to connections; ask an administrator.',
        ),
      ).toBeInTheDocument();
    }
  });
});

describe('a row whose connector no installed service carries', () => {
  const uncarried = 'No installed service carries this connector.';

  it("names the connector's id, says so, and offers Disconnect alone in Your connections", async () => {
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
    });
    const yours = part('Your connections');
    expect(await within(yours).findByText(uncarried)).toBeInTheDocument();
    expect(within(yours).getByRole('link', { name: 'acme_files' })).toBeInTheDocument();
    fireEvent.click(within(yours).getByRole('button', { name: 'Actions for acme_files' }));
    const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(items).toEqual(['Disconnect']);
  });

  it("offers its owner Disconnect alone in Shared connections, and says so on another's", async () => {
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([])),
      listConnections: vi
        .fn()
        .mockResolvedValue(connectionsAnswer([connection({ visibility: 'shared' }), theirs])),
    });
    const shared = part('Shared connections');
    expect(await within(shared).findAllByText(uncarried)).toHaveLength(2);
    expect(within(shared).getAllByRole('button', { name: /Actions for/ })).toHaveLength(1);
    fireEvent.click(within(shared).getByRole('button', { name: 'Actions for acme_files' }));
    const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(items).toEqual(['Disconnect']);
  });

  it('says nothing of it before the services are read', async () => {
    const services = firstAnswerHeld(() => connectorsAnswer([]));
    renderPage({
      listConnectors: services.read,
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
    });
    const yours = part('Your connections');
    expect(await within(yours).findByText('alice@acme.example')).toBeInTheDocument();
    expect(within(yours).queryByText(uncarried)).not.toBeInTheDocument();
    await services.release();
    expect(await within(yours).findByText(uncarried)).toBeInTheDocument();
  });
});

describe('a row before the Services read says its connector is carried', () => {
  const unanswered = [
    ['loading', () => vi.fn(() => new Promise<never>(() => undefined))],
    ['failed', () => vi.fn().mockRejectedValue(new ApiError('services down', 500))],
  ] as const;

  it.each(unanswered)(
    "offers an administrator's private row Disconnect alone while the read is %s, saying nothing of its service",
    async (_state, listConnectors) => {
      renderPage({
        listConnectors: listConnectors(),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), theirs])),
      });
      const yours = part('Your connections');
      fireEvent.click(await within(yours).findByRole('button', { name: 'Actions for acme_files' }));
      const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
      expect(items).toEqual(['Disconnect']);
      expect(within(yours).queryByText(NO_SERVICE_CARRIES)).not.toBeInTheDocument();
    },
  );

  it.each(unanswered)(
    "offers a shared row's owner Disconnect alone while the read is %s, saying nothing of its service",
    async (_state, listConnectors) => {
      renderPage({
        listConnectors: listConnectors(),
        listConnections: vi
          .fn()
          .mockResolvedValue(connectionsAnswer([connection({ visibility: 'shared' })])),
      });
      const shared = part('Shared connections');
      fireEvent.click(
        await within(shared).findByRole('button', { name: 'Actions for acme_files' }),
      );
      const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
      expect(items).toEqual(['Disconnect']);
      expect(within(shared).queryByText(NO_SERVICE_CARRIES)).not.toBeInTheDocument();
    },
  );
});

describe('a failed re-read', () => {
  it("keeps the services and the connections, said on the screen's line", async () => {
    const listConnections = vi
      .fn()
      .mockResolvedValueOnce(connectionsAnswer([theirs]))
      .mockRejectedValue(new ApiError('connections down', 502));
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections,
    });
    const shared = part('Shared connections');
    expect(await within(shared).findByText('bob@acme.example')).toBeInTheDocument();
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh connections: connections down'),
    ).toBeInTheDocument();
    expect(within(shared).getByText('bob@acme.example')).toBeInTheDocument();
  });

  it("says a grant withdrawn on a re-read by the part's own notice, never on the screen's line", async () => {
    const listConnections = vi
      .fn()
      .mockResolvedValueOnce(connectionsAnswer([theirs]))
      .mockRejectedValue(new ApiError('forbidden', 403));
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections,
    });
    const shared = part('Shared connections');
    expect(await within(shared).findByText('bob@acme.example')).toBeInTheDocument();
    refocusWindow();
    expect(
      await within(shared).findByText('Shared connections are not available'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Could not refresh/)).toBeNull();
  });

  it("keeps the connection's detail, said on the screen's line", async () => {
    const getConnection = vi
      .fn()
      .mockResolvedValueOnce(theirs)
      .mockRejectedValue(new ApiError('record down', 502));
    renderPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([theirs])),
        getConnection,
      },
      { search: { connection: 'theirs' } },
    );
    expect(await screen.findByText('bob@acme.example')).toBeInTheDocument();
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh connections: record down'),
    ).toBeInTheDocument();
    expect(screen.getByText('bob@acme.example')).toBeInTheDocument();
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
    expect(within(part('Your connections')).getByText(YOURS_EMPTY_CONNECT)).toBeInTheDocument();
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
      await within(part('Shared connections')).findByRole('button', {
        name: 'Actions for Acme Files',
      }),
    );
    const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(items).toEqual(['Reconnect', 'Disconnect']);
  });

  it('draws no menu for an owner whose role only reads connections', async () => {
    renderWithProviders(<ConnectionsPage search={{}} />, {
      client: makeClient({
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi
          .fn()
          .mockResolvedValue(
            connectionsAnswer([
              connection(),
              connection({ connection_id: 'shared-1', visibility: 'shared' }),
            ]),
          ),
      }),
      projection: scopedProjection({ routes: READ_ONLY_ROUTES }),
    });
    for (const title of ['Your connections', 'Shared connections'] as const) {
      expect(
        await within(part(title)).findByRole('link', { name: 'Acme Files' }),
      ).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: /Actions for/ })).not.toBeInTheDocument();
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
  it('reads "Unsharing…" on its trigger while the unshare is in flight', async () => {
    const unshare = deferred<unknown>();
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi
        .fn()
        .mockResolvedValue(connectionsAnswer([connection({ visibility: 'shared' })])),
      unshareConnection: vi.fn().mockReturnValue(unshare.promise),
    });
    const shared = part('Shared connections');
    const trigger = await within(shared).findByRole('button', { name: 'Actions for Acme Files' });
    const status = triggerStatus(trigger);
    expect(status).toBeEmptyDOMElement();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unshare' }));
    await within(shared).findByRole('button', { name: 'Unsharing…' });
    expectTriggerInFlight(shared, 'Unsharing…');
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

  it('reads "Sharing…" on its trigger while a share with no dialog is in flight, other rows at rest', async () => {
    const share = deferred<unknown>();
    const other = connector({ id: 'beta_docs', item: 'beta-docs', display_name: 'Beta Docs' });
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
    const yours = part('Your connections');
    const trigger = await within(yours).findByRole('button', { name: 'Actions for Acme Files' });
    const status = triggerStatus(trigger);
    expect(status).toBeEmptyDOMElement();
    await openShare();
    await within(yours).findByRole('button', { name: 'Sharing…' });
    expectTriggerInFlight(yours, 'Sharing…');
    expect(triggerStatus(trigger)).toBe(status);
    expect(status).toHaveTextContent(/^Sharing…$/);
    const rest = within(yours).getByRole('button', { name: 'Actions for Beta Docs' });
    expect(rest).not.toHaveAttribute('aria-disabled');
    expect(triggerStatus(rest)).toBeEmptyDOMElement();
    fireEvent.click(rest);
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Reconnect',
      'Disconnect',
      'Share with everyone',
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
    const other = connector({ id: 'beta_docs', item: 'beta-docs', display_name: 'Beta Docs' });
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
    const yours = part('Your connections');
    fireEvent.click(within(yours).getByRole('button', { name: 'Actions for Beta Docs' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share with everyone' }));
    await waitFor(() => {
      expect(within(yours).getAllByRole('button', { name: 'Sharing…' })).toHaveLength(2);
    });
    expect(shareConnection.mock.calls).toEqual([['conn-1'], ['conn-2']]);
  });

  it('reads "Replacing…" in its dialog, never "Sharing…" on the trigger, while a replacing share is in flight', async () => {
    const share = deferred<unknown>();
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), theirs])),
      shareConnection: vi.fn().mockReturnValue(share.promise),
    });
    await openShare();
    const dialog = await screen.findByRole('dialog', { name: 'Replace the shared connection?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace' }));
    expect(await within(dialog).findByRole('button', { name: 'Replacing…' })).toBeInTheDocument();
    // The modal hides the page behind it from the accessibility tree.
    expect(
      screen.queryByRole('button', { name: 'Sharing…', hidden: true }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Your connections', hidden: true })).getByRole(
        'button',
        { name: 'Actions for Acme Files', hidden: true },
      ),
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
    const trigger = await within(part('Your connections')).findByRole('button', {
      name: 'Actions for Acme Files',
    });
    expect(triggerStatus(trigger)).toBeNull();
    fireEvent.click(trigger);
    expect(screen.queryByRole('menuitem', { name: 'Share with everyone' })).not.toBeInTheDocument();
  });
});

describe("a service's Connect", () => {
  it('opens Reconnect over the record that holds the slot, never a record beside it', async () => {
    const beside = connection({ connection_id: 'beside', holds_slot: false, state: 'revoked' });
    const holder = connection({ connection_id: 'holder', holds_slot: true });
    const reconnectConnection = vi
      .fn()
      .mockResolvedValue({ authorize_url: 'https://login.acme.example/a', flow_id: 'f' });
    vi.spyOn(window, 'open').mockReturnValue({ closed: false, close: vi.fn() } as never);
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([beside, holder])),
      reconnectConnection,
    });
    await within(part('Your connections')).findAllByText('alice@acme.example');
    fireEvent.click(screen.getByRole('button', { name: 'Connect Acme Files' }));
    expect(screen.getByRole('dialog', { name: 'Reconnect Acme Files' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Acme Files' }));
    await waitFor(() => {
      expect(reconnectConnection).toHaveBeenCalledWith('holder', {});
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

  it.each([
    ['is left for the list, replaced, where the person is still on it', false],
    ['moves no one where the page was left', true],
  ] as const)('when a sign-in returning to it completes, %s', async (_shape, left) => {
    stashSignIn('/connections?connect=acme_files', 'acme_files', null);
    returnSignIn('connect=acme_files');
    const completed = deferred<unknown>();
    const { nav, unmount } = renderPage(
      {
        completeOAuth: vi.fn().mockReturnValue(completed.promise),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      },
      { search: { connect: 'acme_files' } },
    );
    await screen.findByRole('heading', { name: 'Connections' });
    if (left) unmount();
    await act(async () => {
      completed.resolve(signedIn('c1'));
      await completed.promise;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(vi.mocked(nav.navigate).mock.calls).toEqual(
      left ? [] : [['connections', {}, { replace: true }]],
    );
  });

  it('says so under the header where no installed service carries its connector', async () => {
    renderPage({}, { search: { connect: 'nowhere' } });
    const line = await screen.findByText('No installed service carries the connector nowhere.');
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), line)).toBe(true);
  });

  it.each([
    ['loading', () => vi.fn(() => new Promise<never>(() => undefined))],
    ['failed', () => vi.fn().mockRejectedValue(new ApiError('services down', 500))],
  ] as const)(
    'says nothing of its connector while the Services read is %s, and opens no dialog',
    async (_state, listConnectors) => {
      renderPage({ listConnectors: listConnectors() }, { search: { connect: 'acme_files' } });
      expect(await screen.findByText(YOURS_EMPTY)).toBeInTheDocument();
      expect(
        screen.queryByText('No installed service carries the connector acme_files.'),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    },
  );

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
      stashSignIn('/connections?connect=acme_files&ask=ask-9', 'acme_files', 'ask-9');
      returnSignIn('connect=acme_files&ask=ask-9');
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
    stashSignIn('/connections?connect=acme_files', 'acme_files', null);
    returnSignIn('connect=acme_files');
    const { nav } = renderPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
      },
      { search: { connect: 'acme_files' } },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    await cancelDialog(dialog);
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(nav.navigate).toHaveBeenCalledWith('connections', {}, { replace: true });
  });

  it('after a sign-in returning to it fails, ends the notice on its Dismiss and keeps the dialog', async () => {
    stashSignIn('/connections?connect=acme_files', 'acme_files', null);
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

  it("after a sign-in returning to it fails, ends the notice at the dialog's form Connect, while it runs and after it fails", async () => {
    stashSignIn('/connections?connect=acme_files', 'acme_files', null);
    returnSignIn('connect=acme_files');
    const start = deferred<unknown>();
    renderPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
        startConnect: vi.fn().mockReturnValue(start.promise),
      },
      { search: { connect: 'acme_files' } },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    expect(within(dialog).getByText('Sign-in failed')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Key *'), { target: { value: 'k' } });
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
    stashSignIn('/connections?connect=acme_files', 'acme_files', null);
    returnSignIn('connect=acme_files');
    renderPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        startConnect: vi.fn().mockRejectedValue(new Error('start refused')),
      },
      { search: { connect: 'acme_files' } },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    expect(within(dialog).getByText('Sign-in failed')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue to Acme Files' }));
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
      returnSignIn('connect=acme_files');
      const title = order === 'stash-unreadable' ? 'Something went wrong' : 'Sign-in failed';
      if (order === 'stash-unreadable') {
        window.sessionStorage.setItem(OAUTH_REDIRECT_STORAGE_KEY, 'not json');
      } else {
        stashSignIn('/connections?connect=acme_files', 'acme_files', null);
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
        { search: { connect: 'acme_files' } },
      );
      expect(await screen.findByRole('heading', { name: 'Connections' })).toBeInTheDocument();
      await waitFor(() => {
        expect(listConnectors).toHaveBeenCalled();
      });
      if (order === 'completion-last') {
        expect(
          await screen.findByRole('button', { name: 'Connect Acme Files' }),
        ).toBeInTheDocument();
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

  it('says so where a sign-in returning to it fails and no installed service carries its connector, its notice under the header', async () => {
    returnSignIn('connect=nowhere');
    renderPage({ completeOAuth: signInFailed() }, { search: { connect: 'nowhere' } });
    const line = await screen.findByText('No installed service carries the connector nowhere.');
    expect(screen.getAllByRole('alert')).toContain(line.closest('[role="alert"]'));
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    const heading = screen.getByRole('heading', { name: 'Connections' });
    expect(follows(heading, line)).toBe(true);
    expect(follows(heading, notice)).toBe(true);
  });

  it('leaves the failure of a sign-in returning to it under the header where its services cannot be read', async () => {
    returnSignIn('connect=acme_files');
    renderPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockRejectedValue(new Error('services unreadable')),
      },
      { search: { connect: 'acme_files' } },
    );
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), notice)).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  describe('left for the list before its services are read, after a sign-in returning to it failed', () => {
    const other = connector({ id: 'other', display_name: 'Other' });

    /** The routed connect page left for the list once the failed sign-in settled, its services read after. */
    async function leaveBeforeTheReads() {
      stashSignIn('/connections?connect=acme_files', 'acme_files', null);
      returnSignIn('connect=acme_files');
      const completion = deferred<unknown>();
      const reads = deferred<unknown>();
      const page = renderRoutedPage(
        {
          completeOAuth: vi.fn().mockReturnValue(completion.promise),
          listConnectors: vi.fn().mockReturnValue(reads.promise),
        },
        { connect: 'acme_files' },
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

    it("shows the notice under the list's header", async () => {
      await leaveBeforeTheReads();
      const notice = await waitFor(() => exposedNotice('Sign-in failed'));
      expect(follows(screen.getByRole('heading', { name: 'Connections' }), notice)).toBe(true);
      expect(within(notice).getByText('denied')).toBeInTheDocument();
    });

    it("opens another connector's connect page with no notice in its dialog, the list's notice standing", async () => {
      const { visit } = await leaveBeforeTheReads();
      await screen.findByRole('button', { name: 'Connect Acme Files' });
      visit({ connect: 'other' });
      const dialog = await screen.findByRole('dialog', { name: 'Connect Other' });
      expect(within(dialog).queryByText('Sign-in failed')).not.toBeInTheDocument();
      const [standing, ...more] = screen.getAllByText('Sign-in failed');
      expect(more).toEqual([]);
      expect(dialog).not.toContainElement(standing ?? null);
    });

    it("opens the same connector's connect page with the notice in its dialog alone", async () => {
      const { visit } = await leaveBeforeTheReads();
      await screen.findByRole('button', { name: 'Connect Acme Files' });
      visit({ connect: 'acme_files' });
      const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
      expect(dialog).toContainElement(exposedNotice('Sign-in failed'));
      expect(screen.getAllByText('Sign-in failed')).toHaveLength(1);
    });
  });

  it("opens with no notice in its dialog after a sign-in that returned to the list failed, the list's notice standing", async () => {
    returnSignIn();
    const { visit } = renderRoutedPage({
      completeOAuth: signInFailed(),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    await waitFor(() => exposedNotice('Sign-in failed'));
    visit({ connect: 'acme_files' });
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    expect(within(dialog).queryByText('Sign-in failed')).not.toBeInTheDocument();
    const [standing, ...more] = screen.getAllByText('Sign-in failed');
    expect(more).toEqual([]);
    expect(dialog).not.toContainElement(standing ?? null);
  });

  describe('a second connect page on the same mount', () => {
    const other = connector({ id: 'other', display_name: 'Other' });
    const bothServices = () => vi.fn().mockResolvedValue(connectorsAnswer([keyConnector(), other]));

    /** The routed connect page for Acme Files, its dialog cancelled, which leaves for the list. */
    async function cancelFirstConnectPage() {
      const page = renderRoutedPage({ listConnectors: bothServices() }, { connect: 'acme_files' });
      const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
      await cancelDialog(dialog);
      return page;
    }

    it("opens another connector's dialog after the first's was cancelled", async () => {
      const { visit } = await cancelFirstConnectPage();
      visit({ connect: 'other' });
      expect(await screen.findByRole('dialog', { name: 'Connect Other' })).toBeInTheDocument();
    });

    it("opens the same connector's dialog again after it was cancelled", async () => {
      const { visit } = await cancelFirstConnectPage();
      visit({ connect: 'acme_files' });
      expect(await screen.findByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
    });

    it('opens its dialog after a sign-in returning to the first connected and left it', async () => {
      stashSignIn('/connections?connect=acme_files', 'acme_files', null);
      returnSignIn('connect=acme_files');
      const { visit } = renderRoutedPage(
        {
          completeOAuth: vi.fn().mockResolvedValue(signedIn('c1')),
          listConnectors: bothServices(),
        },
        { connect: 'acme_files' },
      );
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      visit({ connect: 'other' });
      expect(await screen.findByRole('dialog', { name: 'Connect Other' })).toBeInTheDocument();
    });
  });

  it("is left for the list where the share a sign-in returning to it owes fails, the share's failure under the header", async () => {
    stashOwedShare('/connections?connect=acme_files', 'acme_files', null);
    returnSignIn('connect=acme_files');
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
      { connect: 'acme_files' },
    );
    const failure = await screen.findByText(/share refused/);
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), failure)).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    visit({ connect: 'other' });
    expect(await screen.findByRole('dialog', { name: 'Connect Other' })).toBeInTheDocument();
  });

  it('holds its dialog while the share a sign-in returning to it owes runs, and opens none once it went through', async () => {
    stashOwedShare('/connections?connect=acme_files', 'acme_files', null);
    returnSignIn('connect=acme_files');
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    renderRoutedPage(
      {
        completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
        shareConnection,
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([keyConnector()])),
      },
      { connect: 'acme_files' },
    );
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('c-new');
    });
    expect(
      await within(part('Your connections')).findByText(YOURS_EMPTY_CONNECT),
    ).toBeInTheDocument();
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
    expect(completeOAuth).toHaveBeenCalledWith('st', 'cd', undefined, undefined);
  });

  it('shows its line on the connection detail it returns to', async () => {
    returnSignIn('connection=conn-1');
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-1'));
    renderPage(
      {
        completeOAuth,
        getConnection: vi.fn().mockResolvedValue(connection()),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      },
      { search: { connection: 'conn-1' } },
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
    const yours = within(part('Your connections'));
    expect(yours.getByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
    expect(yours.queryByText(/^You have no private connections/)).not.toBeInTheDocument();
    expect(listConnections).toHaveBeenCalledTimes(2);
  });

  it('says under the header that the share it owes failed', async () => {
    stashOwedShare('/connections', 'acme_files', null);
    returnSignIn();
    renderPage({
      completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
      shareConnection: vi.fn().mockRejectedValue(new Error('share refused')),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    const failure = await screen.findByText(/share refused/);
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), failure)).toBe(true);
  });
});

describe('the line a finished act leaves', () => {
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
    returnSignIn();
    const failing = connection({ connection_id: 'conn-2', state: 'error', state_text: 'boom' });
    renderRoutedPage({
      completeOAuth: vi.fn().mockResolvedValue(signedIn('c-new')),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([failing])),
      getConnection: byId(failing),
    });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    fireEvent.click(
      await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
    );
    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  /** Opens the detail of the one connection listed, and waits until it is drawn. */
  async function openItsDetail(): Promise<void> {
    fireEvent.click(
      await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
    );
    expect(await screen.findByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
  }

  it('of a sign-in that failed to a connector no service carries is gone once a detail was opened: its connect page visited again does not say it', async () => {
    returnSignIn('connect=nowhere');
    const { visit } = renderRoutedPage(
      {
        completeOAuth: signInFailed(),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
        getConnection: byId(connection()),
      },
      { connect: 'nowhere' },
    );
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), notice)).toBe(true);
    await openItsDetail();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    visit({ connect: 'nowhere' });
    expect(
      await screen.findByText('No installed service carries the connector nowhere.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  it("of a sign-in that failed on the list is gone once a detail was opened: its connector's connect page opens its dialog without it", async () => {
    stashSignIn('/connections', 'acme_files', null);
    returnSignIn();
    const { visit } = renderRoutedPage({
      completeOAuth: signInFailed(),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
      getConnection: byId(connection()),
    });
    const notice = await waitFor(() => exposedNotice('Sign-in failed'));
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), notice)).toBe(true);
    await openItsDetail();
    visit({});
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeInTheDocument();
    visit({ connect: 'acme_files' });
    expect(await screen.findByRole('dialog', { name: 'Reconnect Acme Files' })).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  it('of a connect ends as a sign-in returning to the list makes its connection, before the share that sign-in owes', async () => {
    stashOwedShare('/connections', 'acme_files', null);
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
      }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Other' }));
    const dialog = await screen.findByRole('dialog', { name: 'Connect Other' });
    fireEvent.change(within(dialog).getByLabelText('Key *'), { target: { value: 'k' } });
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

  it('of a reconnect on the detail is gone from the list its disconnect returns to', async () => {
    returnSignIn('connection=conn-1');
    renderRoutedPage(
      {
        completeOAuth: vi.fn().mockResolvedValue(signedIn('conn-1')),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        getConnection: byId(connection()),
        deleteConnection: disconnected('success'),
      },
      { connection: 'conn-1' },
    );
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    await confirmDisconnect();
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeInTheDocument();
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  it("of a disconnect cancelled, then left for the list, then refused shows the failure under the list's header", async () => {
    const other = connection({ connection_id: 'conn-2' });
    const refusal = deferred<never>();
    renderRoutedPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), other])),
        getConnection: byId(connection(), other),
        deleteConnection: vi.fn(() => refusal.promise),
      },
      { connection: 'conn-1' },
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    await confirmDisconnect();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeInTheDocument();

    refusal.reject(new ApiError('the vendor is unreachable', 503));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not disconnect Acme Files: the vendor is unreachable',
    );
    const [, another] = await within(part('Your connections')).findAllByRole('link', {
      name: 'Acme Files',
    });
    if (another === undefined) throw new Error('no second connection of Acme Files');
    fireEvent.click(another);
    expect(await screen.findByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('of a disconnect the vendor did not revoke does not return after a detail is visited', async () => {
    const other = connection({ connection_id: 'conn-2' });
    renderRoutedPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([other])),
        getConnection: byId(connection(), other),
        deleteConnection: disconnected('failed'),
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

  it('of a sign-in owing a share lands on the detail the person is on when the share finishes, gone on return to the list', async () => {
    stashOwedShare('/connections', 'acme_files', null);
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
    fireEvent.click(
      await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
    );
    expect(await screen.findByText('boom')).toBeInTheDocument();
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('c-new');
    });
    share.resolve({ name: 'c-new', shared_with: '*', visibility: 'shared' });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.getByText('boom')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(
      await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  it("of a connect page's sign-in finishing after a detail was opened leaves the person on that detail, its line there", async () => {
    returnSignIn('connect=acme_files');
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
    completion.resolve(signedIn('c-new'));
    await waitFor(() => {
      expect(listConnections.mock.calls.length).toBeGreaterThan(listed);
    });
    expect(screen.getByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(
      await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
    ).toBeInTheDocument();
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
        }),
    });
    const connect = async (): Promise<HTMLElement> => {
      fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
      const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
      fireEvent.change(within(dialog).getByLabelText('Key *'), { target: { value: 'k' } });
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

  describe('of a sign-in whose owed share failed', () => {
    /** The URL and the redirect stash of a sign-in returning to the list, owing a share. */
    function returnOwingShare(): void {
      stashOwedShare('/connections', 'acme_files', null);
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
      expect(follows(screen.getByRole('heading', { name: 'Connections' }), failure)).toBe(true);
      fireEvent.click(
        await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
      );
      expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
      expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('link', { name: 'Back' }));
      expect(
        await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
      ).toBeInTheDocument();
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
        }),
      });
      expect(await screen.findByText(/share refused/)).toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
      const dialog = screen.getByRole('dialog', { name: 'Connect Acme Files' });
      fireEvent.change(within(dialog).getByLabelText('Key *'), { target: { value: 'k' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
    });
  });

  describe("of a row's share or unshare", () => {
    const shared = { name: 'conn-1', shared_with: '*', visibility: 'shared' };
    const unshared = { name: 'conn-1', shared_with: null, visibility: 'private' };

    /** Opens the row menu of the caller's connection in `partName` and picks `item`. */
    async function pickRowAct(partName: string, item: string): Promise<void> {
      fireEvent.click(
        await within(part(partName)).findByRole('button', { name: 'Actions for Acme Files' }),
      );
      fireEvent.click(screen.getByRole('menuitem', { name: item }));
    }

    it.each([
      ['share', 'Your connections', 'Share with everyone', connection()],
      ['unshare', 'Shared connections', 'Unshare', connection({ visibility: 'shared' })],
    ] as const)(
      'that goes through, the %s, ends the line standing before it',
      async (scope, partName, item, record) => {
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
        await pickRowAct(partName, item);
        await waitFor(() => {
          expect(write).toHaveBeenCalledWith('conn-1');
        });
        await waitFor(() => {
          expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
        });
      },
    );

    it.each([
      ['share', 'Your connections', 'Share with everyone', connection()],
      ['unshare', 'Shared connections', 'Unshare', connection({ visibility: 'shared' })],
    ] as const)(
      "that the server refused, the %s, stands under the list's header named by that write in place of the line before it, and is gone on a detail opened after it and on the list after that",
      async (scope, partName, item, record) => {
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
        await pickRowAct(partName, item);
        const failure = await screen.findByText(/share refused/);
        expect(follows(screen.getByRole('heading', { name: 'Connections' }), failure)).toBe(true);
        expect(follows(failure, part('Services'))).toBe(true);
        expect(
          screen.getByRole('region', { name: `Worker recycle — ${scope}` }),
        ).toBeInTheDocument();
        expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
        fireEvent.click(await within(part(partName)).findByRole('link', { name: 'Acme Files' }));
        expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
        expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('link', { name: 'Back' }));
        expect(
          await within(part(partName)).findByRole('link', { name: 'Acme Files' }),
        ).toBeInTheDocument();
        expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
      },
    );

    it.each([
      ['share', 'Your connections', 'Share with everyone', 'Sharing…', connection()],
      [
        'unshare',
        'Shared connections',
        'Unshare',
        'Unsharing…',
        connection({ visibility: 'shared' }),
      ],
    ] as const)(
      'that the server refused, the %s, returns its trigger to rest',
      async (scope, partName, item, word, record) => {
        const write = deferred<unknown>();
        renderPage({
          [scope === 'share' ? 'shareConnection' : 'unshareConnection']: vi
            .fn()
            .mockReturnValue(write.promise),
          listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
          listConnections: vi.fn().mockResolvedValue(connectionsAnswer([record])),
        });
        const region = part(partName);
        const status = triggerStatus(
          await within(region).findByRole('button', { name: 'Actions for Acme Files' }),
        );
        await pickRowAct(partName, item);
        await within(region).findByRole('button', { name: word });
        expectTriggerInFlight(region, word);
        await act(async () => {
          write.reject(REFUSED);
          await write.promise.catch(() => undefined);
        });
        expect(await screen.findByText(/share refused/)).toBeInTheDocument();
        const trigger = within(region).getByRole('button', { name: 'Actions for Acme Files' });
        expect(trigger).not.toHaveAttribute('aria-disabled');
        expect(within(region).queryByRole('button', { name: word })).not.toBeInTheDocument();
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
      await pickRowAct('Your connections', 'Share with everyone');
      fireEvent.click(
        await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
      );
      expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
      await act(async () => {
        share.reject(REFUSED);
        await share.promise.catch(() => undefined);
      });
      expect(
        await screen.findByText(/^Could not share Acme Files: .*share refused/),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('link', { name: 'Back' }));
      expect(
        await within(part('Your connections')).findByRole('link', { name: 'Acme Files' }),
      ).toBeInTheDocument();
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
        }),
      });
      fireEvent.click(
        await within(part('Your connections')).findByRole('button', { name: 'Actions for Other' }),
      );
      fireEvent.click(screen.getByRole('menuitem', { name: 'Share with everyone' }));
      expect(await screen.findByText(/share refused/)).toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
      const dialog = screen.getByRole('dialog', { name: 'Connect Acme Files' });
      fireEvent.change(within(dialog).getByLabelText('Key *'), { target: { value: 'k' } });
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
      await pickRowAct('Your connections', 'Share with everyone');
      const dialog = await screen.findByRole('dialog', { name: 'Replace the shared connection?' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Replace' }));
      expect(await within(dialog).findByText(/share refused/)).toBeInTheDocument();
      expect(screen.getAllByText(/share refused/)).toHaveLength(1);
      await cancelDialog(dialog);
      expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
      expect(screen.getByText('Connected.')).toBeInTheDocument();
      await pickRowAct('Your connections', 'Share with everyone');
      const again = await screen.findByRole('dialog', { name: 'Replace the shared connection?' });
      fireEvent.click(within(again).getByRole('button', { name: 'Replace' }));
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
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi
          .fn()
          .mockResolvedValue(
            connectionsAnswer([
              connection({ connection_id: 'conn-x', visibility: 'shared' }),
              connection({ connection_id: 'conn-y' }),
            ]),
          ),
      });
      await pickRowAct('Shared connections', 'Unshare');
      await waitFor(() => {
        expect(unshareConnection).toHaveBeenCalledWith('conn-x');
      });
      await pickRowAct('Your connections', 'Share with everyone');
      const dialog = await screen.findByRole('dialog', { name: 'Replace the shared connection?' });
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
    ['says nothing of the vendor where it revoked the grant', 'success', false],
  ] as const)("of the list's Disconnect %s", async (_name, outcome, shown) => {
    const deleteConnection = disconnected(outcome);
    renderRoutedPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
      deleteConnection,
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
    expect(deleteConnection).toHaveBeenCalledWith('conn-1');
    expect(screen.queryByText(VENDOR_GRANT_LIVE) !== null).toBe(shown);
  });
});

describe("a dialog's act that ends after its Cancel", () => {
  /** Opens the row menu of `service` in Your connections and picks `item`. */
  async function pickYours(service: string, item: string): Promise<void> {
    fireEvent.click(
      await within(part('Your connections')).findByRole('button', {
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
    const replace = await screen.findByRole('dialog', { name: 'Replace the shared connection?' });
    fireEvent.click(within(replace).getByRole('button', { name: 'Replace' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('conn-1');
    });
    await cancelDialog(replace);
    await pickYours('Acme Files', 'Disconnect');
    const opened = await screen.findByRole('dialog', { name: 'Disconnect Acme Files?' });
    await act(async () => {
      share.resolve({ name: 'conn-1', shared_with: '*', visibility: 'shared' });
      await share.promise;
    });
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('dialog', { name: 'Disconnect Acme Files?' })).toBe(opened);
  });

  it('a Disconnect that goes through leaves the dialog opened after it open, and its line', async () => {
    const deleteConnection = deferred<unknown>();
    renderPage({
      deleteConnection: vi.fn().mockReturnValue(deleteConnection.promise),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection(), theirs])),
    });
    await pickYours('Acme Files', 'Disconnect');
    const confirm = await screen.findByRole('dialog', { name: 'Disconnect Acme Files?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    await cancelDialog(confirm);
    await pickYours('Acme Files', 'Share with everyone');
    const opened = await screen.findByRole('dialog', { name: 'Replace the shared connection?' });
    await act(async () => {
      deleteConnection.resolve({
        connection_id: 'conn-1',
        upstream_revoke_outcome: 'failed',
        upstream_revoke_status: 500,
      });
      await deleteConnection.promise;
    });
    expect(await screen.findByText(VENDOR_GRANT_LIVE)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Replace the shared connection?' })).toBe(opened);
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
    fireEvent.change(within(connect).getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(connect).getByRole('button', { name: 'Connect' }));
    await cancelDialog(connect);
    await pickYours('Other', 'Disconnect');
    const opened = await screen.findByRole('dialog', { name: 'Disconnect Other?' });
    await act(async () => {
      started.resolve({
        ...connection({ way: 'key', kind: 'form', connection_id: 'conn-2' }),
        ask_held: null,
        ask_closed: null,
      });
      await started.promise;
    });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Disconnect Other?' })).toBe(opened);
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
    const confirm = await screen.findByRole('dialog', { name: 'Disconnect Acme Files?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    await cancelDialog(confirm);
    await pickYours('Other', 'Disconnect');
    const opened = await screen.findByRole('dialog', { name: 'Disconnect Other?' });
    await act(async () => {
      first.resolve({
        connection_id: 'conn-1',
        upstream_revoke_outcome: 'failed',
        upstream_revoke_status: 500,
      });
      await first.promise;
    });
    const line = await screen.findByText(VENDOR_GRANT_LIVE);
    expect(opened.contains(line)).toBe(false);
    expect(follows(screen.getByRole('heading', { name: 'Connections', hidden: true }), line)).toBe(
      true,
    );
    expect(screen.getByRole('dialog', { name: 'Disconnect Other?' })).toBe(opened);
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
    const confirm = await screen.findByRole('dialog', { name: 'Disconnect Acme Files?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    await cancelDialog(confirm);
    await act(async () => {
      refused.reject(DISCONNECT_REFUSED);
      await refused.promise.catch(() => undefined);
    });
    const failure = await screen.findByText(/disconnect refused/);
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), failure)).toBe(true);
    expect(follows(failure, part('Services'))).toBe(true);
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
    const confirm = await screen.findByRole('dialog', { name: 'Disconnect Acme Files?' });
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
      fireEvent.click(within(dialog).getByRole('button', { name: 'Continue to Acme Files' }));
      await cancelDialog(dialog);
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
      { connect: 'acme_files' },
    );
    const cancelled = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(within(cancelled).getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(cancelled).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledTimes(1);
    });
    await cancelDialog(cancelled);
    visit({ connect: 'acme_files' });
    expect(await screen.findByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
    await act(async () => {
      first.resolve({
        ...connection({ way: 'key', kind: 'form', connection_id: 'conn-9' }),
        ask_held: null,
        ask_closed: null,
      });
      await first.promise;
    });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({});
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
      { connect: 'acme_files', ask: 'ask-1' },
    );
    const cancelled = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(within(cancelled).getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(cancelled).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledExactlyOnceWith({
        connector_id: 'acme_files',
        fields: { key: 'k' },
        ask: 'ask-1',
      });
    });
    await cancelDialog(cancelled);
    visit({ connect: 'acme_files', ask: 'ask-2' });
    const opened = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    await act(async () => {
      first.resolve({
        ...connection({ way: 'key', kind: 'form', connection_id: 'conn-9' }),
        ask_held: null,
        ask_closed: null,
      });
      await first.promise;
    });
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Connect Acme Files' })).toBe(opened);
    expect(search()).toEqual({ connect: 'acme_files', ask: 'ask-2' });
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
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue to Acme Files' }));
    await waitFor(() => {
      expect(opens()).toBe(before + 1);
    });
    return dialog;
  }

  it("completes when its popup answers after the dialog's Cancel, its line on the list", async () => {
    const popup = stubPopup();
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-9'));
    renderPage({
      startConnect: vi.fn().mockResolvedValue(authorize),
      completeOAuth,
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    await cancelDialog(await continueOnList());
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(popup.close).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opened by the connect page completes when its popup answers after its Cancel, its line on the list', async () => {
    const popup = stubPopup();
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-9'));
    const { search } = renderRoutedPage(
      {
        startConnect: vi.fn().mockResolvedValue(authorize),
        completeOAuth,
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      },
      { connect: 'acme_files' },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue to Acme Files' }));
    await waitFor(() => {
      expect(opens()).toBe(1);
    });
    await cancelDialog(dialog);
    expect(search()).toEqual({});
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("that fails after the dialog's Cancel leaves its notice under the list's header", async () => {
    const popup = stubPopup();
    const completed = deferred<unknown>();
    renderPage({
      startConnect: vi.fn().mockResolvedValue(authorize),
      completeOAuth: vi.fn().mockReturnValue(completed.promise),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    const dialog = await continueOnList();
    postMessageFrom(popup, trustedCallback);
    await cancelDialog(dialog);
    await act(async () => {
      completed.resolve({ kind: 'failed', reason: 'denied' });
      await completed.promise;
    });
    const notice = exposedNotice('Sign-in failed');
    expect(within(notice).getByText('denied')).toBeInTheDocument();
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), notice)).toBe(true);
  });

  it("whose popup closes after the dialog's Cancel leaves its cancel under the list's header", async () => {
    const popup = stubPopup();
    renderPage({
      startConnect: vi.fn().mockResolvedValue(authorize),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    });
    await cancelDialog(await continueOnList());
    popup.closed = true;
    const notice = await waitFor(() => exposedNotice('Sign-in cancelled'));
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
    await cancelDialog(await continueOnList());
    const reopened = await continueOnList();
    const cancelled = await screen.findByText('Sign-in cancelled.');
    expect(cancelled.closest('[role="dialog"]')).toBeNull();
    expect(reopened).toBeInTheDocument();
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledTimes(1);
  });
});
