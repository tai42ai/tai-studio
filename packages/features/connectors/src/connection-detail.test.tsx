/**
 * A connection on its connector's page: the record with its state and facts, and, for its
 * owner, the sub-services (saved as they are changed, with the consent popup), its own settings
 * (the form of what its connector lets it set), Reconnect through the connect dialog, Disconnect
 * behind a confirmation, and the listing of its tools.
 */
import type { ConnectionView } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog, pressHeld } from '@tai42/test-support';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, type Mock, type MockInstance, vi } from 'vitest';

import { VENDOR_GRANT_LIVE } from './connection-text';
import { ConnectionsPage } from './connections-page';
import { OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS } from './oauth-callback';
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
  fullProjection,
  makeClient,
  makeFakePopup,
  postMessageFrom,
  READ_ONLY_ROUTES,
  renderWithProviders,
  scopedProjection,
  signedIn,
  trustedCallback,
} from './test-utils';
import { part, renderRoutedPage } from './test-utils-page';

type Overrides = Parameters<typeof makeClient>[0];

const listing = (...items: ConnectionView[]): Mock =>
  vi.fn().mockResolvedValue(connectionsAnswer(items));

/** The page of `acme_files`, its caller holding conn-1. */
function renderDetail(overrides: Overrides = {}, projection = fullProjection()) {
  return renderWithProviders(<ConnectionsPage search={{ connector: 'acme_files' }} />, {
    client: makeClient({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: listing(connection()),
      ...overrides,
    }),
    projection,
  });
}

const keyWay = [
  {
    id: 'key',
    label: 'API key',
    kind: 'form' as const,
    fields: [{ key: 'key', label: 'Key', name: 'key', prefix: '', required: true, secret: true }],
  },
];
const other = connection({
  connection_id: 'conn-2',
  connector_id: 'other',
  account_identity: 'other@acme.example',
});

const OTHER = { id: 'other', display_name: 'Other', ways: keyWay };

/** The routed page of `acme_files`, the page of `other` read before it, and the moves between them. */
async function onFirstAfterOther(overrides: Overrides) {
  const routed = renderRoutedPage(
    {
      listConnectors: vi
        .fn()
        .mockResolvedValue(connectorsAnswer([connector({ ways: keyWay }), connector(OTHER)])),
      listConnections: listing(connection(), other),
      getConnector: vi.fn((id: string) =>
        Promise.resolve(connectorDetail(id === 'other' ? OTHER : { ways: keyWay })),
      ),
      ...overrides,
    },
    { connector: 'other' },
  );
  await screen.findByRole('heading', { name: 'Other', hidden: true });
  const visitList = (): void => {
    routed.visit({});
  };
  const visitOther = async (): Promise<void> => {
    routed.visit({ connector: 'other' });
    await screen.findByRole('heading', { name: 'Other', hidden: true });
  };
  const visitFirst = async (): Promise<void> => {
    routed.visit({ connector: 'acme_files' });
    await screen.findByRole('heading', { name: 'Acme Files', hidden: true });
  };
  visitList();
  await visitFirst();
  await screen.findByRole('checkbox', { name: 'Write' });
  return { search: routed.search, visitOther, visitList, visitFirst };
}

/** Whether `notice` stands on the page's line: above the cards, in no dialog. */
function onTheLine(notice: HTMLElement): boolean {
  const card = screen.getByRole('region', { name: 'Your account', hidden: true });
  return follows(notice, card) && notice.closest('[role="dialog"]') === null;
}

const account = (name = 'alice@acme.example'): Promise<HTMLElement> =>
  screen.findByRole('group', { name });

const box = (name: string): Promise<HTMLElement> => screen.findByRole('checkbox', { name });

const press = async (name: string): Promise<void> => {
  fireEvent.click(await screen.findByRole('button', { name }));
};

/** Press the record's Disconnect and give its confirmation. */
async function openDisconnect(): Promise<HTMLElement> {
  await press('Disconnect');
  return screen.getByRole('dialog', { name: 'Disconnect alice@acme.example?' });
}

function confirm(dialog: HTMLElement): void {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
}

const disconnected = (vendor: 'revoked' | 'failed') => ({
  connection_id: 'conn-1',
  vendor_revocation: vendor,
  vendor_status: vendor === 'revoked' ? 200 : 500,
});

const consentLink = {
  connection_id: 'conn-1',
  enabled_sub_services: ['read'],
  consent_required: true,
  flow_id: 'f1',
  authorize_url: 'https://login.acme.example/consent',
};

const noConsentLink = { ...consentLink, flow_id: null, authorize_url: null };

function openPopup(): { readonly popup: FakePopup; readonly opened: MockInstance } {
  const popup = makeFakePopup();
  const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
  return { popup, opened };
}

async function settle(answer: Promise<unknown>): Promise<void> {
  await act(async () => {
    await answer.catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('a connection on its connector page', () => {
  it('shows its state with the text, its account, and its facts by their labels', async () => {
    const created = '2026-07-04T00:00:00Z';
    const written = '2026-08-01T00:00:00Z';
    const facts = {
      ways: [
        { id: 'oauth', label: 'Sign in with Acme', kind: 'oauth' as const, fields: [] },
        {
          id: 'token',
          label: 'Access token',
          kind: 'form' as const,
          fields: [
            {
              key: 'workspace',
              label: 'Workspace',
              name: 'workspace',
              prefix: '',
              required: false,
              secret: false,
            },
          ],
        },
      ],
      details_labels: [{ key: 'team', label: 'Team' }],
    };
    renderDetail({
      getConnector: vi.fn().mockResolvedValue(connectorDetail(facts)),
      listConnections: listing(
        connection({
          way: 'token',
          state: 'error',
          state_text: 'the refresh was refused',
          details: { team: 'Red', region: 'eu' },
          values: { workspace: 'main' },
          granted_scopes: ['read', 'write'],
          created_at: created,
          credential_written_at: written,
        }),
      ),
    });
    const shown = within(await account());
    expect(shown.getByText('Error')).toBeInTheDocument();
    expect(shown.getByText('the refresh was refused')).toBeInTheDocument();
    expect(shown.getByText('alice@acme.example')).toBeInTheDocument();
    const value = (label: string) => shown.getByText(label).nextElementSibling;
    expect(value('Way')).toHaveTextContent('Access token');
    expect(value('Team')).toHaveTextContent('Red');
    expect(value('region')).toHaveTextContent('eu');
    expect(value('Workspace')).toHaveTextContent('main');
    expect(value('Scopes')).toHaveTextContent('read, write');
    expect(value('Connected')).toHaveTextContent(new Date(created).toLocaleString());
    expect(value('Credential renewed')).toHaveTextContent(new Date(written).toLocaleString());
  });

  it('names the sub-services that did not answer', async () => {
    renderDetail({
      getConnection: vi.fn().mockResolvedValue(connection({ unreachable_sub_services: ['write'] })),
    });
    const shown = within(await account());
    expect(await shown.findByText('Some sub-services did not respond')).toBeInTheDocument();
    expect(
      shown.getByText('These sub-services did not answer a reachability check: Write.'),
    ).toBeInTheDocument();
  });

  it('says a failed check of its sub-services, and checks again on Retry', async () => {
    const getConnection = vi
      .fn()
      .mockRejectedValueOnce(new Error('the check timed out'))
      .mockResolvedValue(connection());
    renderDetail({ getConnection });
    expect(
      await screen.findByText('Could not check the sub-services: the check timed out'),
    ).toBeInTheDocument();
    await press('Retry');
    await waitFor(() => {
      expect(screen.queryByText(/the check timed out/)).not.toBeInTheDocument();
    });
    expect(getConnection).toHaveBeenCalledTimes(2);
  });

  it('says why it is not available, and offers its Disconnect alone', async () => {
    const getConnection = vi.fn();
    renderDetail({
      listConnections: listing(connection({ unavailable: 'the connector is disabled' })),
      getConnection,
    });
    const shown = within(await account());
    expect(shown.getByText('Not available: the connector is disabled')).toBeInTheDocument();
    expect(shown.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Disconnect',
    ]);
    expect(shown.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(getConnection).not.toHaveBeenCalled();
  });

  it('offers its owner Reconnect, Disconnect, the share and the listing of its tools', async () => {
    renderDetail();
    const shown = within(await account());
    await waitFor(() => {
      expect(shown.getAllByRole('button').map((button) => button.textContent)).toEqual([
        'Reconnect',
        'Disconnect',
        'Share with everyone',
        'List tools again',
      ]);
    });
  });

  it('opens the reconnect dialog over the record', async () => {
    renderDetail();
    await press('Reconnect');
    expect(screen.getByRole('dialog', { name: 'Reconnect Acme Files' })).toBeInTheDocument();
  });

  it('lists its tools again, reading the connector with them, and says it while it runs', async () => {
    const listed = deferred<unknown>();
    const listConnectionTools = vi.fn().mockReturnValue(listed.promise);
    const getConnector = vi.fn().mockResolvedValue(connectorDetail());
    renderDetail({ listConnectionTools, getConnector });
    await press('List tools again');
    expect(await screen.findByRole('button', { name: 'Listing…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(listConnectionTools).toHaveBeenCalledExactlyOnceWith('conn-1');
    listed.resolve(connection());
    expect(await screen.findByRole('button', { name: 'List tools again' })).toBeInTheDocument();
    await waitFor(() => {
      expect(getConnector).toHaveBeenCalledTimes(2);
    });
  });

  it('says a refused listing on the line', async () => {
    renderDetail({ listConnectionTools: vi.fn().mockRejectedValue(new Error('no answer')) });
    await press('List tools again');
    const failure = await screen.findByText('Could not list the tools of Acme Files: no answer');
    expect(onTheLine(failure)).toBe(true);
  });

  it('leaves the dialog opened after a cancelled reconnect open when that reconnect goes through', async () => {
    const reconnected = deferred<unknown>();
    const record = connection({ way: 'key', kind: 'form' });
    renderDetail({
      getConnector: vi.fn().mockResolvedValue(connectorDetail({ ways: keyWay })),
      listConnections: listing(record),
      reconnectConnection: vi.fn().mockReturnValue(reconnected.promise),
    });
    await press('Reconnect');
    const dialog = screen.getByRole('dialog', { name: 'Reconnect Acme Files' });
    fireEvent.change(within(dialog).getByLabelText('Key'), { target: { value: 'k' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reconnect' }));
    await cancelDialog(dialog);
    const opened = await openDisconnect();
    reconnected.resolve({
      ...record,
      ask_held: null,
      ask_closed: null,
      ask: null,
      ask_confirm: null,
    });
    await settle(reconnected.promise);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Disconnect alice@acme.example?' })).toBe(opened);
  });
});

describe('its Disconnect', () => {
  it('takes the record off the page and leaves the person on it, the grant still live said there', async () => {
    let items = [connection()];
    const getConnection = vi.fn().mockResolvedValue(connection());
    const { search } = renderRoutedPage(
      {
        listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
        listConnections: vi.fn(() => Promise.resolve(connectionsAnswer(items))),
        getConnection,
        deleteConnection: vi.fn(() => {
          items = [];
          return Promise.resolve(disconnected('failed'));
        }),
      },
      { connector: 'acme_files' },
    );
    confirm(await openDisconnect());
    expect(await screen.findByText(VENDOR_GRANT_LIVE)).toBeInTheDocument();
    expect(await screen.findByText('You have no account for Acme Files.')).toBeInTheDocument();
    expect(search()).toEqual({ connector: 'acme_files' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(getConnection).toHaveBeenCalledTimes(1);
  });

  it('refused while its dialog is open shows in the dialog alone', async () => {
    renderDetail({
      deleteConnection: vi.fn().mockRejectedValue(new Error('disconnect refused')),
    });
    const dialog = await openDisconnect();
    confirm(dialog);
    expect(await within(dialog).findByText(/disconnect refused/)).toBeInTheDocument();
    expect(screen.getAllByText(/disconnect refused/)).toHaveLength(1);
  });

  it('refused after its Cancel shows the refusal on the line', async () => {
    const refused = deferred<unknown>();
    renderDetail({ deleteConnection: vi.fn().mockReturnValue(refused.promise) });
    const dialog = await openDisconnect();
    confirm(dialog);
    await cancelDialog(dialog);
    refused.reject(new Error('disconnect refused'));
    await settle(refused.promise);
    expect(onTheLine(await screen.findByText(/disconnect refused/))).toBe(true);
  });

  it("that goes through on another connector's page leaves the person there", async () => {
    const done = deferred<unknown>();
    const { search, visitOther } = await onFirstAfterOther({
      deleteConnection: vi.fn().mockReturnValue(done.promise),
    });
    confirm(await openDisconnect());
    await visitOther();
    done.resolve(disconnected('revoked'));
    await settle(done.promise);
    expect(search()).toEqual({ connector: 'other' });
    expect(screen.getByRole('heading', { name: 'Other' })).toBeInTheDocument();
  });
});

describe("a move from one connector's page straight to another's", () => {
  it("does not hold the first one's open confirm open on the other", async () => {
    const deleteConnection = vi.fn();
    const { visitOther } = await onFirstAfterOther({ deleteConnection });
    await openDisconnect();
    await visitOther();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteConnection).not.toHaveBeenCalled();
  });

  it("does not carry the key typed into the first one's Reconnect to the other", async () => {
    const reconnectConnection = vi.fn().mockReturnValue(new Promise(() => undefined));
    const { visitOther } = await onFirstAfterOther({ reconnectConnection });
    await press('Reconnect');
    const first = await screen.findByRole('dialog', { name: 'Reconnect Acme Files' });
    fireEvent.change(within(first).getByLabelText('Key'), { target: { value: 'secret-of-A' } });
    await visitOther();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await press('Reconnect');
    const second = await screen.findByRole('dialog', { name: 'Reconnect Other' });
    expect(within(second).getByLabelText('Key')).toHaveValue('');
    expect(reconnectConnection).not.toHaveBeenCalled();
  });
});

describe('its sub-services', () => {
  it('are saved as one is changed, and the consent the change needs is asked in a window', async () => {
    const { opened } = openPopup();
    const setSubServices = vi.fn().mockResolvedValue(consentLink);
    renderDetail({ setSubServices });
    fireEvent.click(await box('Write'));
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(1);
    });
    expect(setSubServices).toHaveBeenCalledExactlyOnceWith('conn-1', {
      enabled_sub_services: ['read', 'write'],
    });
    expect(await screen.findByText('Acme Files asks your consent for Write.')).toBeInTheDocument();
  });

  it('are held in focus from the save through its sign-in, and saved once', async () => {
    openPopup();
    const answer = deferred<unknown>();
    const setSubServices = vi.fn().mockReturnValue(answer.promise);
    renderDetail({ setSubServices });
    const write = await box('Write');
    write.focus();
    fireEvent.click(write);
    await waitFor(() => {
      expect(write).toHaveAttribute('aria-disabled', 'true');
    });
    expect(write).toBeChecked();
    await pressHeld(write);
    answer.resolve(consentLink);
    await waitFor(() => {
      expect(write).not.toBeChecked();
    });
    await pressHeld(write);
    expect(setSubServices).toHaveBeenCalledTimes(1);
  });

  it('say out loud a change that needs consent and returned no sign-in link', async () => {
    renderDetail({ setSubServices: vi.fn().mockResolvedValue(noConsentLink) });
    fireEvent.click(await box('Write'));
    const warning = await screen.findByRole('alert');
    expect(within(warning).getByText('Consent required')).toBeInTheDocument();
    expect(onTheLine(warning)).toBe(true);
  });

  it('show a refused save on the line, the box back as it was', async () => {
    renderDetail({ setSubServices: vi.fn().mockRejectedValue(new Error('save refused')) });
    fireEvent.click(await box('Write'));
    const failure = await screen.findByText(
      'Could not save the sub-services of Acme Files: save refused',
    );
    expect(onTheLine(failure)).toBe(true);
    expect(await box('Write')).not.toBeChecked();
  });

  it.each([
    [
      'refused',
      (done: ReturnType<typeof deferred<unknown>>) => {
        done.reject(new Error('save refused'));
      },
      'Could not save the sub-services of Acme Files: save refused',
    ],
    [
      'answered with a consent and no sign-in link',
      (done: ReturnType<typeof deferred<unknown>>) => {
        done.resolve(noConsentLink);
      },
      'Consent required',
    ],
  ])(
    'whose save is %s after the page was left say it on the list, gone on return',
    async (_end, end, said) => {
      const done = deferred<unknown>();
      const { visitList, visitFirst } = await onFirstAfterOther({
        setSubServices: vi.fn().mockReturnValue(done.promise),
      });
      fireEvent.click(await box('Write'));
      visitList();
      end(done);
      await settle(done.promise);
      expect(await screen.findByText(said)).toBeInTheDocument();
      await visitFirst();
      expect(screen.queryByText(said)).not.toBeInTheDocument();
    },
  );

  it.each([
    ["over another connector's page", { connector: 'other' }],
    ['over the list', {}],
  ])(
    'whose save answers with a sign-in link after the page was left open none %s',
    async (_at, to) => {
      const { opened } = openPopup();
      const done = deferred<unknown>();
      const { search, visitOther, visitList } = await onFirstAfterOther({
        setSubServices: vi.fn().mockReturnValue(done.promise),
      });
      fireEvent.click(await box('Write'));
      if ('connector' in to) await visitOther();
      else visitList();
      done.resolve(consentLink);
      await settle(done.promise);
      expect(search()).toEqual(to);
      expect(opened).not.toHaveBeenCalled();
    },
  );

  it('whose sign-in completes after the page was left say it on the list, gone on return', async () => {
    const { popup, opened } = openPopup();
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-1'));
    const { visitList, visitFirst } = await onFirstAfterOther({
      setSubServices: vi.fn().mockResolvedValue(consentLink),
      completeOAuth,
    });
    fireEvent.click(await box('Write'));
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(1);
    });
    visitList();
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    await visitFirst();
    expect(screen.queryByText('Connected.')).not.toBeInTheDocument();
  });

  it('whose sign-in fails after the page was left leave its notice on the list, gone on return', async () => {
    const { popup, opened } = openPopup();
    const completed = deferred<unknown>();
    const { visitList, visitFirst } = await onFirstAfterOther({
      setSubServices: vi.fn().mockResolvedValue(consentLink),
      completeOAuth: vi.fn().mockReturnValue(completed.promise),
    });
    fireEvent.click(await box('Write'));
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(1);
    });
    postMessageFrom(popup, trustedCallback);
    visitList();
    completed.resolve({ kind: 'failed', reason: 'denied' });
    await settle(completed.promise);
    expect(await screen.findByText('denied')).toBeInTheDocument();
    await visitFirst();
    expect(screen.queryByText('denied')).not.toBeInTheDocument();
  });

  it("end their sign-in as cancelled when a Reconnect's starts, the callback completing once", async () => {
    const { popup, opened } = openPopup();
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-1'));
    renderDetail({
      setSubServices: vi.fn().mockResolvedValue(consentLink),
      reconnectConnection: vi
        .fn()
        .mockResolvedValue({ authorize_url: 'https://login.acme.example/a', flow_id: 'f2' }),
      completeOAuth,
    });
    fireEvent.click(await box('Write'));
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(1);
    });
    await press('Reconnect');
    const dialog = screen.getByRole('dialog', { name: 'Reconnect Acme Files' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(2);
    });
    expect(onTheLine(await screen.findByText('Sign-in cancelled.'))).toBe(true);
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  describe('one turned on through its consent', () => {
    /** Turn Write on and finish the consent its save asks for; the save's mock. */
    async function consentToWrite(listConnections: Mock): Promise<Mock> {
      const { popup, opened } = openPopup();
      const setSubServices = vi.fn().mockResolvedValue(consentLink);
      renderDetail({
        listConnections,
        setSubServices,
        completeOAuth: vi.fn().mockResolvedValue(signedIn('conn-1')),
      });
      fireEvent.click(await box('Write'));
      await waitFor(() => {
        expect(opened).toHaveBeenCalledTimes(1);
      });
      await waitFor(() => {
        expect(listConnections).toHaveBeenCalledTimes(2);
      });
      expect(await box('Write')).not.toBeChecked();
      postMessageFrom(popup, trustedCallback);
      expect(await screen.findByText('Connected.')).toBeInTheDocument();
      return setSubServices;
    }

    it('shows as on, and the next change keeps it, before the record is read again', async () => {
      const setSubServices = await consentToWrite(
        listing(connection())
          .mockResolvedValueOnce(connectionsAnswer([connection()]))
          .mockResolvedValueOnce(connectionsAnswer([connection()]))
          .mockReturnValue(new Promise(() => undefined)),
      );
      expect(await box('Write')).toBeChecked();
      fireEvent.click(await box('Read'));
      await waitFor(() => {
        expect(setSubServices).toHaveBeenLastCalledWith('conn-1', {
          enabled_sub_services: ['write'],
        });
      });
    });

    it('is then shown as the record read again stores it', async () => {
      const stored = connection({ enabled_sub_services: ['write'] });
      await consentToWrite(
        listing(stored)
          .mockResolvedValueOnce(connectionsAnswer([connection()]))
          .mockResolvedValueOnce(connectionsAnswer([connection()])),
      );
      await waitFor(() => {
        expect(screen.getByRole('checkbox', { name: 'Read' })).not.toBeChecked();
      });
      expect(await box('Write')).toBeChecked();
    });
  });

  it('are read-only to an owner whose role only reads connections, who is offered no act', async () => {
    renderDetail({}, scopedProjection({ routes: READ_ONLY_ROUTES }));
    const shown = within(await account());
    const subServices = within(await shown.findByRole('group', { name: 'Sub-services' }));
    expect(subServices.getAllByRole('term').map((term) => term.textContent)).toEqual([
      'Read',
      'Write',
    ]);
    expect(subServices.getAllByRole('definition').map((value) => value.textContent)).toEqual([
      'On',
      'Off',
    ]);
    expect(
      screen.getByText('Saving sub-services is outside your access — they are shown read-only.'),
    ).toBeInTheDocument();
    expect(shown.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('its settings', () => {
  const orUnset = (type: object, title: string) => ({
    anyOf: [type, { type: 'null' }],
    default: null,
    title,
  });
  const count = (title: string) => orUnset({ type: 'integer', exclusiveMinimum: 0 }, title);
  const types = (title: string) =>
    orUnset({ type: 'array', items: { type: 'string' }, uniqueItems: true }, title);
  /** What a channel's connector serves: a plain setting, then a group of its own. */
  const SCHEMA = {
    $defs: {
      MediaIngestOwn: {
        additionalProperties: false,
        title: 'Media',
        type: 'object',
        properties: {
          max_image_bytes: count('Max Image Bytes'),
          max_audio_bytes: count('Max Audio Bytes'),
          max_video_bytes: count('Max Video Bytes'),
          max_document_bytes: count('Max Document Bytes'),
          image_mime_allowlist: types('Image Mime Allowlist'),
          audio_mime_allowlist: types('Audio Mime Allowlist'),
          video_mime_allowlist: types('Video Mime Allowlist'),
          document_mime_allowlist: types('Document Mime Allowlist'),
          document_none_sniff_mime_allowlist: types('Document None Sniff Mime Allowlist'),
        },
      },
    },
    additionalProperties: false,
    title: 'ConnectionOwn',
    type: 'object',
    properties: {
      option_tap_ttl_seconds: {
        ...count('Option Tap Ttl Seconds'),
        description: 'Seconds the options stay tappable.',
      },
      media: { $ref: '#/$defs/MediaIngestOwn' },
    },
  };
  const declaring = (schema: Record<string, unknown> | null = SCHEMA): Mock =>
    vi.fn().mockResolvedValue(connectorDetail({ connection_settings_schema: schema }));
  const settings = async () =>
    within(await within(await account()).findByRole('group', { name: 'Settings' }));
  const type = (field: HTMLElement, value: string): void => {
    fireEvent.change(field, { target: { value } });
  };

  it('are drawn from the schema its connector declares, holding what is stored', async () => {
    renderDetail({
      getConnector: declaring(),
      listConnections: listing(
        connection({
          settings: {
            option_tap_ttl_seconds: 60,
            media: { image_mime_allowlist: ['image/png'] },
          },
        }),
      ),
    });
    const shown = await settings();
    expect(
      shown.getByText("A field left empty uses the installation's value."),
    ).toBeInTheDocument();
    const ttl = shown.getByRole('spinbutton', { name: 'Option Tap Ttl Seconds' });
    expect(ttl).toHaveValue(60);
    expect(ttl).toHaveAccessibleDescription('Seconds the options stay tappable.');
    const media = within(shown.getByRole('group', { name: 'Media' }));
    expect(media.getAllByRole('spinbutton').map((field) => field.getAttribute('value'))).toEqual([
      '',
      '',
      '',
      '',
    ]);
    expect(
      media.getAllByRole('group').map((list) => within(list).queryAllByRole('textbox').length),
    ).toEqual([1, 0, 0, 0, 0]);
    const images = within(media.getByRole('group', { name: 'Image Mime Allowlist' }));
    expect(images.getByRole('textbox')).toHaveValue('image/png');
    expect(media.getByRole('spinbutton', { name: 'Max Image Bytes' })).toBeInTheDocument();
  });

  it.each([
    ['its connector declares none', null, null],
    ['its connector declares a schema of no property', { type: 'object', properties: {} }, null],
    ['its connector is not available', SCHEMA, 'the connector is disabled'],
  ])('have no part where %s', async (_where, schema, unavailable) => {
    renderDetail({
      getConnector: declaring(schema),
      listConnections: listing(connection({ unavailable })),
    });
    const shown = within(await account());
    await shown.findByRole('button', { name: 'Disconnect' });
    expect(shown.queryByRole('group', { name: 'Settings' })).not.toBeInTheDocument();
    expect(shown.queryByRole('button', { name: 'Save settings' })).not.toBeInTheDocument();
  });

  it('are saved whole, a field or a list emptied left out, and shown as they are stored', async () => {
    const saved = deferred<unknown>();
    const setConnectionSettings = vi.fn().mockReturnValue(saved.promise);
    const held = connection({
      settings: {
        option_tap_ttl_seconds: 60,
        media: { max_image_bytes: 5, image_mime_allowlist: ['image/png'] },
      },
    });
    const stored = { media: { max_image_bytes: 1024 } };
    renderDetail({
      getConnector: declaring(),
      // The reads after the save never answer: what shows is what the save stored.
      listConnections: vi
        .fn()
        .mockResolvedValueOnce(connectionsAnswer([held]))
        .mockReturnValue(new Promise(() => undefined)),
      setConnectionSettings,
    });
    const shown = await settings();
    type(shown.getByRole('spinbutton', { name: 'Option Tap Ttl Seconds' }), '');
    type(shown.getByRole('spinbutton', { name: 'Max Image Bytes' }), '1024');
    fireEvent.click(shown.getByRole('button', { name: 'Remove Item 1' }));
    await press('Save settings');
    expect(await screen.findByRole('button', { name: 'Saving…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(setConnectionSettings).toHaveBeenCalledExactlyOnceWith('conn-1', { settings: stored });
    saved.resolve({ connection_id: 'conn-1', settings: stored });
    expect(await screen.findByRole('button', { name: 'Save settings' })).toBeInTheDocument();
    expect(shown.getByRole('spinbutton', { name: 'Option Tap Ttl Seconds' })).toHaveValue(null);
    expect(shown.getByRole('spinbutton', { name: 'Max Image Bytes' })).toHaveValue(1024);
    expect(screen.queryByText(/Could not save/)).not.toBeInTheDocument();
  });

  it('say of a list stored with no item that none is accepted, and send it back as it is', async () => {
    const setConnectionSettings = vi.fn().mockReturnValue(new Promise(() => undefined));
    renderDetail({
      getConnector: declaring(),
      listConnections: listing(
        connection({ settings: { media: { image_mime_allowlist: [], max_image_bytes: 5 } } }),
      ),
      setConnectionSettings,
    });
    const shown = await settings();
    const list = (name: string) => within(shown.getByRole('group', { name }));
    expect(list('Image Mime Allowlist').getByText('None accepted')).toBeInTheDocument();
    expect(
      list('Image Mime Allowlist').getByRole('checkbox', { name: 'Not set' }),
    ).not.toBeChecked();
    expect(list('Audio Mime Allowlist').getByRole('checkbox', { name: 'Not set' })).toBeChecked();
    expect(list('Audio Mime Allowlist').queryByText('None accepted')).not.toBeInTheDocument();
    type(shown.getByRole('spinbutton', { name: 'Max Image Bytes' }), '');
    await press('Save settings');
    expect(setConnectionSettings).toHaveBeenCalledExactlyOnceWith('conn-1', {
      settings: { media: { image_mime_allowlist: [] } },
    });
  });

  it.each([
    ['stored with an item', ['image/png']],
    ['stored with none and given one', []],
  ])("hold the installation's value for a list %s and then emptied", async (_was, stored) => {
    const setConnectionSettings = vi.fn().mockReturnValue(new Promise(() => undefined));
    renderDetail({
      getConnector: declaring(),
      listConnections: listing(
        connection({ settings: { media: { image_mime_allowlist: stored } } }),
      ),
      setConnectionSettings,
    });
    const shown = await settings();
    const images = within(shown.getByRole('group', { name: 'Image Mime Allowlist' }));
    if (stored.length === 0) fireEvent.click(images.getByRole('button', { name: 'Add item' }));
    fireEvent.click(images.getByRole('button', { name: 'Remove Item 1' }));
    expect(images.getByRole('checkbox', { name: 'Not set' })).toBeChecked();
    expect(images.queryByText('None accepted')).not.toBeInTheDocument();
    await press('Save settings');
    expect(setConnectionSettings).toHaveBeenCalledExactlyOnceWith('conn-1', { settings: {} });
  });

  it("keep the installation's list where a blank row alone is saved", async () => {
    const setConnectionSettings = vi.fn().mockReturnValue(new Promise(() => undefined));
    renderDetail({ getConnector: declaring(), setConnectionSettings });
    const shown = await settings();
    const images = within(shown.getByRole('group', { name: 'Image Mime Allowlist' }));
    fireEvent.click(images.getByRole('button', { name: 'Add item' }));
    expect(images.getByRole('textbox')).toHaveValue('');
    await press('Save settings');
    expect(setConnectionSettings).toHaveBeenCalledExactlyOnceWith('conn-1', { settings: {} });
  });

  it('accept none of a list whose Not set is unticked', async () => {
    const setConnectionSettings = vi.fn().mockReturnValue(new Promise(() => undefined));
    renderDetail({ getConnector: declaring(), setConnectionSettings });
    const shown = await settings();
    const images = within(shown.getByRole('group', { name: 'Image Mime Allowlist' }));
    const notSet = images.getByRole('checkbox', { name: 'Not set' });
    fireEvent.click(notSet);
    expect(notSet).not.toBeChecked();
    expect(images.getByText('None accepted')).toBeInTheDocument();
    await press('Save settings');
    expect(setConnectionSettings).toHaveBeenCalledExactlyOnceWith('conn-1', {
      settings: { media: { image_mime_allowlist: [] } },
    });
  });

  it('keep a change made while their save runs', async () => {
    const saved = deferred<unknown>();
    renderDetail({
      getConnector: declaring(),
      setConnectionSettings: vi.fn().mockReturnValue(saved.promise),
    });
    const ttl = (await settings()).getByRole('spinbutton', { name: 'Option Tap Ttl Seconds' });
    type(ttl, '30');
    await press('Save settings');
    await screen.findByRole('button', { name: 'Saving…' });
    type(ttl, '45');
    saved.resolve({ connection_id: 'conn-1', settings: { option_tap_ttl_seconds: 30 } });
    expect(await screen.findByRole('button', { name: 'Save settings' })).toBeInTheDocument();
    expect(ttl).toHaveValue(45);
  });

  it('show a refused save on the line, what was typed kept', async () => {
    renderDetail({
      getConnector: declaring(),
      setConnectionSettings: vi.fn().mockRejectedValue(new Error('save refused')),
    });
    const ttl = (await settings()).getByRole('spinbutton', { name: 'Option Tap Ttl Seconds' });
    type(ttl, '30');
    await press('Save settings');
    const failure = await screen.findByText(
      'Could not save the settings of Acme Files: save refused',
    );
    expect(onTheLine(failure)).toBe(true);
    expect(ttl).toHaveValue(30);
  });

  it('say at its field a value the schema does not take, and send nothing', async () => {
    const setConnectionSettings = vi.fn();
    renderDetail({ getConnector: declaring(), setConnectionSettings });
    const ttl = (await settings()).getByRole('spinbutton', { name: 'Option Tap Ttl Seconds' });
    type(ttl, '1.5');
    await press('Save settings');
    expect(await screen.findByText('must be an integer')).toBeInTheDocument();
    expect(ttl).toHaveAttribute('aria-invalid', 'true');
    expect(setConnectionSettings).not.toHaveBeenCalled();
  });

  it('are read-only to an owner whose role only reads connections', async () => {
    renderDetail(
      {
        getConnector: declaring(),
        listConnections: listing(connection({ settings: { option_tap_ttl_seconds: 60 } })),
      },
      scopedProjection({ routes: READ_ONLY_ROUTES }),
    );
    const shown = await settings();
    const ttl = shown.getByRole('spinbutton', { name: 'Option Tap Ttl Seconds' });
    expect(ttl).toHaveValue(60);
    expect(ttl).toBeDisabled();
    for (const add of shown.getAllByRole('button', { name: 'Add item' })) {
      expect(add).toBeDisabled();
    }
    expect(
      screen.getByText('Saving settings is outside your access — they are shown read-only.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save settings' })).not.toBeInTheDocument();
  });
});

describe("its Reconnect's sign-in", () => {
  /** Open the record's Reconnect and start its sign-in; its popup and its dialog. */
  async function startSignIn(completeOAuth: Mock, overrides: Overrides = {}) {
    const { popup, opened } = openPopup();
    renderDetail({
      reconnectConnection: vi
        .fn()
        .mockResolvedValue({ authorize_url: 'https://login.acme.example/a', flow_id: 'f2' }),
      completeOAuth,
      ...overrides,
    });
    fireEvent.click(await within(await account()).findByRole('button', { name: 'Reconnect' }));
    const dialog = screen.getByRole('dialog', { name: 'Reconnect Acme Files' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(1);
    });
    return { popup, dialog };
  }

  it('completes when its popup answers after its dialog closed, its line on the page', async () => {
    const completeOAuth = vi.fn().mockResolvedValue(signedIn('conn-1'));
    const { popup, dialog } = await startSignIn(completeOAuth);
    await escapeDialog(dialog);
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(completeOAuth).toHaveBeenCalledTimes(1);
    expect(popup.close).toHaveBeenCalledTimes(1);
  });

  it('that fails after its dialog closed leaves its notice on the line', async () => {
    const { popup, dialog } = await startSignIn(
      vi.fn().mockResolvedValue({ kind: 'failed', reason: 'denied' }),
    );
    await escapeDialog(dialog);
    postMessageFrom(popup, trustedCallback);
    expect(onTheLine(await screen.findByText('denied'))).toBe(true);
  });

  it('that fails while its dialog is open shows the notice there alone, and leaves nothing on Cancel', async () => {
    const { popup, dialog } = await startSignIn(
      vi.fn().mockResolvedValue({ kind: 'failed', reason: 'denied' }),
    );
    postMessageFrom(popup, trustedCallback);
    expect(await within(dialog).findByText('denied')).toBeInTheDocument();
    expect(screen.getAllByText('denied')).toHaveLength(1);
    await cancelDialog(dialog);
    expect(screen.queryByText('denied')).not.toBeInTheDocument();
  });

  it('shows the record it left', async () => {
    let record = connection({ state: 'expired' });
    const { popup } = await startSignIn(
      vi.fn(() => {
        record = connection();
        return Promise.resolve(signedIn('conn-1'));
      }),
      { listConnections: vi.fn(() => Promise.resolve(connectionsAnswer([record]))) },
    );
    postMessageFrom(popup, trustedCallback);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Expired')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Connected', { selector: '.tai-badge' })).toBeInTheDocument();
  });
});

describe('a sign-in that returns to the page from a redirect', () => {
  function returnToDetail(): void {
    window.history.replaceState(
      null,
      '',
      `/connectors?connector=acme_files&${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
    );
  }

  it('shows the record it left, completed before the first read answered', async () => {
    let record = connection({ state: 'expired', account_identity: 'old@acme.example' });
    const { read: listConnections, release } = firstAnswerHeld(() => connectionsAnswer([record]));
    const exchanged = deferred<undefined>();
    returnToDetail();
    renderDetail({
      listConnections,
      completeOAuth: vi.fn(async () => {
        await exchanged.promise;
        record = connection({ account_identity: 'new@acme.example' });
        return signedIn('conn-1');
      }),
    });
    await waitFor(() => {
      expect(listConnections).toHaveBeenCalledTimes(1);
    });
    exchanged.resolve(undefined);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    await account('new@acme.example');
    await release();
    await account('new@acme.example');
    expect(screen.queryByText('old@acme.example')).not.toBeInTheDocument();
  });

  it('reads the record again after the share it owes', async () => {
    const shared = deferred<undefined>();
    const shareConnection = vi.fn().mockReturnValue(shared.promise);
    const listConnections = listing(connection());
    window.sessionStorage.setItem(
      OAUTH_REDIRECT_STORAGE_KEY,
      JSON.stringify({
        path: '/connectors?connector=acme_files',
        state: 'st',
        flow: { connector: 'acme_files', ask: null, pendingAct: { kind: 'share' } },
      }),
    );
    returnToDetail();
    renderDetail({
      listConnections,
      completeOAuth: vi.fn().mockResolvedValue(signedIn('conn-1')),
      shareConnection,
    });
    await account();
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledWith('conn-1');
    });
    const before = listConnections.mock.calls.length;
    shared.resolve(undefined);
    expect(await screen.findByText('Connected.')).toBeInTheDocument();
    expect(listConnections).toHaveBeenCalledTimes(before + 1);
  });
});

it("offers the owner's acts to a key with no principal row acting for its owner", async () => {
  renderDetail({}, fullProjection({ user_id: 'key-1', owner_user_id: 'u-test', principal: null }));
  const shown = within(await account());
  expect(await shown.findByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
  expect(shown.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
  const share = shown.getByRole('button', { name: 'Share with everyone' });
  expect(share).toHaveAttribute('aria-disabled', 'true');
  expect(share).toHaveAccessibleDescription(
    'sharing with everyone is done signed in, not with a key',
  );
});

it("shows another's shared connection in its own card, with no act", async () => {
  renderDetail({
    listConnections: listing(
      connection({ owner: 'u-other', owner_display_name: 'Bob', visibility: 'shared' }),
    ),
  });
  await account();
  const shared = within(part('Shared account'));
  expect(shared.getByText('Shared by Bob')).toBeInTheDocument();
  expect(shared.getByText('Used when you have no account of your own.')).toBeInTheDocument();
  expect(shared.queryByRole('button')).not.toBeInTheDocument();
  expect(within(part('Your account')).getByRole('button', { name: 'Connect' })).toBeInTheDocument();
});
