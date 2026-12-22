/**
 * A connect page beside the dialogs a person opens on it: its own dialog opens once, when the
 * connector is read and the caller's connections are known — landed, and not being read
 * again —, never while a redirect sign-in is still being resumed or a dialog the person
 * opened is open, so each end of an add or an install is read where it is told; every connect
 * call made to that connector while the page stands carries the link's ask, and the
 * connection made whose call named that ask, from whichever dialog, ends the page.
 */
import { ApiError, type ConnectorView } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog } from '@tai42/test-support';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { EVERYONE, WHO_LABEL } from './install-and-connect-dialog';
import { OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS } from './oauth';
import type { StartedFlow } from './oauth-callback';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  discovered,
  installReceipt,
  listing,
  listingDetail,
  makeFakePopup,
  postMessageFrom,
  readsDelivered,
  searchPage,
  signedIn,
  trustedCallback,
} from './test-utils';
import { part, renderRoutedPage } from './test-utils-page';

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

const keyWay = [
  {
    id: 'key',
    label: 'API key',
    kind: 'form' as const,
    fields: [{ key: 'key', label: 'Key', required: true, secret: true, target: 'header' as const }],
  },
];
const server = connector({
  id: 'remote_files',
  item: 'remote_files',
  display_name: 'Remote files',
});
const mail = connector({ id: 'acme_mail', display_name: 'Acme Mail', ways: keyWay });
const oauthWay = [{ id: 'oauth', label: 'Sign in', kind: 'oauth' as const, fields: [] }];

const short = {
  ...installReceipt().reload,
  awaiting_respawn: [{ name: 'serve-a', keys: ['TAI_KEY'] }],
};

/** The titles of the dialogs open now. */
const openTitles = (): (string | null)[] =>
  screen.queryAllByRole('dialog').map((dialog) => within(dialog).getByRole('heading').textContent);

const theDialog = () => within(screen.getByRole('dialog'));

/** The routed connect page at `search`, listing `added` once the install went through. */
async function pageBeforeInstall(
  added: ConnectorView,
  search: { connect?: string; ask?: string },
  overrides: Parameters<typeof renderRoutedPage>[0] = {},
  reload = installReceipt().reload,
) {
  let installed = false;
  const page = renderRoutedPage(
    {
      listConnectors: vi.fn(() => Promise.resolve(connectorsAnswer(installed ? [added] : []))),
      installMarketplacePlugin: vi.fn(() => {
        installed = true;
        return Promise.resolve({ ...installReceipt(), ref: added.id, reload });
      }),
      ...overrides,
    },
    search,
  );
  await readsDelivered();
  return page;
}

describe("a server added on its connector's connect page", () => {
  const NOT_INSTALLED = 'No installed service carries the connector remote_files.';

  async function add({ automatic, reload }: { automatic: boolean; reload?: typeof short }) {
    const page = await pageBeforeInstall(
      server,
      { connect: 'remote_files', ask: 'ask-9' },
      {
        lookUpMarketplaceAddress: vi
          .fn()
          .mockResolvedValue(discovered({ automatic_client: automatic })),
        getVendorAppDiscovery: vi.fn().mockResolvedValue({
          authorization_servers: ['https://login.example.com'],
          client_set: false,
          redirect_uri: null,
        }),
      },
      reload,
    );
    expect(await screen.findByText(NOT_INSTALLED)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add MCP server' }));
    fireEvent.change(screen.getByLabelText('Server address'), {
      target: { value: 'https://mcp.example.com/mcp' },
    });
    fireEvent.click(theDialog().getByRole('button', { name: 'Look up' }));
    await screen.findByLabelText('Identifier');
    fireEvent.click(theDialog().getByRole('button', { name: 'Add' }));
    await waitFor(() => {
      expect(screen.queryByText(NOT_INSTALLED)).not.toBeInTheDocument();
    });
    await readsDelivered();
    return page;
  }

  it('that needs client credentials is asked for them, and the page connects once their dialog is gone', async () => {
    const { search } = await add({ automatic: false });
    expect(openTitles()).toEqual(['Client credentials for Remote files']);
    fireEvent.click(theDialog().getByRole('button', { name: 'Cancel' }));
    const connect = await screen.findByRole('dialog', { name: 'Connect Remote files' });
    expect(openTitles()).toEqual(['Connect Remote files']);
    await readsDelivered();
    expect(connect).toContainElement(document.activeElement as HTMLElement);
    expect(search()).toEqual({ connect: 'remote_files', ask: 'ask-9' });
  });

  it('whose reload fell short reports it until its Close, and the page connects then', async () => {
    await add({ automatic: true, reload: short });
    expect(openTitles()).toEqual(['Add MCP server']);
    expect(theDialog().getByText('serve-a')).toBeInTheDocument();
    fireEvent.click(theDialog().getByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('dialog', { name: 'Connect Remote files' })).toBeInTheDocument();
  });

  it('that registers apps by itself is connected next', async () => {
    await add({ automatic: true });
    expect(await screen.findByRole('dialog', { name: 'Connect Remote files' })).toBeInTheDocument();
    expect(openTitles()).toEqual(['Connect Remote files']);
  });

  it('in a dialog opened on the list keeps that dialog on a connect page visited since', async () => {
    const { visit, search } = renderRoutedPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([server])),
    });
    await readsDelivered();
    fireEvent.click(await screen.findByRole('button', { name: 'Add MCP server' }));
    visit({ connect: 'remote_files' });
    await readsDelivered();
    expect(openTitles()).toEqual(['Add MCP server']);
    fireEvent.click(theDialog().getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: 'Connect Remote files' })).toBeInTheDocument();
    expect(search()).toEqual({ connect: 'remote_files' });
  });

  it('is still to add after the Cancel of its dialog: the page stands, saying so', async () => {
    const { search } = await pageBeforeInstall(server, { connect: 'remote_files' });
    expect(await screen.findByText(NOT_INSTALLED)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add MCP server' }));
    await cancelDialog(screen.getByRole('dialog'));
    expect(screen.getByText(NOT_INSTALLED)).toBeInTheDocument();
    expect(search()).toEqual({ connect: 'remote_files' });
  });

  it("the Cancel of a former connect page's dialog over a page whose connector no service carries leaves that page standing, saying so", async () => {
    const { visit, search } = renderRoutedPage(
      { listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])) },
      { connect: 'acme_files' },
    );
    const former = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    visit({ connect: 'remote_files' });
    await cancelDialog(former);
    expect(await screen.findByText(NOT_INSTALLED)).toBeInTheDocument();
    expect(search()).toEqual({ connect: 'remote_files' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe("Install and connect on its connector's connect page", () => {
  const INSTALL = 'Install and connect Acme Mail';
  const made = {
    ...connection({ connection_id: 'mail-1', connector_id: 'acme_mail', way: 'key' }),
    ask_held: null,
    ask_closed: null,
  };

  const shared = { name: 'mail-1', shared_with: '*', visibility: 'shared' };

  /** Install and connect, through its Install step; `visited` is the page visited once it is open. */
  async function install(
    search: { connect?: string; ask?: string },
    {
      reload,
      visited,
      startConnect = vi.fn().mockResolvedValue(made),
      shareConnection = vi.fn().mockResolvedValue(shared),
    }: {
      reload?: typeof short;
      visited?: { connect: string; ask: string };
      startConnect?: Mock;
      shareConnection?: Mock;
    } = {},
  ) {
    const page = await pageBeforeInstall(
      mail,
      search,
      {
        startConnect,
        shareConnection,
        searchMarketplace: vi.fn().mockResolvedValue(searchPage([listing()])),
        getMarketplacePlugin: vi
          .fn()
          .mockResolvedValue(
            listingDetail([{ kind: 'mcp-server', name: 'acme_mail', connector: 'acme_mail' }]),
          ),
        previewMarketplaceInstall: vi.fn().mockResolvedValue({
          ref: 'acme/mail',
          version: '1.0.0',
          items: [],
          collisions: [],
          public_routes: [],
          new_public_routes: [],
          requires_public_acceptance: false,
          required_env: [],
          missing_env: [],
          delivery: 'package',
        }),
      },
      reload,
    );
    fireEvent.click(await screen.findByRole('button', { name: INSTALL }));
    if (visited !== undefined) page.visit(visited);
    fireEvent.click(await theDialog().findByRole('button', { name: /^Install/ }));
    await screen.findByRole('radiogroup', { name: WHO_LABEL });
    await readsDelivered();
    return { ...page, startConnect, shareConnection };
  }

  async function connectEveryone(): Promise<void> {
    fireEvent.click(theDialog().getByRole('radio', { name: EVERYONE }));
    fireEvent.click(theDialog().getByRole('button', { name: 'Continue' }));
    fireEvent.change(await theDialog().findByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(theDialog().getByRole('button', { name: 'Connect' }));
  }

  it('keeps its steps once the connector is listed, completes the ask of the link, and ends the page', async () => {
    const { startConnect, shareConnection, search } = await install({
      connect: 'acme_mail',
      ask: 'ask-9',
    });
    expect(openTitles()).toEqual([INSTALL]);
    await connectEveryone();
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_mail',
      fields: { key: 'k' },
      ask: 'ask-9',
    });
    expect(shareConnection).toHaveBeenCalledExactlyOnceWith('mail-1');
    await readsDelivered();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({});
  });

  it('whose reload fell short still reports it once the connector is listed', async () => {
    await install({ connect: 'acme_mail' }, { reload: short });
    expect(openTitles()).toEqual([INSTALL]);
    expect(theDialog().getByText('serve-a')).toBeInTheDocument();
  });

  it('gives way to the page after its Cancel', async () => {
    const { search } = await install({ connect: 'acme_mail', ask: 'ask-9' });
    fireEvent.click(theDialog().getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: 'Connect Acme Mail' })).toBeInTheDocument();
    expect(search()).toEqual({ connect: 'acme_mail', ask: 'ask-9' });
  });

  it('names no ask and leaves the page standing where the link names another connector', async () => {
    const { startConnect, search } = await install({ connect: 'nowhere', ask: 'ask-9' });
    await connectEveryone();
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_mail',
      fields: { key: 'k' },
    });
    expect(search()).toEqual({ connect: 'nowhere', ask: 'ask-9' });
  });

  it('ends the page as its connection is made; a refused share and its Cancel open nothing more', async () => {
    const { search } = await install(
      { connect: 'acme_mail', ask: 'ask-9' },
      { shareConnection: vi.fn().mockRejectedValue(new ApiError('share refused', 409)) },
    );
    await connectEveryone();
    expect(await theDialog().findByText(/share refused/)).toBeInTheDocument();
    expect(search()).toEqual({});
    await cancelDialog(screen.getByRole('dialog'));
    await readsDelivered();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/share refused|Connected\./)).not.toBeInTheDocument();
    expect(search()).toEqual({});
  });

  it("left while its share runs ends the page at its connection, and the share's end leaves its line", async () => {
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    const { search } = await install({ connect: 'acme_mail', ask: 'ask-9' }, { shareConnection });
    await connectEveryone();
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledExactlyOnceWith('mail-1');
    });
    await cancelDialog(screen.getByRole('dialog'));
    await readsDelivered();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({});
    await act(async () => {
      share.resolve(shared);
      await share.promise;
    });
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("left while its connect runs: the answer ends the page and closes the page's own dialog opened meanwhile", async () => {
    const connect = deferred<unknown>();
    const startConnect = vi.fn().mockReturnValue(connect.promise);
    const { search } = await install({ connect: 'acme_mail', ask: 'ask-9' }, { startConnect });
    await connectEveryone();
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledTimes(1);
    });
    fireEvent.click(theDialog().getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: 'Connect Acme Mail' })).toBeInTheDocument();
    expect(search()).toEqual({ connect: 'acme_mail', ask: 'ask-9' });
    await act(async () => {
      connect.resolve(made);
      await connect.promise;
    });
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({});
  });

  it('opened on the list carries the ask of a connect page visited since, and ends it', async () => {
    const { startConnect, search } = await install(
      {},
      { visited: { connect: 'acme_mail', ask: 'ask-9' } },
    );
    await connectEveryone();
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_mail',
      fields: { key: 'k' },
      ask: 'ask-9',
    });
    expect(search()).toEqual({});
  });
});

describe('a connect dialog opened on the list', () => {
  it('carries the ask of a connect page visited since, and ends it', async () => {
    const startConnect = vi
      .fn()
      .mockResolvedValue({ ...connection({ way: 'key' }), ask_held: null, ask_closed: null });
    const { visit, search } = renderRoutedPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector({ ways: keyWay })])),
      startConnect,
    });
    await readsDelivered();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
    visit({ connect: 'acme_files', ask: 'ask-9' });
    await readsDelivered();
    fireEvent.change(theDialog().getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(theDialog().getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_files',
      fields: { key: 'k' },
      ask: 'ask-9',
    });
    await readsDelivered();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({});
  });

  /** A connections read whose first answer is none, its second held until `release`, then `listed`. */
  function connectionsReadAgainHeld() {
    const again = deferred<ReturnType<typeof connectionsAnswer>>();
    const listed = connectionsAnswer([connection({ connection_id: 'conn-1' })]);
    const listConnections = vi
      .fn()
      .mockResolvedValueOnce(connectionsAnswer([]))
      .mockReturnValueOnce(again.promise)
      .mockResolvedValue(listed);
    const release = async (): Promise<void> => {
      await act(async () => {
        again.resolve(listed);
        await again.promise;
      });
      await readsDelivered();
    };
    return { listConnections, release };
  }

  it("that signed in by popup before the visit names no ask and leaves the page standing, and the page's dialog opens as Reconnect once the connections are read again", async () => {
    const popup = makeFakePopup();
    const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const { listConnections, release } = connectionsReadAgainHeld();
    const startConnect = vi
      .fn()
      .mockResolvedValue({ authorize_url: 'https://login.example.com/a' });
    const { visit, search } = renderRoutedPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector({ ways: oauthWay })])),
      listConnections,
      startConnect,
      completeOAuth: vi.fn().mockResolvedValue(signedIn('conn-1')),
    });
    await readsDelivered();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
    fireEvent.click(theDialog().getByRole('button', { name: /^Continue to/ }));
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(1);
    });
    await readsDelivered();
    visit({ connect: 'acme_files', ask: 'ask-9' });
    await act(async () => {
      postMessageFrom(popup, trustedCallback);
      await Promise.resolve();
    });
    await readsDelivered();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await release();
    expect(await screen.findByText('alice@acme.example')).toBeInTheDocument();
    expect(listConnections).toHaveBeenCalledTimes(2);
    const reconnect = await screen.findByRole('dialog', { name: 'Reconnect Acme Files' });
    expect(
      within(reconnect).getByRole('button', { name: 'Continue to Acme Files' }),
    ).toBeInTheDocument();
    expect(search()).toEqual({ connect: 'acme_files', ask: 'ask-9' });
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({ connector_id: 'acme_files' });
  });

  it("that submitted its form before the visit names no ask, and the page's dialog opens as Reconnect once the connections are read again", async () => {
    const connect = deferred<unknown>();
    const startConnect = vi.fn().mockReturnValue(connect.promise);
    const { listConnections, release } = connectionsReadAgainHeld();
    const { visit, search } = renderRoutedPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector({ ways: keyWay })])),
      listConnections,
      startConnect,
    });
    await readsDelivered();
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
    fireEvent.change(theDialog().getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(theDialog().getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledTimes(1);
    });
    visit({ connect: 'acme_files', ask: 'ask-9' });
    await act(async () => {
      connect.resolve({ ...connection({ way: 'key' }), ask_held: null, ask_closed: null });
      await connect.promise;
    });
    await readsDelivered();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await release();
    expect(await screen.findByRole('dialog', { name: 'Reconnect Acme Files' })).toBeInTheDocument();
    expect(search()).toEqual({ connect: 'acme_files', ask: 'ask-9' });
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_files',
      fields: { key: 'k' },
    });
  });
});

describe("the page's own dialog", () => {
  it('of a link naming another ask for the same connector is a new one, which the answer to the former ask leaves standing with its page', async () => {
    const connect = deferred<unknown>();
    const startConnect = vi.fn().mockReturnValue(connect.promise);
    const { visit, search } = renderRoutedPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector({ ways: keyWay })])),
        startConnect,
      },
      { connect: 'acme_files', ask: 'ask-1' },
    );
    const former = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(within(former).getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(former).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledExactlyOnceWith({
        connector_id: 'acme_files',
        fields: { key: 'k' },
        ask: 'ask-1',
      });
    });

    visit({ connect: 'acme_files', ask: 'ask-2' });
    await readsDelivered();
    expect(former).not.toBeInTheDocument();
    const own = screen.getByRole('dialog', { name: 'Connect Acme Files' });
    expect(within(own).getByLabelText('Key *')).toHaveValue('');

    await act(async () => {
      connect.resolve({ ...connection({ way: 'key' }), ask_held: null, ask_closed: null });
      await connect.promise;
    });
    await readsDelivered();
    expect(own).toBeInTheDocument();
    expect(search()).toEqual({ connect: 'acme_files', ask: 'ask-2' });
  });

  it('signs in by popup with the ask of the link and ends the page at its callback', async () => {
    const popup = makeFakePopup();
    const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const startConnect = vi
      .fn()
      .mockResolvedValue({ authorize_url: 'https://login.example.com/a' });
    const { search } = renderRoutedPage(
      {
        listConnectors: vi
          .fn()
          .mockResolvedValue(connectorsAnswer([connector({ ways: oauthWay })])),
        startConnect,
        completeOAuth: vi.fn().mockResolvedValue(signedIn('conn-1')),
      },
      { connect: 'acme_files', ask: 'ask-9' },
    );
    await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.click(theDialog().getByRole('button', { name: /^Continue to/ }));
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(1);
    });
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_files',
      ask: 'ask-9',
    });
    await act(async () => {
      postMessageFrom(popup, trustedCallback);
      await Promise.resolve();
    });
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    await readsDelivered();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({});
  });
});

describe('a sign-in returning to the page by redirect', () => {
  const files = connector({ ways: keyWay });

  /** The page at `connect` with the ask `ask-9`, returned to by a redirect whose stash kept `flow`. */
  function returnTo(
    connect: string,
    flow: StartedFlow,
    overrides: Parameters<typeof renderRoutedPage>[0] = {},
  ) {
    const path = `/connections?connect=${connect}&ask=ask-9`;
    window.sessionStorage.setItem(OAUTH_REDIRECT_STORAGE_KEY, JSON.stringify({ path, flow }));
    window.history.replaceState(
      null,
      '',
      `${path}&${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    return renderRoutedPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([files, mail])),
        completeOAuth: vi.fn().mockResolvedValue(signedIn('mail-1')),
        ...overrides,
      },
      { connect, ask: 'ask-9' },
    );
  }
  const ofMail: StartedFlow = { connector: 'acme_mail', ask: null, pendingAct: null };

  it("of another service, started where no service carries the page's connector, leaves the page standing and names no ask", async () => {
    const { search } = returnTo('nowhere', ofMail);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    await readsDelivered();
    expect(screen.queryByText('Connected. Your session continues.')).not.toBeInTheDocument();
    expect(search()).toEqual({ connect: 'nowhere', ask: 'ask-9' });
    expect(
      screen.getByText('No installed service carries the connector nowhere.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("of another service returning to a carried page leaves that page standing, and its dialog opens for the page's connector", async () => {
    const { search } = returnTo('acme_files', ofMail);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(search()).toEqual({ connect: 'acme_files', ask: 'ask-9' });
    expect(await screen.findByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
  });

  it("of the page's connector whose call named its ask ends the page, before the share it owes", async () => {
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-1'));
    const { search } = returnTo(
      'acme_files',
      { connector: 'acme_files', ask: 'ask-9', pendingAct: { kind: 'share' } },
      { completeOAuth, shareConnection },
    );
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledExactlyOnceWith('conn-1');
    });
    await readsDelivered();
    expect(search()).toEqual({});
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await act(async () => {
      share.resolve({ name: 'conn-1', shared_with: '*', visibility: 'shared' });
      await share.promise;
    });
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
  });

  it("of the page's connector whose call named no ask leaves the page standing, and its dialog opens as Reconnect once the connections are read again", async () => {
    let signedInYet = false;
    const listConnections = vi.fn(() =>
      Promise.resolve(connectionsAnswer(signedInYet ? [connection()] : [])),
    );
    const completeOAuth = vi.fn(() => {
      signedInYet = true;
      return Promise.resolve(signedIn('conn-1'));
    });
    const { search } = returnTo(
      'acme_files',
      { connector: 'acme_files', ask: null, pendingAct: null },
      { listConnections, completeOAuth },
    );
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(search()).toEqual({ connect: 'acme_files', ask: 'ask-9' });
    expect(await screen.findByRole('dialog', { name: 'Reconnect Acme Files' })).toBeInTheDocument();
  });

  it("that failed for another service opens the page's dialog without its notice, the notice standing on the page", async () => {
    returnTo('acme_files', ofMail, {
      completeOAuth: vi.fn().mockResolvedValue({ kind: 'failed', reason: 'denied' }),
    });
    const dialog = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    await readsDelivered();
    expect(within(dialog).queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(screen.getByText('Sign-in failed')).toBeInTheDocument();
  });
});

describe('a connect the person opened while a sign-in returning to the page still runs', () => {
  const acme = connector({ ways: keyWay });
  const held = connection({ way: 'key', kind: 'form' });

  /** The connect page of Acme Files with its returning sign-in in flight; `fail` ends that. */
  async function pageResuming(connections = [held], services = [acme]) {
    window.history.replaceState(
      null,
      '',
      `/connections?connect=acme_files&ask=ask-9&${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const completed = deferred<unknown>();
    const answer = { ...held, ask_held: null, ask_closed: null };
    const startConnect = vi.fn().mockResolvedValue(answer);
    const reconnectConnection = vi.fn().mockResolvedValue(answer);
    const page = renderRoutedPage(
      {
        completeOAuth: vi.fn().mockReturnValue(completed.promise),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer(services)),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer(connections)),
        startConnect,
        reconnectConnection,
      },
      { connect: 'acme_files', ask: 'ask-9' },
    );
    await readsDelivered();
    /** The sign-in fails, and the person's dialog stands. */
    const fail = async (): Promise<void> => {
      const theirs = screen.getByRole('dialog');
      await act(async () => {
        completed.resolve({ kind: 'failed', reason: 'denied' });
        await completed.promise;
      });
      await readsDelivered();
      expect(screen.getAllByRole('dialog')).toEqual([theirs]);
      expect(theirs).toBeInTheDocument();
    };
    return { ...page, startConnect, reconnectConnection, fail };
  }

  const submitKey = (name: string): void => {
    fireEvent.change(theDialog().getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(theDialog().getByRole('button', { name }));
  };

  it("on its service's card completes the ask of the link, and ends the page", async () => {
    const { startConnect, fail, search } = await pageResuming([]);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
    await fail();
    expect(screen.getByText('Sign-in failed')).toBeInTheDocument();
    expect(theDialog().queryByText('Sign-in failed')).not.toBeInTheDocument();
    submitKey('Connect');
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_files',
      fields: { key: 'k' },
      ask: 'ask-9',
    });
    await readsDelivered();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({});
  });

  it('on its row completes the ask of the link, and ends the page', async () => {
    const { reconnectConnection, fail, search } = await pageResuming();
    fireEvent.click(
      await within(part('Your connections')).findByRole('button', {
        name: 'Actions for Acme Files',
      }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reconnect' }));
    await fail();
    submitKey('Reconnect');
    await waitFor(() => {
      expect(reconnectConnection).toHaveBeenCalledExactlyOnceWith('conn-1', {
        fields: { key: 'k' },
        ask: 'ask-9',
      });
    });
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({});
  });

  it("on another service: the page's failed sign-in stands under the person's dialog until that connect's line replaces it; the page's dialog then opens plain", async () => {
    const { fail, search } = await pageResuming([], [acme, mail]);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Mail' }));
    await fail();
    expect(screen.getByText('Sign-in failed')).toBeInTheDocument();
    expect(theDialog().queryByText('Sign-in failed')).not.toBeInTheDocument();
    submitKey('Connect');
    expect(await screen.findByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
    expect(screen.getByText('Connected.')).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(search()).toEqual({ connect: 'acme_files', ask: 'ask-9' });
  });

  it("on a third service, where the sign-in was another service's: its failure is said while the person's dialog is open, until that connect's line replaces it", async () => {
    window.sessionStorage.setItem(
      OAUTH_REDIRECT_STORAGE_KEY,
      JSON.stringify({
        path: '/connections?connect=acme_files&ask=ask-9',
        flow: { connector: 'acme_mail', ask: null, pendingAct: null },
      }),
    );
    const drive = connector({ id: 'acme_drive', display_name: 'Acme Drive', ways: keyWay });
    const { fail, search } = await pageResuming([], [acme, mail, drive]);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Drive' }));
    await fail();
    expect(screen.getByText('Sign-in failed')).toBeInTheDocument();
    expect(screen.getByText('denied')).toBeInTheDocument();
    expect(theDialog().queryByText('Sign-in failed')).not.toBeInTheDocument();
    submitKey('Connect');
    expect(await screen.findByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
    expect(screen.getByText('Connected.')).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(search()).toEqual({ connect: 'acme_files', ask: 'ask-9' });
  });

  it("on another service, where no service carries the page's connector, replaces the sign-in's notice by its line, and one Dismiss ends that", async () => {
    const { fail } = await pageResuming([], [mail]);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Mail' }));
    await fail();
    expect(screen.getByText('Sign-in failed')).toBeInTheDocument();
    submitKey('Connect');
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notice' }));
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  it("on the page's service ends the failed sign-in's notice: the page visited again says nothing of it", async () => {
    const { fail, visit, search } = await pageResuming([]);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
    await fail();
    submitKey('Connect');
    await waitFor(() => {
      expect(search()).toEqual({});
    });
    visit({ connect: 'acme_files' });
    await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });
});
