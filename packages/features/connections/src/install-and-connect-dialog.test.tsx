/**
 * Install and connect: Install, Who uses it, Connect, and the share act where
 * "Everyone" was chosen; the share confirmation's line under "Everyone" where a
 * shared connection of the service is listed; the share finished on the redirect
 * path, where a blocked popup sent the tab to the sign-in; no listing for a session that
 * may not install.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EVERYONE } from './install-and-connect-dialog';
import { OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS } from './oauth';
import { SERVICES_EMPTY } from './services-panel';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  installReceipt,
  listing,
  listingDetail,
  searchPage,
} from './test-utils';
import { renderPage, theirs } from './test-utils-page';

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

/** Arrive back from a blocked popup's sign-in with "Everyone" chosen: the stash and the forwarded result. */
function arriveWithPendingShare(): void {
  window.sessionStorage.setItem(
    OAUTH_REDIRECT_STORAGE_KEY,
    JSON.stringify({ path: '/connections', pendingAct: { kind: 'share' } }),
  );
  window.history.replaceState(
    null,
    '',
    `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
  );
}

const signedIn = {
  kind: 'success',
  connection_id: 'mail-1',
  return_url: '/connections',
  ask_held: null,
  ask_closed: null,
};

describe('install and connect on the redirect path', () => {
  it('shares the connection the resumed sign-in made, then shows the line', async () => {
    arriveWithPendingShare();
    const shareConnection = vi
      .fn()
      .mockResolvedValue({ name: 'mail-1', shared_with: '*', visibility: 'shared' });
    renderPage({ completeOAuth: vi.fn().mockResolvedValue(signedIn), shareConnection });
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('mail-1');
    });
    expect(await screen.findByText('Connected successfully.')).toBeInTheDocument();
  });

  it("shows the share's failure as the dialog shows it", async () => {
    arriveWithPendingShare();
    const shareConnection = vi.fn().mockRejectedValue(new Error('share refused'));
    renderPage({ completeOAuth: vi.fn().mockResolvedValue(signedIn), shareConnection });
    expect(await screen.findByText(/share refused/)).toBeInTheDocument();
    expect(screen.queryByText('Connected successfully.')).not.toBeInTheDocument();
  });

  it('makes no share where the stash carries no pending act', async () => {
    window.sessionStorage.setItem(
      OAUTH_REDIRECT_STORAGE_KEY,
      JSON.stringify({ path: '/connections', pendingAct: null }),
    );
    window.history.replaceState(
      null,
      '',
      `/connections?${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
    const shareConnection = vi.fn();
    renderPage({ completeOAuth: vi.fn().mockResolvedValue(signedIn), shareConnection });
    expect(await screen.findByText('Connected successfully.')).toBeInTheDocument();
    expect(shareConnection).not.toHaveBeenCalled();
  });
});

describe('install and connect', () => {
  it('installs, asks who uses it, connects, then shares where Everyone was chosen', async () => {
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
    const listConnectors = vi
      .fn()
      .mockResolvedValueOnce(connectorsAnswer([]))
      .mockResolvedValue(connectorsAnswer([mail]));
    const installMarketplacePlugin = vi.fn().mockResolvedValue(installReceipt());
    const startConnect = vi.fn().mockResolvedValue({
      ...connection({ connection_id: 'mail-1', connector_id: 'acme_mail', way: 'key' }),
      ask_held: null,
      ask_closed: null,
    });
    const shareConnection = vi
      .fn()
      .mockResolvedValue({ name: 'mail-1', shared_with: '*', visibility: 'shared' });
    renderPage({
      listConnectors,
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
      installMarketplacePlugin,
      startConnect,
      shareConnection,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Install and connect Acme Mail' }));
    const dialog = await screen.findByRole('dialog', { name: 'Install and connect Acme Mail' });
    fireEvent.click(await within(dialog).findByRole('button', { name: /^Install/ }));
    await waitFor(() => {
      expect(installMarketplacePlugin).toHaveBeenCalled();
    });
    fireEvent.click(await within(dialog).findByRole('radio', { name: EVERYONE }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    fireEvent.change(await within(dialog).findByLabelText('Key *'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('mail-1');
    });
    expect(startConnect).toHaveBeenCalledWith({ connector_id: 'acme_mail', fields: { key: 'k' } });
  });

  it("puts the share confirmation's line under Everyone where a shared one is listed", async () => {
    const mail = connector({ id: 'acme_mail', display_name: 'Acme Mail' });
    renderPage({
      listConnectors: vi
        .fn()
        .mockResolvedValueOnce(connectorsAnswer([]))
        .mockResolvedValue(connectorsAnswer([mail])),
      listConnections: vi
        .fn()
        .mockResolvedValue(connectionsAnswer([{ ...theirs, connector_id: 'acme_mail' }])),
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
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Install and connect Acme Mail' }));
    const dialog = await screen.findByRole('dialog', { name: 'Install and connect Acme Mail' });
    fireEvent.click(await within(dialog).findByRole('button', { name: /^Install/ }));
    expect(
      await within(dialog).findByText(
        'Acme Mail is already shared with everyone, as bob@acme.example. Sharing yours replaces that connection: it is revoked, and its owner reads why on their Connections screen.',
      ),
    ).toBeInTheDocument();
  });

  it('lists no uninstalled listing to a session that may not install', async () => {
    const searchMarketplace = vi.fn().mockResolvedValue(searchPage([listing()]));
    renderPage({ searchMarketplace }, { admin: false });
    expect(await screen.findByText(SERVICES_EMPTY)).toBeInTheDocument();
    expect(searchMarketplace).not.toHaveBeenCalled();
  });
});
