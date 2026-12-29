/**
 * A connect page beside the dialogs a person opens on it: its own dialog opens once, when the
 * connector is read and the caller's connections are known — landed, and not being read
 * again —, never while a redirect sign-in is still being resumed or a dialog the person
 * opened is open; every connect call made to that connector while the page stands carries the
 * link's ask, and the connection made whose call named that ask, from whichever dialog, ends
 * the page and leaves the person on the connector's.
 */
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog } from '@tai42/test-support';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { StartedFlow } from './oauth-callback';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  makeFakePopup,
  postMessageFrom,
  readsDelivered,
  signedIn,
  trustedCallback,
} from './test-utils';
import { pressPageConnect, renderRoutedPage, returnSignIn, stashSignIn } from './test-utils-page';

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
const mail = connector({ id: 'acme_mail', display_name: 'Acme Mail', ways: keyWay });
const oauthWay = [{ id: 'oauth', label: 'Sign in', kind: 'oauth' as const, fields: [] }];

const theDialog = () => within(screen.getByRole('dialog'));

describe('a connect page whose connector is not in reach', () => {
  it("stands, saying so, in place of a former connect page's dialog", async () => {
    const { visit, search } = renderRoutedPage(
      { listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])) },
      { connector: 'acme_files', connect: 1 },
    );
    await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    visit({ connector: 'remote_files', connect: 1 });
    expect(
      await screen.findByText('This connector is not yours or does not exist.'),
    ).toBeInTheDocument();
    expect(search()).toEqual({ connector: 'remote_files', connect: 1 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('a connect dialog opened on the list', () => {
  it("gives way to the dialog of a connect page visited since, which carries that link's ask", async () => {
    const startConnect = vi.fn().mockResolvedValue({
      ...connection({ way: 'key' }),
      ask_held: null,
      ask_closed: null,
      ask: 'ask-9',
      ask_confirm: null,
    });
    const { visit, search } = renderRoutedPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector({ ways: keyWay })])),
      startConnect,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Files' }));
    const former = screen.getByRole('dialog', { name: 'Connect Acme Files' });
    visit({ connector: 'acme_files', connect: 1, ask: 'ask-9' });
    expect(former).not.toBeInTheDocument();
    await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(theDialog().getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(theDialog().getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_files',
      way: 'key',
      fields: { key: 'k' },
      ask: 'ask-9',
    });
    await readsDelivered();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({ connector: 'acme_files' });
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
      { connector: 'acme_files', connect: 1, ask: 'ask-1' },
    );
    const former = await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.change(within(former).getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(former).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledExactlyOnceWith({
        connector_id: 'acme_files',
        way: 'key',
        fields: { key: 'k' },
        ask: 'ask-1',
      });
    });

    visit({ connector: 'acme_files', connect: 1, ask: 'ask-2' });
    await readsDelivered();
    expect(former).not.toBeInTheDocument();
    const own = screen.getByRole('dialog', { name: 'Connect Acme Files' });
    expect(within(own).getByLabelText('Key')).toHaveValue('');

    await act(async () => {
      connect.resolve({
        ...connection({ way: 'key' }),
        ask_held: null,
        ask_closed: null,
        ask: 'ask-1',
        ask_confirm: null,
      });
      await connect.promise;
    });
    await readsDelivered();
    expect(own).toBeInTheDocument();
    expect(search()).toEqual({ connector: 'acme_files', connect: 1, ask: 'ask-2' });
  });

  it.each([
    ['an ask leaves the page standing', { ask: 'ask-9' }, true],
    ['no ask ends the connect page', {}, false],
  ] as const)('closed over a link naming %s', async (_name, named, stands) => {
    const link = { connector: 'acme_files', connect: 1, ...named } as const;
    const { search } = renderRoutedPage(
      { listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])) },
      link,
    );
    await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    await cancelDialog(screen.getByRole('dialog'));
    await readsDelivered();
    expect(search()).toEqual(stands ? link : { connector: 'acme_files' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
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
        completeOAuth: vi.fn().mockResolvedValue(signedIn('conn-1', 'ask-9')),
      },
      { connector: 'acme_files', connect: 1, ask: 'ask-9' },
    );
    await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    fireEvent.click(theDialog().getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(1);
    });
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_files',
      way: 'oauth',
      ask: 'ask-9',
    });
    await act(async () => {
      postMessageFrom(popup, trustedCallback);
      await Promise.resolve();
    });
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    await readsDelivered();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({ connector: 'acme_files' });
  });
});

describe('a sign-in returning to the page by redirect', () => {
  const files = connector({ ways: keyWay });

  /** The connect page of `connectorId` with the ask `ask-9`, returned to by a redirect whose stash kept `flow`. */
  function returnTo(
    connectorId: string,
    flow: StartedFlow,
    overrides: Parameters<typeof renderRoutedPage>[0] = {},
  ) {
    const query = `connector=${connectorId}&connect=1&ask=ask-9`;
    stashSignIn(`/connectors?${query}`, flow.connector, flow.ask, flow.pendingAct);
    returnSignIn(query);
    return renderRoutedPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([files, mail])),
        completeOAuth: vi.fn().mockResolvedValue(signedIn('mail-1')),
        ...overrides,
      },
      { connector: connectorId, connect: 1, ask: 'ask-9' },
    );
  }
  const ofMail: StartedFlow = { connector: 'acme_mail', ask: null, pendingAct: null };

  it("of another service, started where the page's connector is not in reach, leaves the page standing and names no ask", async () => {
    const { search } = returnTo('nowhere', ofMail);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    await readsDelivered();
    expect(screen.queryByText('Connected. Your session continues.')).not.toBeInTheDocument();
    expect(search()).toEqual({ connector: 'nowhere', connect: 1, ask: 'ask-9' });
    expect(screen.getByText('This connector is not yours or does not exist.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("of another service returning to a page in reach leaves that page standing, and its dialog opens for the page's connector", async () => {
    const { search } = returnTo('acme_files', ofMail);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(search()).toEqual({ connector: 'acme_files', connect: 1, ask: 'ask-9' });
    expect(await screen.findByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
  });

  it("of the page's connector whose call named its ask ends the page, before the share it owes", async () => {
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-1', 'ask-9'));
    const { search } = returnTo(
      'acme_files',
      { connector: 'acme_files', ask: 'ask-9', pendingAct: { kind: 'share' } },
      { completeOAuth, shareConnection },
    );
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledExactlyOnceWith('conn-1');
    });
    await readsDelivered();
    expect(search()).toEqual({ connector: 'acme_files' });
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
    expect(search()).toEqual({ connector: 'acme_files', connect: 1, ask: 'ask-9' });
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
  async function pageResuming(connections = [held]) {
    returnSignIn('connector=acme_files&connect=1&ask=ask-9');
    const completed = deferred<unknown>();
    const answer = { ...held, ask_held: null, ask_closed: null, ask: 'ask-9', ask_confirm: null };
    const startConnect = vi.fn().mockResolvedValue(answer);
    const reconnectConnection = vi.fn().mockResolvedValue(answer);
    const page = renderRoutedPage(
      {
        completeOAuth: vi.fn().mockReturnValue(completed.promise),
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([acme])),
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer(connections)),
        startConnect,
        reconnectConnection,
      },
      { connector: 'acme_files', connect: 1, ask: 'ask-9' },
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
    fireEvent.change(theDialog().getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(theDialog().getByRole('button', { name }));
  };

  it("from the page's first act completes the ask of the link, and ends the page", async () => {
    const { startConnect, fail, search } = await pageResuming([]);
    await pressPageConnect();
    await fail();
    expect(screen.getByText('Sign-in failed')).toBeInTheDocument();
    expect(theDialog().queryByText('Sign-in failed')).not.toBeInTheDocument();
    submitKey('Connect');
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_files',
      way: 'key',
      fields: { key: 'k' },
      ask: 'ask-9',
    });
    await readsDelivered();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({ connector: 'acme_files' });
  });

  it('from the menu completes the ask of the link, and ends the page', async () => {
    const { reconnectConnection, fail, search } = await pageResuming();
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Actions for Acme Files',
      }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reconnect' }));
    await fail();
    submitKey('Reconnect');
    await waitFor(() => {
      expect(reconnectConnection).toHaveBeenCalledExactlyOnceWith('conn-1', {
        way: 'key',
        fields: { key: 'k' },
        ask: 'ask-9',
      });
    });
    expect(await screen.findByText('Connected. Your session continues.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(search()).toEqual({ connector: 'acme_files' });
  });

  it("on the page's service ends the failed sign-in's notice: the page visited again says nothing of it", async () => {
    const { fail, visit, search } = await pageResuming([]);
    await pressPageConnect();
    await fail();
    submitKey('Connect');
    await waitFor(() => {
      expect(search()).toEqual({ connector: 'acme_files' });
    });
    visit({ connector: 'acme_files', connect: 1 });
    await screen.findByRole('dialog', { name: 'Connect Acme Files' });
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });
});
