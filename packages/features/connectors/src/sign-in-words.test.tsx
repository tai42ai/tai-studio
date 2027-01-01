/**
 * The sign-in words on the Connectors page, over a kind that signs in through Acme Files:
 * the rows, the detail, their dialogs and the lines their acts leave; the generic words
 * beside them, and while the kinds load; and a failed re-read of the kinds, said on the
 * screen's line with the words held.
 */
import type { RouteSearch } from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import { refocusWindow } from '@tai42/test-support';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ONLY_ME, WHO_LABEL } from './install-and-connect-dialog';
import { OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS } from './oauth-callback';
import {
  agentKind,
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  firstAnswerHeld,
  installReceipt,
  kindsAnswer,
  listing,
  listingDetail,
  pressInstall,
  readsDelivered,
  searchPage,
  signedIn,
  twoWayConnector,
} from './test-utils';
import { renderPage } from './test-utils-page';

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

const keyWays = [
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
const files = twoWayConnector();
const mail = connector({ id: 'acme_mail', display_name: 'Acme Mail', ways: keyWays });
const filesRecord = connection({ way: 'token', kind: 'form' });
const mailRecord = connection({ connection_id: 'mail-1', connector_id: 'acme_mail' });

/** A page of a sign-in connection and a generic one, each carried, with `overrides` on top. */
function renderBoth(
  overrides: Parameters<typeof renderPage>[0] = {},
  search: RouteSearch<'connectors'> = {},
) {
  return renderPage(
    {
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([files, mail])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([filesRecord, mailRecord])),
      listAgentKinds: vi.fn().mockResolvedValue(kindsAnswer([agentKind()])),
      getConnection: vi.fn().mockResolvedValue(filesRecord),
      ...overrides,
    },
    { search },
  );
}

/** Opens the row menu of `service`, and gives its acts' labels. */
async function openMenu(service: string): Promise<(string | null)[]> {
  fireEvent.click(
    await screen.findByRole('button', {
      name: `Actions for ${service}`,
    }),
  );
  return screen.getAllByRole('menuitem').map((item) => item.textContent);
}

describe('a row', () => {
  it('of a sign-in connector reads its state and its acts as a sign-in, another generically', async () => {
    renderBoth();
    expect(await screen.findByText('Signed in as alice@acme.example')).toBeInTheDocument();
    expect(await openMenu('Acme Files')).toEqual([
      'Details',
      'Sign in again',
      'Sign out',
      'Sub-services',
      'Share with everyone',
      'Client credentials…',
    ]);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(await openMenu('Acme Mail')).toEqual([
      'Details',
      'Reconnect',
      'Disconnect',
      'Sub-services',
      'Share with everyone',
    ]);
  });

  it('reads generically while the kinds load', async () => {
    const { read, release } = firstAnswerHeld(() => kindsAnswer([agentKind()]));
    renderBoth({ listAgentKinds: read });
    await screen.findByRole('link', { name: 'Acme Files' });
    expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
    await release();
    expect(screen.getByText('Signed in as alice@acme.example')).toBeInTheDocument();
  });

  it("opens the sign-in again, over the reconnect's route, and leaves its line", async () => {
    const reconnectConnection = vi.fn().mockResolvedValue({
      ...filesRecord,
      ask_held: null,
      ask_closed: null,
      ask: null,
      ask_confirm: null,
    });
    renderBoth({ reconnectConnection });
    await screen.findByText('Signed in as alice@acme.example');
    await openMenu('Acme Files');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign in again' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sign in again to Acme Files' });
    expect(
      within(dialog).getByRole('radiogroup', { name: 'How do you want to sign in?' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Signed in as alice@acme.example')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Token'), { target: { value: 't' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Signed in.')).toBeInTheDocument();
    expect(reconnectConnection).toHaveBeenCalledWith('conn-1', {
      way: 'token',
      fields: { token: 't' },
    });
  });

  it("signs out over the disconnect's route, a refusal left on the list named as a sign-out", async () => {
    const refused = deferred<unknown>();
    const deleteConnection = vi.fn().mockReturnValue(refused.promise);
    renderBoth({ deleteConnection });
    await screen.findByText('Signed in as alice@acme.example');
    await openMenu('Acme Files');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    const confirm = await screen.findByRole('dialog', { name: 'Sign out of Acme Files?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(deleteConnection).toHaveBeenCalledWith('conn-1');
    });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    refused.reject(new Error('vendor down'));
    expect(
      await screen.findByText('Could not sign out of Acme Files: vendor down'),
    ).toBeInTheDocument();
  });
});

describe('the detail', () => {
  it('reads its state, its acts and their dialogs as a sign-in', async () => {
    renderBoth({}, { connector: 'acme_files' });
    expect(await screen.findByText('Signed in as alice@acme.example')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    const again = await screen.findByRole('dialog', { name: 'Sign in again to Acme Files' });
    fireEvent.click(within(again).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(
      await screen.findByRole('dialog', { name: 'Sign out of Acme Files?' }),
    ).toBeInTheDocument();
  });

  it('says a sub-services change that needs consent is granted by signing in again', async () => {
    renderBoth(
      {
        setSubServices: vi.fn().mockResolvedValue({
          connection_id: 'conn-1',
          enabled_sub_services: ['read'],
          consent_required: true,
          flow_id: null,
          authorize_url: null,
        }),
      },
      { connector: 'acme_files' },
    );
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Write' }));
    expect(await screen.findByText(/Sign in again to grant it\.$/)).toBeInTheDocument();
  });
});

describe('the line of a sign-in that returned here', () => {
  /** Arrives with a sign-in's forwarded result on `query`'s view. */
  function arrive(query: string): void {
    window.history.replaceState(
      null,
      '',
      `/connectors?${query}${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
  }

  it('turns to the sign-in words once the kinds land after it', async () => {
    arrive('connector=acme_files&');
    const { read, release } = firstAnswerHeld(() => kindsAnswer([agentKind()]));
    renderBoth(
      { listAgentKinds: read, completeOAuth: vi.fn().mockResolvedValue(signedIn('conn-1')) },
      { connector: 'acme_files' },
    );
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    await release();
    expect(screen.getByText('Signed in.')).toBeInTheDocument();
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  it("takes the connect page's connector where its connection is not listed, and says its ask", async () => {
    window.sessionStorage.setItem(
      OAUTH_REDIRECT_STORAGE_KEY,
      JSON.stringify({
        path: '/connectors?connector=acme_files&connect=1&ask=a-1',
        state: 'st',
        flow: { connector: 'acme_files', ask: 'a-1', pendingAct: null },
      }),
    );
    arrive('connector=acme_files&connect=1&ask=a-1&');
    renderBoth(
      {
        listConnections: vi.fn().mockResolvedValue(connectionsAnswer([])),
        completeOAuth: vi.fn().mockResolvedValue(signedIn('new-1', 'a-1')),
      },
      { connector: 'acme_files', connect: 1, ask: 'a-1' },
    );
    expect(await screen.findByText('Signed in. Your session continues.')).toBeInTheDocument();
  });
});

describe('the Connect step of an installed kind', () => {
  it('reads as a sign-in, the kinds read again once its connector is listed', async () => {
    const listAgentKinds = vi.fn().mockResolvedValue(kindsAnswer([]));
    const kind = agentKind({ signin_connector: 'acme_mail' });
    const listConnectors = vi
      .fn()
      .mockResolvedValueOnce(connectorsAnswer([]))
      .mockImplementation(() => {
        // The kind is registered with its connector: no read before this one lists it.
        listAgentKinds.mockResolvedValue(kindsAnswer([kind]));
        return Promise.resolve(connectorsAnswer([mail]));
      });
    renderPage({
      listConnectors,
      listAgentKinds,
      searchMarketplace: vi.fn().mockResolvedValue(searchPage([listing()])),
      getMarketplacePlugin: vi
        .fn()
        .mockResolvedValue(
          listingDetail([{ kind: 'agent-kind', name: 'acme_mail', connector: 'acme_mail' }]),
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
      startConnect: vi.fn().mockResolvedValue({
        ...connection({ connection_id: 'mail-1', connector_id: 'acme_mail', way: 'key' }),
        ask_held: null,
        ask_closed: null,
        ask: null,
        ask_confirm: null,
      }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Install and connect Acme Mail' }));
    const dialog = await screen.findByRole('dialog', { name: 'Install and connect Acme Mail' });
    const readsBefore = listAgentKinds.mock.calls.length;
    await pressInstall(dialog);
    await within(dialog).findByRole('radiogroup', { name: WHO_LABEL });
    await readsDelivered();
    // The install reads every read again, and its connector's listing the kinds once more.
    expect(listAgentKinds).toHaveBeenCalledTimes(readsBefore + 2);
    fireEvent.click(within(dialog).getByRole('radio', { name: ONLY_ME }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    fireEvent.change(await within(dialog).findByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Signed in.')).toBeInTheDocument();
  });
});

describe("the kinds' failed re-read", () => {
  it.each([
    ['list', 'connectors', {}],
    ['detail', 'connector', { connector: 'acme_files' }],
  ])("is said on the %s's line, the sign-in words held", async (_view, noun, search) => {
    const listAgentKinds = vi
      .fn()
      .mockResolvedValueOnce(kindsAnswer([agentKind()]))
      .mockRejectedValue(new Error('kinds down'));
    renderBoth({ listAgentKinds }, search);
    await screen.findByText('Signed in as alice@acme.example');
    refocusWindow();
    expect(await screen.findByText(`Could not refresh ${noun}: kinds down`)).toBeInTheDocument();
    expect(screen.getByText('Signed in as alice@acme.example')).toBeInTheDocument();
  });
});
