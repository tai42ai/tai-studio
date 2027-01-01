/**
 * The connect and reconnect dialog: the ways' chooser (one radio per way in the
 * connector's order, the first preselected, a reconnect's own way preselected, each
 * way's typed values kept across a switch), no chooser for a connector of one way,
 * the way always sent as the body's `way`, the lines under the title, the flow's answer
 * handed on, and the sign-in words of an agent kind's sign-in connector over the same bodies.
 */
import { ApiError } from '@tai42/api-client';
import type { RefreshableRead } from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ConnectDialog } from './connect-dialog';
import { GENERIC_WORDS, signInWords } from './connection-words';
import { OAUTH_REDIRECT_STORAGE_KEY } from './oauth-callback';
import {
  connection,
  connector,
  fullProjection,
  makeClient,
  makeFakePopup,
  OAUTH_WAY,
  postMessageFrom,
  renderWithProviders,
  trustedCallback,
  twoWayConnector,
} from './test-utils';
import type { ConnectSubject } from './use-connect-flow';

const formAnswer = {
  ...connection({ way: 'token', kind: 'form' }),
  ask: null,
  ask_held: null,
  ask_closed: null,
  ask_confirm: null,
};

const NONE_WAY = { id: 'open', label: 'Open', kind: 'none' as const, fields: [] };

const SERVICES_READ: RefreshableRead = {
  isRefetchError: false,
  error: null,
  refetch: () => Promise.resolve(),
};

function open(
  subject: ConnectSubject,
  client = makeClient({}),
  ask: string | null = null,
  servicesRead = SERVICES_READ,
  words = GENERIC_WORDS,
  connectLine: string | null = null,
) {
  const onConnected = vi.fn();
  const onClose = vi.fn();
  const utils = renderWithProviders(
    <ConnectDialog
      subject={subject}
      words={words}
      connectLine={connectLine}
      servicesRead={servicesRead}
      ask={ask}
      settled={null}
      onConnected={onConnected}
      onConnectFailed={vi.fn()}
      onNotConnected={vi.fn()}
      onClose={onClose}
    />,
    { client, projection: fullProjection() },
  );
  return { ...utils, onConnected, onClose };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the services read's failed re-read", () => {
  it("keeps the ways and says it on the dialog's line, named by the service", () => {
    const refetch = vi.fn(() => Promise.resolve());
    open({ mode: 'connect', connector: twoWayConnector() }, makeClient({}), null, {
      isRefetchError: true,
      error: new Error('services down'),
      refetch,
    });
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('Could not refresh Acme Files: services down'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('radiogroup', { name: 'How do you want to connect?' }),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe('the chooser', () => {
  it('offers one radio per way in the order the connector declares, the first preselected', () => {
    open({ mode: 'connect', connector: twoWayConnector() });
    const group = screen.getByRole('radiogroup', { name: 'How do you want to connect?' });
    const radios = within(group).getAllByRole('radio');
    expect(radios).toEqual([
      within(group).getByRole('radio', { name: 'Sign in with Acme' }),
      within(group).getByRole('radio', { name: 'Access token' }),
    ]);
    expect(within(group).getByRole('radio', { name: 'Sign in with Acme' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
  });

  it("preselects a reconnect's own way", () => {
    open({
      mode: 'reconnect',
      connector: twoWayConnector(),
      connection: connection({ way: 'token', kind: 'form' }),
    });
    expect(screen.getByRole('radio', { name: 'Access token' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
  });

  it("swaps the body as the choice changes and keeps each way's typed values", () => {
    open({ mode: 'connect', connector: twoWayConnector() });
    fireEvent.click(screen.getByRole('radio', { name: 'Access token' }));
    fireEvent.change(screen.getByLabelText('Workspace (optional)'), {
      target: { value: 'team-a' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Sign in with Acme' }));
    expect(screen.queryByLabelText('Workspace (optional)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Access token' }));
    expect(screen.getByLabelText('Workspace (optional)')).toHaveValue('team-a');
  });

  it('shows no chooser for a connector of one way', () => {
    open({ mode: 'connect', connector: connector() });
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
  });
});

describe('the body sent', () => {
  it('sends the chosen way, its fields and the ask for a connector of several ways', async () => {
    const startConnect = vi.fn().mockResolvedValue({ ...formAnswer, ask: 'ask-7' });
    const { onConnected } = open(
      { mode: 'connect', connector: twoWayConnector() },
      makeClient({ startConnect }),
      'ask-7',
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Access token' }));
    fireEvent.change(screen.getByLabelText('Token'), { target: { value: 's3cret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledWith({
        connector_id: 'acme_files',
        way: 'token',
        fields: { token: 's3cret' },
        ask: 'ask-7',
      });
    });
    await waitFor(() => {
      expect(onConnected).toHaveBeenCalledWith({
        connectionId: 'conn-1',
        askHeld: null,
        askClosed: null,
        askConfirm: null,
        ask: 'ask-7',
      });
    });
  });

  it('sends the one way of a connector of one way', async () => {
    const popup = makeFakePopup();
    const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const startConnect = vi
      .fn()
      .mockResolvedValue({ authorize_url: 'https://login.acme.example/a', flow_id: 'f1' });
    open({ mode: 'connect', connector: connector() }, makeClient({ startConnect }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(startConnect).toHaveBeenCalledWith({ connector_id: 'acme_files', way: 'oauth' });
    });
    expect(opened).toHaveBeenCalledWith(
      'https://login.acme.example/a',
      expect.any(String),
      expect.any(String),
    );
  });

  it("stashes the call's connector and ask where the popup is blocked", async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    const startConnect = vi.fn().mockResolvedValue({
      authorize_url: 'https://login.acme.example/a?state=signed-1',
      flow_id: 'f1',
    });
    open({ mode: 'connect', connector: connector() }, makeClient({ startConnect }), 'ask-7');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(window.sessionStorage.getItem(OAUTH_REDIRECT_STORAGE_KEY)).not.toBeNull();
    });
    expect(JSON.parse(window.sessionStorage.getItem(OAUTH_REDIRECT_STORAGE_KEY) ?? 'null')).toEqual(
      {
        path: window.location.pathname + window.location.search,
        state: 'signed-1',
        flow: { connector: 'acme_files', ask: 'ask-7', pendingAct: null },
      },
    );
    window.sessionStorage.removeItem(OAUTH_REDIRECT_STORAGE_KEY);
  });

  it('reconnects the record over its reconnect route', async () => {
    const reconnectConnection = vi.fn().mockResolvedValue(formAnswer);
    const { onConnected } = open(
      {
        mode: 'reconnect',
        connector: twoWayConnector(),
        connection: connection({ way: 'token', kind: 'form' }),
      },
      makeClient({ reconnectConnection }),
    );
    fireEvent.change(screen.getByLabelText('Token'), { target: { value: 'fresh' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    await waitFor(() => {
      expect(reconnectConnection).toHaveBeenCalledWith('conn-1', {
        way: 'token',
        fields: { token: 'fresh' },
      });
    });
    await waitFor(() => {
      expect(onConnected).toHaveBeenCalledWith({
        connectionId: 'conn-1',
        askHeld: null,
        askClosed: null,
        askConfirm: null,
        ask: null,
      });
    });
  });

  it('refuses a missing required field before any request', () => {
    const startConnect = vi.fn();
    open({ mode: 'connect', connector: twoWayConnector() }, makeClient({ startConnect }));
    fireEvent.click(screen.getByRole('radio', { name: 'Access token' }));
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(screen.getByText('Token is required.')).toBeInTheDocument();
    expect(startConnect).not.toHaveBeenCalled();
  });

  it("ends the last sign-in's notice at the next Connect, whichever way it takes, also where it fails", async () => {
    const popup = makeFakePopup();
    const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const startConnect = vi
      .fn()
      .mockResolvedValueOnce({ authorize_url: 'https://login.acme.example/a', flow_id: 'f1' })
      .mockRejectedValueOnce(new Error('token refused'));
    const completeOAuth = vi.fn().mockResolvedValue({ kind: 'failed', reason: 'denied' });
    open(
      { mode: 'connect', connector: twoWayConnector() },
      makeClient({ startConnect, completeOAuth }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(opened).toHaveBeenCalled();
    });
    postMessageFrom(popup, { ...trustedCallback, code: null, error: 'access_denied' });
    expect(await screen.findByText('Sign-in failed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Access token' }));
    fireEvent.change(screen.getByLabelText('Token'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
    expect(await screen.findByText(/token refused/)).toBeInTheDocument();
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });

  it("shows the server's refusal inline", async () => {
    const startConnect = vi.fn().mockRejectedValue(new Error('400 token is required'));
    open({ mode: 'connect', connector: twoWayConnector() }, makeClient({ startConnect }));
    fireEvent.click(screen.getByRole('radio', { name: 'Access token' }));
    fireEvent.change(screen.getByLabelText('Token'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText(/400 token is required/)).toBeInTheDocument();
  });

  it('after a refused connect, a connect blocked by a missing required field shows that error and no refusal', async () => {
    const refusal = 'token refused';
    const startConnect = vi.fn().mockRejectedValue(new Error(refusal));
    open({ mode: 'connect', connector: twoWayConnector() }, makeClient({ startConnect }));
    fireEvent.click(screen.getByRole('radio', { name: 'Access token' }));
    fireEvent.change(screen.getByLabelText('Token'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Token'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));

    expect(screen.getByText('Token is required.')).toBeInTheDocument();
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(startConnect).toHaveBeenCalledOnce();
  });
});

describe("a way's own body", () => {
  const authorize = { authorize_url: 'https://login.acme.example/a', flow_id: 'f1' };

  it('says where an oauth way signs in, its service named where the way names no issuer', () => {
    const { unmount } = open({ mode: 'connect', connector: connector() });
    expect(
      screen.getByText("You will sign in at Acme Files's sign-in service in a new window."),
    ).toBeInTheDocument();
    unmount();
    open({
      mode: 'connect',
      connector: connector({ ways: [{ ...OAUTH_WAY, issuer: 'https://login.acme.example' }] }),
    });
    expect(
      screen.getByText('You will sign in at https://login.acme.example in a new window.'),
    ).toBeInTheDocument();
  });

  it.each([
    [[], 'Connecting makes Acme Files yours to use.'],
    [
      connector().sub_services,
      'Acme Files takes no credential. Connecting lets your agents use its tools.',
    ],
  ])('says what a way taking no credential does, over its sub-services %#', async (subs, line) => {
    const startConnect = vi.fn().mockResolvedValue({ ...formAnswer, way: 'open', kind: 'none' });
    const { onConnected } = open(
      {
        mode: 'connect',
        connector: connector({ ways: [NONE_WAY], sub_services: subs }),
      },
      makeClient({ startConnect }),
    );
    expect(screen.getByText(line)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    await waitFor(() => {
      expect(onConnected).toHaveBeenCalledOnce();
    });
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_files',
      way: 'open',
    });
  });

  it('sends an external way with its fields, says where it is finished and waits for it', async () => {
    const popup = makeFakePopup();
    const opened = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const startConnect = vi.fn().mockResolvedValue(authorize);
    const external = {
      id: 'app',
      label: 'App',
      kind: 'external' as const,
      fields: [
        { key: 'org', label: 'Org', name: 'org', prefix: '', required: false, secret: false },
      ],
    };
    open(
      { mode: 'connect', connector: connector({ ways: [external] }) },
      makeClient({ startConnect }),
    );
    expect(
      screen.getByText(
        'Continue to Acme Files and finish there. The account connects when Acme Files confirms it.',
      ),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Org (optional)'), { target: { value: 'acme' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Acme Files' }));
    expect(await screen.findByText('Waiting for Acme Files…')).toHaveAttribute('role', 'status');
    expect(opened).toHaveBeenCalledTimes(1);
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_files',
      way: 'app',
      fields: { org: 'acme' },
    });
  });

  it("adds the connector's own line", () => {
    const line = 'Its server runs in your sandbox.';
    open(
      { mode: 'connect', connector: connector() },
      makeClient({}),
      null,
      SERVICES_READ,
      GENERIC_WORDS,
      line,
    );
    expect(screen.getByText(line)).toBeInTheDocument();
  });

  it("while the popup is open, its Cancel ends the sign-in and keeps the way's body", async () => {
    const popup = makeFakePopup();
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const { onClose } = open(
      { mode: 'connect', connector: connector() },
      makeClient({ startConnect: vi.fn().mockResolvedValue(authorize) }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Waiting for Acme Files…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(popup.close).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Sign-in cancelled.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("a form's fields", () => {
  const form = (prefix = '') =>
    connector({
      ways: [
        {
          id: 'token',
          label: 'Access token',
          kind: 'form',
          fields: [
            { key: 'site', label: 'Site', name: 'site', prefix, required: true, secret: false },
            {
              key: 'token',
              label: 'Token',
              name: 'token',
              prefix: '',
              required: true,
              secret: true,
            },
          ],
        },
      ],
    });

  it('stand after the prefix the server puts before the value', () => {
    open({ mode: 'connect', connector: form('https://') });
    expect(screen.getByText('https://')).toBeInTheDocument();
    expect(screen.getByLabelText('Site')).toHaveValue('');
  });

  it("hold a reconnect's stored values, its secret empty", () => {
    open({
      mode: 'reconnect',
      connector: form(),
      connection: connection({ way: 'token', kind: 'form', values: { site: 'acme.example' } }),
    });
    expect(screen.getByLabelText('Site')).toHaveValue('acme.example');
    expect(screen.getByLabelText('Token')).toHaveValue('');
  });

  it('show the refusal the server gives of one of them, there alone', async () => {
    const refusal = 'no site at that address';
    open(
      { mode: 'connect', connector: form() },
      makeClient({
        startConnect: vi
          .fn()
          .mockRejectedValue(new ApiError(refusal, 400, undefined, undefined, { field: 'site' })),
      }),
    );
    fireEvent.change(screen.getByLabelText('Site'), { target: { value: 'x' } });
    fireEvent.change(screen.getByLabelText('Token'), { target: { value: 't' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    const said = await screen.findByText(refusal);
    expect(said.closest('.tai-field')).toHaveTextContent('Site');
    expect(screen.getAllByText(refusal)).toHaveLength(1);
  });
});

describe('the lines under the title', () => {
  it("says a connection is the caller's own", () => {
    open({ mode: 'connect', connector: connector() });
    expect(screen.getByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
    expect(screen.getByText('Your account, used by your agents.')).toBeInTheDocument();
  });

  it("shows a reconnect's state and its text", () => {
    open({
      mode: 'reconnect',
      connector: connector(),
      connection: connection({ state: 'error', state_text: 'the vendor refused the refresh' }),
    });
    expect(screen.getByRole('dialog', { name: 'Reconnect Acme Files' })).toBeInTheDocument();
    expect(screen.getByText('Error')).toBeInTheDocument();
    expect(screen.getByText('the vendor refused the refresh')).toBeInTheDocument();
  });

  it('says who uses a shared record', () => {
    open({
      mode: 'reconnect',
      connector: connector(),
      connection: connection({ visibility: 'shared' }),
    });
    expect(
      screen.getByText('Shared: used by everyone without another account and whoever names it.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Your account/)).not.toBeInTheDocument();
  });
});

describe("the words of a kind's sign-in connector", () => {
  const signIn = (subject: ConnectSubject, client = makeClient({})) =>
    open(subject, client, null, SERVICES_READ, signInWords(['acme-agent']));
  const fill = (value: string): void => {
    fireEvent.change(screen.getByLabelText('Token'), { target: { value } });
  };

  it('title a new connection, its chooser and its form, over the same body sent', async () => {
    const answer = deferred<typeof formAnswer>();
    const startConnect = vi.fn(() => answer.promise);
    const { onConnected } = signIn(
      { mode: 'connect', connector: twoWayConnector() },
      makeClient({ startConnect }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Sign in to Acme Files' });
    expect(within(dialog).getByText('Your account, used by your agents.')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('radiogroup', { name: 'How do you want to sign in?' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Continue' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Access token' }));
    fill('s3cret');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(dialog).toHaveTextContent('Signing in…');
    });
    expect(startConnect).toHaveBeenCalledExactlyOnceWith({
      connector_id: 'acme_files',
      way: 'token',
      fields: { token: 's3cret' },
    });
    answer.resolve(formAnswer);
    await waitFor(() => {
      expect(onConnected).toHaveBeenCalledOnce();
    });
  });

  it('title a reconnect, its state and its form, over the same route and body', async () => {
    const answer = deferred<typeof formAnswer>();
    const reconnectConnection = vi.fn(() => answer.promise);
    const { onConnected } = signIn(
      {
        mode: 'reconnect',
        connector: twoWayConnector(),
        connection: connection({ way: 'token', kind: 'form', state: 'expired' }),
      },
      makeClient({ reconnectConnection }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Sign in again to Acme Files' });
    expect(
      within(dialog).getByText('Sign-in expired. Sign in again to keep your sessions running.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('radiogroup', { name: 'How do you want to sign in?' }),
    ).toBeInTheDocument();
    fill('fresh');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(dialog).toHaveTextContent('Signing in…');
    });
    expect(reconnectConnection).toHaveBeenCalledExactlyOnceWith('conn-1', {
      way: 'token',
      fields: { token: 'fresh' },
    });
    answer.resolve(formAnswer);
    await waitFor(() => {
      expect(onConnected).toHaveBeenCalledOnce();
    });
  });

  it.each([
    { act: 'sign in', subject: { mode: 'connect', connector: twoWayConnector() } as const },
    {
      act: 'sign in again',
      subject: {
        mode: 'reconnect',
        connector: twoWayConnector(),
        connection: connection({ way: 'token', kind: 'form' }),
      } as const,
    },
  ])('name a refused "$act"', async ({ act, subject }) => {
    const refused = vi.fn().mockRejectedValue(new Error('token refused'));
    const recycle = {
      recycle: [],
      skipped: [],
      fresh: [],
      recycle_stopped: { kind: 'serve', name: 'serve-a', detail: 'timed out' },
    };
    signIn(
      subject,
      makeClient({
        startConnect: refused,
        reconnectConnection: refused,
        failedReplyRoll: () => ({ summary: null, recycle }),
      }),
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Access token' }));
    fill('x');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('token refused')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: `Worker recycle — ${act}` })).toBeInTheDocument();
  });
});
