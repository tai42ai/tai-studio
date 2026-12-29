/**
 * Install and connect: Install, the client credentials nobody can sign in without, Who uses
 * it, Connect, and the share act where
 * "Everyone" was chosen; the share confirmation's line under "Everyone" where a
 * shared connection of the service is listed; the share finished on the redirect
 * path, where a blocked popup sent the tab to the sign-in; no listing for a session that
 * may not install.
 */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog } from '@tai42/test-support';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { GENERIC_WORDS } from './connection-words';
import {
  EVERYONE,
  InstallAndConnectDialog,
  ONLY_ME,
  WHO_LABEL,
} from './install-and-connect-dialog';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  escapeDialog,
  type FakePopup,
  follows,
  fullProjection,
  installReceipt,
  listing,
  listingDetail,
  makeClient,
  makeFakePopup,
  postMessageFrom,
  pressInstall,
  readsDelivered,
  renderWithProviders,
  searchPage,
  signedIn,
  trustedCallback,
} from './test-utils';
import { renderPage, returnSignIn, signInFailed, stashSignIn, theirs } from './test-utils-page';

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

/** Arrive back from a blocked popup's sign-in with "Everyone" chosen: the stash and the forwarded result. */
function arriveWithPendingShare(): void {
  stashSignIn('/connectors', 'acme_mail', null, { kind: 'share' });
  returnSignIn();
}

describe('install and connect on the redirect path', () => {
  it('shares the connection the resumed sign-in made, then shows the line', async () => {
    arriveWithPendingShare();
    const shareConnection = vi.fn().mockResolvedValue(shared);
    renderPage({ completeOAuth: vi.fn().mockResolvedValue(signedIn('mail-1')), shareConnection });
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('mail-1');
    });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
  });

  it("shows the share's failure as the dialog shows it", async () => {
    arriveWithPendingShare();
    const shareConnection = vi.fn().mockRejectedValue(new Error('share refused'));
    renderPage({ completeOAuth: vi.fn().mockResolvedValue(signedIn('mail-1')), shareConnection });
    expect(await screen.findByText(/share refused/)).toBeInTheDocument();
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  it('makes no share where the stash carries no pending act', async () => {
    stashSignIn('/connectors', 'acme_mail', null);
    returnSignIn();
    const shareConnection = vi.fn();
    renderPage({ completeOAuth: vi.fn().mockResolvedValue(signedIn('mail-1')), shareConnection });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(shareConnection).not.toHaveBeenCalled();
  });
});

const mail = connector({
  id: 'acme_mail',
  display_name: 'Acme Mail',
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

/** The reads with Acme Mail's listing uninstalled, its install answering, and `overrides` on top. */
function installScene(overrides: Parameters<typeof renderPage>[0]) {
  return {
    listConnectors: vi
      .fn()
      .mockResolvedValueOnce(connectorsAnswer([]))
      .mockResolvedValue(connectorsAnswer([mail])),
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
    installMarketplacePlugin: vi.fn().mockResolvedValue(installReceipt()),
    ...overrides,
  };
}

function renderInstallScene(overrides: Parameters<typeof renderPage>[0]) {
  return renderPage(installScene(overrides));
}

/** Install Acme Mail in its open Install and connect; the dialog, at Who uses it. */
async function installOpened(): Promise<HTMLElement> {
  const dialog = await screen.findByRole('dialog', { name: 'Install and connect Acme Mail' });
  await pressInstall(dialog);
  await within(dialog).findByRole('radiogroup', { name: WHO_LABEL });
  return dialog;
}

/** Open Install and connect on Acme Mail and install it; the dialog, at Who uses it. */
async function installMail(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: 'Install and connect Acme Mail' }));
  return installOpened();
}

const shared = { name: 'mail-1', shared_with: '*', visibility: 'shared' };

/** The connect answer of Acme Mail's new connection. */
const made = {
  ...connection({ connection_id: 'mail-1', connector_id: 'acme_mail', way: 'key' }),
  ask_held: null,
  ask_closed: null,
  ask: null,
  ask_confirm: null,
};

/** At Who uses it, choose Everyone, and press Connect with a key; the dialog. */
async function connectForEveryone(dialog: HTMLElement): Promise<HTMLElement> {
  fireEvent.click(within(dialog).getByRole('radio', { name: EVERYONE }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
  fireEvent.change(await within(dialog).findByLabelText('Key'), { target: { value: 'k' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
  return dialog;
}

/** Install Acme Mail, choose Everyone, and press Connect with a key; the dialog. */
async function connectEveryone(): Promise<HTMLElement> {
  return connectForEveryone(await installMail());
}

describe('install and connect', () => {
  it('installs, asks who uses it, connects, then shares where Everyone was chosen', async () => {
    const installMarketplacePlugin = vi.fn().mockResolvedValue(installReceipt());
    const startConnect = vi.fn().mockResolvedValue({
      ...connection({ connection_id: 'mail-1', connector_id: 'acme_mail', way: 'key' }),
      ask_held: null,
      ask_closed: null,
      ask: null,
      ask_confirm: null,
    });
    const shareConnection = vi.fn().mockResolvedValue(shared);
    renderInstallScene({ installMarketplacePlugin, startConnect, shareConnection });
    const dialog = await installMail();
    expect(installMarketplacePlugin).toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('radio', { name: EVERYONE }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    fireEvent.change(await within(dialog).findByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('mail-1');
    });
    expect(startConnect).toHaveBeenCalledWith({
      connector_id: 'acme_mail',
      way: 'key',
      fields: { key: 'k' },
    });
  });

  it('installs the version the server picks, not the one published last', async () => {
    const previewMarketplaceInstall = vi.fn().mockResolvedValue({
      ref: 'acme/mail',
      version: '0.9.0',
      items: [],
      collisions: [],
      public_routes: [],
      new_public_routes: [],
      requires_public_acceptance: false,
      required_env: [],
      missing_env: [],
      delivery: 'package',
    });
    const installMarketplacePlugin = vi.fn().mockResolvedValue(installReceipt());
    renderInstallScene({ previewMarketplaceInstall, installMarketplacePlugin });
    await installMail();
    expect(previewMarketplaceInstall).toHaveBeenCalledWith(
      { ref: 'acme/mail', version: undefined },
      expect.anything(),
    );
    expect(installMarketplacePlugin).toHaveBeenCalledWith(
      expect.objectContaining({ ref: 'acme/mail', version: '0.9.0' }),
    );
  });

  it('whose reload fell short keeps its report through the steps after the install, until it is left', async () => {
    const receipt = installReceipt();
    const reload = {
      ...receipt.reload,
      awaiting_respawn: [{ name: 'serve-a', keys: ['TAI_KEY'] }],
    };
    renderInstallScene({
      installMarketplacePlugin: vi.fn().mockResolvedValue({ ...receipt, reload }),
    });
    const dialog = await installMail();
    expect(screen.getAllByText('serve-a')).toHaveLength(1);
    expect(screen.queryByText('Acme Mail was installed.')).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    expect(await within(dialog).findByLabelText('Key')).toBeInTheDocument();
    expect(within(dialog).getAllByText('serve-a')).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Install only' }));
    expect(screen.queryByText('serve-a')).not.toBeInTheDocument();
  });

  it('whose reload settled reports nothing after the install', async () => {
    renderInstallScene({});
    const dialog = await installMail();
    expect(within(dialog).queryByText(/only this worker reloaded/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument();
  });

  it('reconnects the private record the caller kept from before the uninstall, then shares it', async () => {
    const kept = connection({
      connection_id: 'mail-old',
      connector_id: 'acme_mail',
      way: 'key',
      kind: 'form',
      state: 'error',
      state_text: 'the key was refused',
    });
    const reconnectConnection = vi.fn().mockResolvedValue({
      ...kept,
      ask_held: null,
      ask_closed: null,
      ask: null,
      ask_confirm: null,
    });
    const startConnect = vi.fn();
    const shareConnection = vi.fn().mockResolvedValue(shared);
    renderInstallScene({
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([kept])),
      reconnectConnection,
      startConnect,
      shareConnection,
    });
    const dialog = await installMail();
    fireEvent.click(within(dialog).getByRole('radio', { name: EVERYONE }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    fireEvent.change(await within(dialog).findByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reconnect' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('mail-old');
    });
    expect(reconnectConnection).toHaveBeenCalledWith('mail-old', {
      way: 'key',
      fields: { key: 'k' },
    });
    expect(startConnect).not.toHaveBeenCalled();
  });

  it("ends the share's failure at its next press", async () => {
    const secondShare = deferred<unknown>();
    const shareConnection = vi
      .fn()
      .mockRejectedValueOnce(new Error('share refused'))
      .mockReturnValueOnce(secondShare.promise);
    renderInstallScene({
      startConnect: vi.fn().mockResolvedValue({
        ...connection({ connection_id: 'mail-1', connector_id: 'acme_mail', way: 'key' }),
        ask_held: null,
        ask_closed: null,
        ask: null,
        ask_confirm: null,
      }),
      shareConnection,
    });
    const dialog = await installMail();
    fireEvent.click(within(dialog).getByRole('radio', { name: EVERYONE }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    fireEvent.change(await within(dialog).findByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    expect(await within(dialog).findByText(/share refused/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share with everyone' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledTimes(2);
    });
    expect(within(dialog).queryByText(/share refused/)).not.toBeInTheDocument();
  });

  it('shares the connection already made at the next press after a refused share, connecting nothing anew', async () => {
    const startConnect = vi.fn().mockResolvedValue(made);
    const shareConnection = vi
      .fn()
      .mockRejectedValueOnce(new Error('share refused'))
      .mockRejectedValueOnce(new Error('share refused again'))
      .mockResolvedValue(shared);
    renderInstallScene({
      listConnectors: vi
        .fn()
        .mockResolvedValueOnce(connectorsAnswer([]))
        .mockResolvedValue(connectorsAnswer([{ ...mail, cardinality: 'many' }])),
      startConnect,
      shareConnection,
    });
    const dialog = await connectEveryone();
    expect(await within(dialog).findByText(/share refused/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share with everyone' }));
    expect(await within(dialog).findByText(/share refused again/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share with everyone' }));
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(dialog).not.toBeInTheDocument();
    expect(shareConnection.mock.calls).toEqual([['mail-1'], ['mail-1'], ['mail-1']]);
    expect(startConnect).toHaveBeenCalledTimes(1);
  });

  it('whose share goes through after its Cancel leaves the dialog opened after it open, and its line', async () => {
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    renderInstallScene({
      startConnect: vi.fn().mockResolvedValue({
        ...connection({ connection_id: 'mail-1', connector_id: 'acme_mail', way: 'key' }),
        ask_held: null,
        ask_closed: null,
        ask: null,
        ask_confirm: null,
      }),
      shareConnection,
    });
    const dialog = await installMail();
    fireEvent.click(within(dialog).getByRole('radio', { name: EVERYONE }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    fireEvent.change(await within(dialog).findByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('mail-1');
    });
    await cancelDialog(dialog);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Acme Mail' }));
    const opened = screen.getByRole('dialog', { name: 'Connect Acme Mail' });
    await act(async () => {
      share.resolve(shared);
      await share.promise;
    });
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Connect Acme Mail' })).toBe(opened);
  });

  it('owes no share over the connection the caller already shares', async () => {
    const own = connection({
      connection_id: 'mail-old',
      connector_id: 'acme_mail',
      way: 'key',
      kind: 'form',
      visibility: 'shared',
    });
    const reconnectConnection = vi
      .fn()
      .mockResolvedValue({ ...made, connection_id: 'mail-old', visibility: 'shared' });
    const shareConnection = vi.fn();
    renderInstallScene({
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([own])),
      reconnectConnection,
      shareConnection,
    });
    const dialog = await installMail();
    fireEvent.click(within(dialog).getByRole('radio', { name: EVERYONE }));
    expect(within(dialog).queryByText(/is already shared with everyone/)).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    fireEvent.change(await within(dialog).findByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reconnect' }));
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(reconnectConnection).toHaveBeenCalledTimes(1);
    expect(shareConnection).not.toHaveBeenCalled();
  });

  it("tells the connection made at the connect's answer, before the share", async () => {
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    const onConnected = vi.fn();
    const onFinished = vi.fn();
    renderWithProviders(
      <InstallAndConnectDialog
        listing={listing()}
        wordsOf={() => GENERIC_WORDS}
        connections={[]}
        shared={[]}
        onConnected={onConnected}
        onFinished={onFinished}
        onShareFailed={vi.fn()}
        onConnectFailed={vi.fn()}
        onNotConnected={vi.fn()}
        onInstallDone={vi.fn()}
        onInstallFailed={vi.fn()}
        onInstallReloadShort={vi.fn()}
        onCredentialsFailed={vi.fn()}
        onClose={vi.fn()}
      />,
      {
        client: makeClient(
          installScene({
            listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([mail])),
            startConnect: vi.fn().mockResolvedValue(made),
            shareConnection,
          }),
        ),
        projection: fullProjection(),
      },
    );
    await connectForEveryone(await installOpened());
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledExactlyOnceWith('mail-1');
    });
    const answer = {
      connectionId: 'mail-1',
      askHeld: null,
      askClosed: null,
      askConfirm: null,
      ask: null,
    };
    expect(onConnected).toHaveBeenCalledExactlyOnceWith(answer, 'acme_mail');
    expect(onFinished).not.toHaveBeenCalled();
    await act(async () => {
      share.resolve(shared);
      await share.promise;
    });
    await waitFor(() => {
      expect(onFinished).toHaveBeenCalledExactlyOnceWith(answer, 'acme_mail');
    });
    expect(onConnected).toHaveBeenCalledTimes(1);
  });

  it('closes once its share went through, leaving its line', async () => {
    renderInstallScene({
      startConnect: vi.fn().mockResolvedValue(made),
      shareConnection: vi.fn().mockResolvedValue(shared),
    });
    const dialog = await connectEveryone();
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(dialog).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the share it owes as the busy act of the step, in place of its Connect', async () => {
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    renderInstallScene({ startConnect: vi.fn().mockResolvedValue(made), shareConnection });
    const dialog = await connectEveryone();
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('mail-1');
    });
    const submit = within(dialog).getByRole('button', { name: 'Sharing…' });
    expect(submit).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(submit);
    await act(async () => {
      share.resolve(shared);
      await share.promise;
    });
    expect(shareConnection).toHaveBeenCalledTimes(1);
  });

  it('whose share the server refused while it is open shows the failure in the dialog alone, and leaves nothing on Cancel', async () => {
    renderInstallScene({
      startConnect: vi.fn().mockResolvedValue(made),
      shareConnection: vi.fn().mockRejectedValue(new Error('share refused')),
    });
    const dialog = await connectEveryone();
    expect(await within(dialog).findByText(/share refused/)).toBeInTheDocument();
    expect(screen.getAllByText(/share refused/)).toHaveLength(1);
    await cancelDialog(dialog);
    expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
  });

  it("ends a failed sign-in's notice as its connection is made, which a refused share does not bring back", async () => {
    returnSignIn();
    const completion = deferred<unknown>();
    renderInstallScene({
      completeOAuth: vi.fn().mockReturnValue(completion.promise),
      startConnect: vi.fn().mockResolvedValue(made),
      shareConnection: vi.fn().mockRejectedValue(new Error('share refused')),
    });
    const dialog = await installMail();
    await act(async () => {
      completion.resolve({ kind: 'failed', reason: 'denied' });
      await completion.promise;
    });
    const notice = await screen.findByText('Sign-in failed');
    expect(dialog).not.toContainElement(notice);
    await connectForEveryone(dialog);
    expect(await within(dialog).findByText(/share refused/)).toBeInTheDocument();
    expect(screen.getAllByText(/share refused/)).toHaveLength(1);
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    await cancelDialog(dialog);
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(screen.queryByText(/share refused/)).not.toBeInTheDocument();
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  it("whose share the server refused after its Cancel stands under the list's header", async () => {
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    renderInstallScene({ startConnect: vi.fn().mockResolvedValue(made), shareConnection });
    const dialog = await connectEveryone();
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('mail-1');
    });
    await cancelDialog(dialog);
    await act(async () => {
      share.reject(new Error('share refused'));
      await share.promise.catch(() => undefined);
    });
    const failure = await screen.findByText(/share refused/);
    expect(follows(screen.getByRole('heading', { name: 'Connectors' }), failure)).toBe(true);
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  /** Install Acme Mail, start its Connect step's sign-in, then close it; the popup it opened. */
  async function signInAtConnectStepThenClose(completeOAuth: Mock): Promise<FakePopup> {
    const popup = makeFakePopup();
    const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    renderInstallScene({
      listConnectors: vi
        .fn()
        .mockResolvedValueOnce(connectorsAnswer([]))
        .mockResolvedValue(
          connectorsAnswer([connector({ id: 'acme_mail', display_name: 'Acme Mail' })]),
        ),
      startConnect: vi
        .fn()
        .mockResolvedValue({ authorize_url: 'https://login.acme.example/a', flow_id: 'f' }),
      completeOAuth,
    });
    const dialog = await installMail();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(1);
    });
    await escapeDialog(dialog);
    return popup;
  }

  it('whose Connect step sign-in completes after its close leaves its line on the list, and no dialog', async () => {
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('mail-1'));
    const popup = await signInAtConnectStepThenClose(completeOAuth);
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("whose Connect step sign-in fails after its close leaves its notice under the list's header", async () => {
    const completeOAuth = vi.fn().mockResolvedValue({ kind: 'failed', reason: 'denied' });
    const popup = await signInAtConnectStepThenClose(completeOAuth);
    postMessageFrom(popup, trustedCallback);
    const notice = await screen.findByText('denied');
    expect(follows(screen.getByRole('heading', { name: 'Connectors' }), notice)).toBe(true);
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  /** Open Install and connect on Acme Mail, press Install, Cancel, then `end` the install. */
  async function endInstallAfterCancel(
    end: (install: ReturnType<typeof deferred<unknown>>) => void,
    overrides: Parameters<typeof renderPage>[0] = {},
  ): Promise<void> {
    const install = deferred<unknown>();
    renderInstallScene({
      installMarketplacePlugin: vi.fn().mockReturnValue(install.promise),
      ...overrides,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Install and connect Acme Mail' }));
    const dialog = await screen.findByRole('dialog', { name: 'Install and connect Acme Mail' });
    await pressInstall(dialog);
    await cancelDialog(dialog);
    await act(async () => {
      end(install);
      await install.promise.catch(() => undefined);
    });
    await readsDelivered();
  }

  const refuseInstallAfterCancel = (error: unknown): Promise<void> =>
    endInstallAfterCancel((install) => {
      install.reject(error);
    });

  it("whose install went through after its Cancel with a reload that fell short is reported under the list's header", async () => {
    const receipt = installReceipt();
    await endInstallAfterCancel((install) => {
      install.resolve({
        ...receipt,
        reload: { ...receipt.reload, awaiting_respawn: [{ name: 'serve-a', keys: ['TAI_KEY'] }] },
      });
    });
    const said = screen.getByText('Acme Mail was installed.');
    expect(follows(screen.getByRole('heading', { name: 'Connectors' }), said)).toBe(true);
    expect(screen.getByText('serve-a')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('whose install went through whole after its Cancel says nothing', async () => {
    await endInstallAfterCancel((install) => {
      install.resolve(installReceipt());
    });
    expect(screen.queryByText(/was installed/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('whose install went through whole after its Cancel ends the line before it and says nothing', async () => {
    returnSignIn();
    await endInstallAfterCancel(
      (install) => {
        expect(screen.getByText('denied')).toBeInTheDocument();
        install.resolve(installReceipt());
      },
      { completeOAuth: signInFailed() },
    );
    expect(screen.queryByText('denied')).not.toBeInTheDocument();
    expect(screen.queryByText(/was installed/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("whose install the server refused after its Cancel stands under the list's header", async () => {
    await refuseInstallAfterCancel(new Error('install refused'));
    const failure = await screen.findByText('Could not install Acme Mail: install refused');
    expect(follows(screen.getByRole('heading', { name: 'Connectors' }), failure)).toBe(true);
  });

  it("whose install the marketplace refused as not configured after its Cancel shows the marketplace's note under the list's header", async () => {
    await refuseInstallAfterCancel(
      new ApiError(
        'the marketplace install store is not configured',
        501,
        'marketplace-not-configured',
      ),
    );
    const note = await screen.findByText('Marketplace installs is not configured');
    expect(follows(screen.getByRole('heading', { name: 'Connectors' }), note)).toBe(true);
    expect(screen.queryByText('Connections is not configured')).not.toBeInTheDocument();
  });

  it('whose install the server refused while it is open shows the failure in the dialog alone', async () => {
    renderInstallScene({
      installMarketplacePlugin: vi.fn().mockRejectedValue(new Error('install refused')),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Install and connect Acme Mail' }));
    const dialog = await screen.findByRole('dialog', { name: 'Install and connect Acme Mail' });
    await pressInstall(dialog);
    expect(await within(dialog).findByText(/install refused/)).toBeInTheDocument();
    expect(screen.getAllByText(/install refused/)).toHaveLength(1);
  });

  it("shows the kept record's state badge and its text over its Reconnect step", async () => {
    const kept = connection({
      connection_id: 'mail-old',
      connector_id: 'acme_mail',
      way: 'key',
      kind: 'form',
      state: 'error',
      state_text: 'the key was refused',
    });
    renderInstallScene({ listConnections: vi.fn().mockResolvedValue(connectionsAnswer([kept])) });
    const dialog = await installMail();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    expect(await within(dialog).findByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
    expect(within(dialog).getByText('Error')).toBeInTheDocument();
    expect(within(dialog).getByText('the key was refused')).toBeInTheDocument();
  });

  describe('for a member who may not share with everyone', () => {
    const REFUSAL = 'Test Person may not share with everyone';

    it('refuses the choice of Everyone, saying why', async () => {
      renderInstallScene({
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: false }),
      });
      const dialog = await installMail();
      const everyone = within(dialog).getByRole('radio', { name: EVERYONE });
      expect(everyone).toHaveAttribute('aria-disabled', 'true');
      expect(everyone).toHaveAccessibleDescription(REFUSAL);
      fireEvent.click(everyone);
      expect(within(dialog).getByRole('radio', { name: ONLY_ME })).toBeChecked();
    });

    it('goes on for the member alone where the refusal is read after Everyone was chosen', async () => {
      const limits = deferred<{ share_with_everyone: boolean }>();
      const shareConnection = vi.fn();
      renderInstallScene({
        getMyLimits: vi.fn().mockReturnValue(limits.promise),
        startConnect: vi.fn().mockResolvedValue(made),
        shareConnection,
      });
      const dialog = await installMail();
      const everyone = () => within(dialog).getByRole('radio', { name: EVERYONE });
      fireEvent.click(everyone());
      expect(everyone()).toBeChecked();
      await act(async () => {
        limits.resolve({ share_with_everyone: false });
        await limits.promise;
      });
      expect(everyone()).toHaveAccessibleDescription(REFUSAL);
      expect(within(dialog).getByRole('radio', { name: ONLY_ME })).toBeChecked();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
      fireEvent.change(await within(dialog).findByLabelText('Key'), { target: { value: 'k' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      expect(shareConnection).not.toHaveBeenCalled();
    });
  });

  it("puts the share confirmation's line directly under the Everyone radio where a shared one is listed", async () => {
    renderInstallScene({
      listConnections: vi
        .fn()
        .mockResolvedValue(connectionsAnswer([{ ...theirs, connector_id: 'acme_mail' }])),
    });
    const dialog = await installMail();
    const line = within(dialog).getByText(
      'This replaces the shared account bob@acme.example, owned by Alice: it is revoked, and its owner reads why on their Connectors screen. Everyone without their own account switches to yours.',
    );
    const group = within(dialog).getByRole('radiogroup', { name: WHO_LABEL });
    const radios = within(group).getAllByRole('radio');
    expect(radios.at(-1)).toBe(within(group).getByRole('radio', { name: EVERYONE }));
    expect(group.parentElement?.nextElementSibling).toBe(line);
  });

  describe('of a connector people sign in to', () => {
    const signInMail = connector({ id: 'acme_mail', display_name: 'Acme Mail' });
    const discovery = (facts: {
      automatic_client?: 'none' | 'document';
      client_set?: boolean;
    }) => ({
      authorization_servers: ['https://login.acme.example'],
      automatic_client: 'none' as const,
      client_set: false,
      redirect_uris: ['https://studio.example/callback'],
      ...facts,
    });
    const NOBODY = 'No one can sign in until an administrator sets client credentials.';

    /** Open Install and connect on Acme Mail and install it; the dialog. */
    async function installSignIn(
      overrides: Parameters<typeof renderPage>[0],
    ): Promise<HTMLElement> {
      renderInstallScene({
        listConnectors: vi
          .fn()
          .mockResolvedValueOnce(connectorsAnswer([]))
          .mockResolvedValue(connectorsAnswer([signInMail])),
        ...overrides,
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Install and connect Acme Mail' }));
      const dialog = await screen.findByRole('dialog', { name: 'Install and connect Acme Mail' });
      await pressInstall(dialog);
      return dialog;
    }

    it('asks for its client credentials where nobody can sign in without them, then who uses it', async () => {
      const setVendorApp = vi.fn().mockResolvedValue({
        client_id: 'the-id',
        issuer: 'https://login.acme.example',
        secret_set: false,
        token_endpoint_auth_method: 'none',
      });
      const dialog = await installSignIn({
        getVendorAppDiscovery: vi.fn().mockResolvedValue(discovery({})),
        setVendorApp,
      });
      expect(await within(dialog).findByText(NOBODY)).toBeInTheDocument();
      expect(within(dialog).getByText('Client credentials')).toBeInTheDocument();
      const id = await within(dialog).findByLabelText('Client ID');
      await waitFor(() => {
        expect(id).toBeEnabled();
      });
      fireEvent.change(id, { target: { value: 'the-id' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(
        await within(dialog).findByRole('radiogroup', { name: WHO_LABEL }),
      ).toBeInTheDocument();
      expect(setVendorApp).toHaveBeenCalledTimes(1);
      expect(within(dialog).queryByText(NOBODY)).not.toBeInTheDocument();
    });

    it('keeps a refused save in its form', async () => {
      const dialog = await installSignIn({
        getVendorAppDiscovery: vi.fn().mockResolvedValue(discovery({})),
        setVendorApp: vi.fn().mockRejectedValue(new ApiError('the client was refused', 409)),
      });
      const id = await within(dialog).findByLabelText('Client ID');
      await waitFor(() => {
        expect(id).toBeEnabled();
      });
      fireEvent.change(id, { target: { value: 'the-id' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(await within(dialog).findByText(/the client was refused/)).toBeInTheDocument();
      expect(screen.getAllByText(/the client was refused/)).toHaveLength(1);
      expect(within(dialog).getByText(NOBODY)).toBeInTheDocument();
    });

    it('is left installed, without a client, by Install only', async () => {
      const dialog = await installSignIn({
        getVendorAppDiscovery: vi.fn().mockResolvedValue(discovery({})),
      });
      await within(dialog).findByText(NOBODY);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Install only' }));
      await waitFor(() => {
        expect(dialog).not.toBeInTheDocument();
      });
      expect(await screen.findByRole('link', { name: 'Acme Mail' })).toBeInTheDocument();
    });

    it.each([
      ['registers by itself', { automatic_client: 'document' as const }],
      ['has its client set', { client_set: true }],
    ])('goes on to who uses it where the sign-in %s', async (_name, facts) => {
      const dialog = await installSignIn({
        getVendorAppDiscovery: vi.fn().mockResolvedValue(discovery(facts)),
        getVendorApp: vi.fn().mockResolvedValue({
          client_id: 'the-id',
          issuer: 'https://login.acme.example',
          secret_set: false,
          token_endpoint_auth_method: 'none',
        }),
      });
      expect(
        await within(dialog).findByRole('radiogroup', { name: WHO_LABEL }),
      ).toBeInTheDocument();
      expect(within(dialog).queryByText('Client credentials')).not.toBeInTheDocument();
    });

    it('says a sign-in that cannot be looked up, and looks again at Retry', async () => {
      const dialog = await installSignIn({
        getVendorAppDiscovery: vi
          .fn()
          .mockRejectedValueOnce(new ApiError('the sign-in service is away', 502))
          .mockResolvedValue(discovery({})),
      });
      expect(await within(dialog).findByText(/the sign-in service is away/)).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Install only' })).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Retry' }));
      expect(await within(dialog).findByText(NOBODY)).toBeInTheDocument();
    });
  });

  it('lists no uninstalled listing to a session that may not install', async () => {
    const searchMarketplace = vi.fn().mockResolvedValue(searchPage([listing()]));
    renderPage({ searchMarketplace }, { admin: false });
    expect(await screen.findByText('No connectors yet.')).toBeInTheDocument();
    expect(searchMarketplace).not.toHaveBeenCalled();
  });
});
