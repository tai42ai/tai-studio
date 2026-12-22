/**
 * Install and connect: Install, Who uses it, Connect, and the share act where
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
import { EVERYONE, InstallAndConnectDialog, WHO_LABEL } from './install-and-connect-dialog';
import { OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS } from './oauth';
import { SERVICES_EMPTY } from './services-panel';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  type FakePopup,
  follows,
  fullProjection,
  installReceipt,
  listing,
  listingDetail,
  makeClient,
  makeFakePopup,
  postMessageFrom,
  readsDelivered,
  renderWithProviders,
  searchPage,
  signedIn,
  trustedCallback,
} from './test-utils';
import {
  renderPage,
  renderRoutedPage,
  returnSignIn,
  signInFailed,
  theirs,
} from './test-utils-page';

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

/** Arrive back from a blocked popup's sign-in with "Everyone" chosen: the stash and the forwarded result. */
function arriveWithPendingShare(): void {
  window.sessionStorage.setItem(
    OAUTH_REDIRECT_STORAGE_KEY,
    JSON.stringify({
      path: '/connections',
      flow: { connector: 'acme_mail', ask: null, pendingAct: { kind: 'share' } },
    }),
  );
  window.history.replaceState(
    null,
    '',
    `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
  );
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
    window.sessionStorage.setItem(
      OAUTH_REDIRECT_STORAGE_KEY,
      JSON.stringify({
        path: '/connections',
        flow: { connector: 'acme_mail', ask: null, pendingAct: null },
      }),
    );
    window.history.replaceState(
      null,
      '',
      `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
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
      fields: [{ key: 'key', label: 'Key', required: true, secret: true, target: 'header' }],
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
  fireEvent.click(await within(dialog).findByRole('button', { name: /^Install/ }));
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
};

/** At Who uses it, choose Everyone, and press Connect with a key; the dialog. */
async function connectForEveryone(dialog: HTMLElement): Promise<HTMLElement> {
  fireEvent.click(within(dialog).getByRole('radio', { name: EVERYONE }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
  fireEvent.change(await within(dialog).findByLabelText('Key *'), { target: { value: 'k' } });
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
    });
    const shareConnection = vi.fn().mockResolvedValue(shared);
    renderInstallScene({ installMarketplacePlugin, startConnect, shareConnection });
    const dialog = await installMail();
    expect(installMarketplacePlugin).toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('radio', { name: EVERYONE }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    fireEvent.change(await within(dialog).findByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('mail-1');
    });
    expect(startConnect).toHaveBeenCalledWith({ connector_id: 'acme_mail', fields: { key: 'k' } });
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
    expect(await within(dialog).findByLabelText('Key *')).toBeInTheDocument();
    expect(within(dialog).getAllByText('serve-a')).toHaveLength(1);
    await cancelDialog(dialog);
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
    const reconnectConnection = vi
      .fn()
      .mockResolvedValue({ ...kept, ask_held: null, ask_closed: null });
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
    fireEvent.change(await within(dialog).findByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reconnect' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('mail-old');
    });
    expect(reconnectConnection).toHaveBeenCalledWith('mail-old', { fields: { key: 'k' } });
    expect(startConnect).not.toHaveBeenCalled();
  });

  it("ends the share's failure at the next Connect of the same step", async () => {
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
      }),
      shareConnection,
    });
    const dialog = await installMail();
    fireEvent.click(within(dialog).getByRole('radio', { name: EVERYONE }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    fireEvent.change(await within(dialog).findByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    expect(await within(dialog).findByText(/share refused/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^(Connect|Reconnect)$/ }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledTimes(2);
    });
    expect(within(dialog).queryByText(/share refused/)).not.toBeInTheDocument();
  });

  it('whose share goes through after its Cancel leaves the dialog opened after it open, and its line', async () => {
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    renderInstallScene({
      startConnect: vi.fn().mockResolvedValue({
        ...connection({ connection_id: 'mail-1', connector_id: 'acme_mail', way: 'key' }),
        ask_held: null,
        ask_closed: null,
      }),
      shareConnection,
    });
    const dialog = await installMail();
    fireEvent.click(within(dialog).getByRole('radio', { name: EVERYONE }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    fireEvent.change(await within(dialog).findByLabelText('Key *'), { target: { value: 'k' } });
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

  it("tells the connection made at the connect's answer, before the share", async () => {
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    const onConnected = vi.fn();
    const onFinished = vi.fn();
    renderWithProviders(
      <InstallAndConnectDialog
        listing={listing()}
        ask={null}
        wordsOf={() => GENERIC_WORDS}
        yours={[]}
        shared={[]}
        onConnected={onConnected}
        onFinished={onFinished}
        onShareFailed={vi.fn()}
        onConnectFailed={vi.fn()}
        onNotConnected={vi.fn()}
        onInstallDone={vi.fn()}
        onInstallFailed={vi.fn()}
        onInstallReloadShort={vi.fn()}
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
    const answer = { connectionId: 'mail-1', askHeld: null, askClosed: null, ask: null };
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

  it('holds its Connect, showing it busy, while the share it owes runs', async () => {
    const share = deferred<unknown>();
    const shareConnection = vi.fn().mockReturnValue(share.promise);
    renderInstallScene({ startConnect: vi.fn().mockResolvedValue(made), shareConnection });
    const dialog = await connectEveryone();
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('mail-1');
    });
    const submit = within(dialog).getByRole('button', { name: 'Connecting…' });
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
    returnSignIn('connect=acme_mail');
    const { search } = renderRoutedPage(
      installScene({
        completeOAuth: signInFailed(),
        startConnect: vi.fn().mockResolvedValue(made),
        shareConnection: vi.fn().mockRejectedValue(new Error('share refused')),
      }),
      { connect: 'acme_mail' },
    );
    const notice = await screen.findByText('Sign-in failed');
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), notice)).toBe(true);
    const dialog = await connectEveryone();
    expect(await within(dialog).findByText(/share refused/)).toBeInTheDocument();
    expect(screen.getAllByText(/share refused/)).toHaveLength(1);
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(search()).toEqual({});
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
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), failure)).toBe(true);
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  /** Install Acme Mail, start its Connect step's sign-in, then Cancel; the popup it opened. */
  async function signInAtConnectStepThenCancel(completeOAuth: Mock): Promise<FakePopup> {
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
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Continue to Acme Mail' }));
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(1);
    });
    await cancelDialog(dialog);
    return popup;
  }

  it('whose Connect step sign-in completes after its Cancel leaves its line on the list, and no dialog', async () => {
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('mail-1'));
    const popup = await signInAtConnectStepThenCancel(completeOAuth);
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("whose Connect step sign-in fails after its Cancel leaves its notice under the list's header", async () => {
    const completeOAuth = vi.fn().mockResolvedValue({ kind: 'failed', reason: 'denied' });
    const popup = await signInAtConnectStepThenCancel(completeOAuth);
    postMessageFrom(popup, trustedCallback);
    const notice = await screen.findByText('denied');
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), notice)).toBe(true);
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
    fireEvent.click(await within(dialog).findByRole('button', { name: /^Install/ }));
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
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), said)).toBe(true);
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
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), failure)).toBe(true);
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
    expect(follows(screen.getByRole('heading', { name: 'Connections' }), note)).toBe(true);
    expect(screen.queryByText('Connections is not configured')).not.toBeInTheDocument();
  });

  it('whose install the server refused while it is open shows the failure in the dialog alone', async () => {
    renderInstallScene({
      installMarketplacePlugin: vi.fn().mockRejectedValue(new Error('install refused')),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Install and connect Acme Mail' }));
    const dialog = await screen.findByRole('dialog', { name: 'Install and connect Acme Mail' });
    fireEvent.click(await within(dialog).findByRole('button', { name: /^Install/ }));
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

  it("puts the share confirmation's line directly under the Everyone radio where a shared one is listed", async () => {
    renderInstallScene({
      listConnections: vi
        .fn()
        .mockResolvedValue(connectionsAnswer([{ ...theirs, connector_id: 'acme_mail' }])),
    });
    const dialog = await installMail();
    const line = within(dialog).getByText(
      'Acme Mail is already shared with everyone, as bob@acme.example. Sharing yours replaces that connection: it is revoked, and its owner reads why on their Connections screen.',
    );
    const group = within(dialog).getByRole('radiogroup', { name: WHO_LABEL });
    const radios = within(group).getAllByRole('radio');
    expect(radios.at(-1)).toBe(within(group).getByRole('radio', { name: EVERYONE }));
    expect(group.parentElement?.nextElementSibling).toBe(line);
  });

  it('lists no uninstalled listing to a session that may not install', async () => {
    const searchMarketplace = vi.fn().mockResolvedValue(searchPage([listing()]));
    renderPage({ searchMarketplace }, { admin: false });
    expect(await screen.findByText(SERVICES_EMPTY)).toBeInTheDocument();
    expect(searchMarketplace).not.toHaveBeenCalled();
  });
});
