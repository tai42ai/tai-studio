/**
 * The record panel over the detail's reads: each row in each of its forms, the Sign-in row's
 * readings, each opening failure with its Retry, and how often each read is made.
 */
import { ApiError, type schemas } from '@tai42/api-client';
import { FailedRefreshBoundary, formatTimestamp } from '@tai42/studio-sdk';
import { refocusWindow, settleReads } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { agentVersion, renderWithProviders } from '../../test-utils';
import {
  connectionListing,
  kindListing,
  makeDetail,
  sandboxInfo,
  signInConnection,
} from '../reads/test-utils';
import { useDetailReads } from '../reads/use-detail-reads';
import { RecordPanel } from './RecordPanel';
import { rowLabels, rowValue } from './test-utils';

type Reads =
  'getSession' | 'listAgentKinds' | 'listConnections' | 'getSandbox' | 'listAgentVersions';

let api: Record<Reads, Mock>;

beforeEach(() => {
  api = {
    getSession: vi.fn(() => Promise.resolve(makeDetail())),
    listAgentKinds: vi.fn(() => Promise.resolve(kindListing())),
    listConnections: vi.fn(() => Promise.resolve(connectionListing(signInConnection()))),
    getSandbox: vi.fn(() => Promise.resolve(sandboxInfo())),
    listAgentVersions: vi.fn(() => Promise.resolve([agentVersion(3, { active: true })])),
  };
});

const away = (what: string) => new ApiError(`${what} are away`, 503);
const unanswered = () => new Promise<never>(() => undefined);

function Panel({ expiredLine }: { readonly expiredLine: string | null }): ReactNode {
  const reads = useDetailReads('ses-1');
  return (
    <FailedRefreshBoundary noun="session" reads={reads.refreshReads}>
      {reads.session.data === undefined ? null : (
        <RecordPanel
          session={reads.session.data}
          kinds={reads.kinds}
          connections={reads.connections}
          sandbox={reads.sandbox}
          expiredLine={expiredLine}
        />
      )}
    </FailedRefreshBoundary>
  );
}

async function renderPanel(
  session: Partial<schemas.Session> = {},
  expiredLine: string | null = null,
) {
  api.getSession.mockImplementation(() => Promise.resolve(makeDetail(session)));
  const view = renderWithProviders(<Panel expiredLine={expiredLine} />, { client: api });
  await screen.findByRole('heading', { name: 'Session' });
  await settleReads();
  return { ...view, user: userEvent.setup() };
}

const signIn = () => rowValue('Sign-in');
const retryIn = (label: string) => within(rowValue(label)).getByRole('button', { name: 'Retry' });
const callCounts = () => Object.values(api).map((read) => read.mock.calls.length);

describe("the record's rows", () => {
  it('stand in order, without the rows that do not apply', async () => {
    await renderPanel();
    expect(rowLabels()).toEqual([
      'Id',
      'State',
      'Compute',
      'Agent',
      'Kind',
      'Sign-in',
      'Network',
      'Opened',
      'Last turn',
      'Runs until',
      'Idle shutdown',
      'Keep running',
      'Opened as',
      'Open work',
    ]);
  });

  it('say the record of a session at rest', async () => {
    await renderPanel();
    expect(within(rowValue('Id')).getByText('ses-1')).toBeVisible();
    expect(within(rowValue('Id')).getByText('Session id')).toBeVisible();
    expect(rowValue('State')).toHaveTextContent(/^Idle$/);
    expect(rowValue('Compute')).toHaveTextContent(/^Up$/);
    expect(rowValue('Agent')).toHaveTextContent(/^writer v3$/);
    expect(rowValue('Kind')).toHaveTextContent(/^demo$/);
    expect(rowValue('Opened')).toHaveTextContent(formatTimestamp('2026-12-01T09:00:00Z'));
    expect(rowValue('Last turn')).toHaveTextContent(/^No turn yet$/);
    expect(rowValue('Runs until').textContent).toBe(formatTimestamp('2999-01-01T00:00:00Z'));
    expect(rowValue('Idle shutdown')).toHaveTextContent(/^10 minutes$/);
    expect(rowValue('Keep running')).toHaveTextContent(/^Off$/);
    expect(rowValue('Opened as')).toHaveTextContent(/^Your account$/);
    expect(rowValue('Open work')).toHaveTextContent(/^None$/);
  });

  it('say the record of a session at work', async () => {
    await renderPanel({
      last_turn_at: '2026-12-02T10:00:00Z',
      keep_running: true,
      key: 'nightly-key',
      open_work: { 'work-1': 2, 'work-2': 2 },
    });
    expect(rowValue('Last turn').textContent).toBe(formatTimestamp('2026-12-02T10:00:00Z'));
    expect(rowValue('Keep running')).toHaveTextContent(/^On$/);
    expect(rowValue('Opened as')).toHaveTextContent(/^Key nightly-key$/);
    expect(rowValue('Open work')).toHaveTextContent(/^2$/);
  });

  it("links the agent to its template's page", async () => {
    const { user, navigate } = await renderPanel();
    await user.click(screen.getByRole('link', { name: 'writer' }));
    expect(navigate).toHaveBeenCalledWith('agents', { agent: 'writer' });
  });

  it("says an expired session's line after its state, and when it expired", async () => {
    await renderPanel({ state: 'expired', expires_at: '2026-12-03T00:00:00Z' }, 'The line.');
    expect(rowValue('State')).toHaveTextContent(/^Expired The line\.$/);
    expect(rowValue('Runs until').textContent).toBe(
      `Expired ${formatTimestamp('2026-12-03T00:00:00Z')}`,
    );
  });

  it('says when a closed session closed, and no deadline', async () => {
    await renderPanel({
      state: 'closed',
      compute: 'none',
      expires_at: '2999-01-01T00:00:00Z',
      closed_at: '2026-12-02T12:00:00Z',
    });
    expect(rowValue('Runs until').textContent).toBe(
      `Closed ${formatTimestamp('2026-12-02T12:00:00Z')}`,
    );
  });

  it('says why the compute sleeps where a recovery put it to sleep', async () => {
    await renderPanel({
      compute: 'asleep',
      compute_cause: 'recovered',
      compute_detail: 'the host was gone',
    });
    expect(rowValue('Compute').textContent).toBe(
      'Asleep · put to sleep by a recovery: the host was gone',
    );
  });

  it('says a recovery that left no detail without one', async () => {
    await renderPanel({ compute: 'asleep', compute_cause: 'recovered' });
    expect(rowValue('Compute').textContent).toBe('Asleep · put to sleep by a recovery');
  });

  it("says nothing of the platform's own sleep", async () => {
    await renderPanel({ compute: 'asleep', compute_cause: 'sleep' });
    expect(rowValue('Compute').textContent).toBe('Asleep');
  });
});

describe('the Origin row', () => {
  it.each([
    ['a route', '+15550100', 'route', 'status-line', '+15550100 via route status-line'],
    ['a schedule', 'nightly', 'schedule', 'nightly', 'schedule nightly'],
    ['a hook with a subject', 'alice', 'hook', 'on-event', 'alice via hook on-event'],
    ['a hook with no subject', 'on-event', 'hook', 'on-event', 'hook on-event'],
  ] as const)('names %s', async (_case, key, kind, name, words) => {
    await renderPanel({ origin: { key, record: { kind, name } } });
    expect(rowValue('Origin').textContent).toBe(words);
  });
});

describe('the Network row', () => {
  it.each([
    ['none', 'none'],
    ['internal', 'internal'],
    ['egress', 'egress (allow-list)'],
  ] as const)(
    "says the deployment's allow-list beside the egress tier alone: %s",
    async (network, words) => {
      api.getSandbox.mockResolvedValue(sandboxInfo(true));
      await renderPanel({ network });
      expect(rowValue('Network').textContent).toBe(words);
    },
  );
});

describe('the Forked from row', () => {
  it('links the source session and names the turn the fork stands before', async () => {
    const { user, navigate } = await renderPanel({ forked_from: { session: 'ses-0', turn: 4 } });
    expect(rowValue('Forked from')).toHaveTextContent(/^ses-0 before turn 4$/);
    await user.click(screen.getByRole('link', { name: 'ses-0' }));
    expect(navigate).toHaveBeenCalledWith('sessions', { session: 'ses-0' });
  });

  it('says a whole fork "as it stood"', async () => {
    await renderPanel({ forked_from: { session: 'ses-0', turn: null } });
    expect(rowValue('Forked from')).toHaveTextContent(/^ses-0 as it stood$/);
  });
});

describe('the Sign-in row', () => {
  const held = (...connections: Parameters<typeof connectionListing>) => {
    api.listConnections.mockImplementation(() =>
      Promise.resolve(connectionListing(...connections)),
    );
  };

  it.each([
    ['alice@acme.example', 'Signed in as alice@acme.example'],
    [null, 'Signed in'],
  ])('names the account signed in (%s)', async (account, words) => {
    held(signInConnection({ account_identity: account }));
    await renderPanel();
    expect(signIn().textContent).toBe(words);
    expect(within(signIn()).queryByRole('link')).toBeNull();
  });

  it.each([
    ['expired', null, 'Sign-in expired'],
    ['revoked', null, 'Signed out'],
    ['error', 'The vendor refused the refresh.', 'The vendor refused the refresh.'],
  ] as const)('offers to sign in again where %s', async (state, stateText, words) => {
    held(signInConnection({ state, state_text: stateText }));
    const { user, navigate } = await renderPanel();
    expect(signIn().textContent).toBe(`${words} Sign in again`);
    await user.click(screen.getByRole('link', { name: 'Sign in again' }));
    expect(navigate).toHaveBeenCalledWith('connections', { connect: 'acme_account' });
  });

  it('offers to sign in where the caller holds none of their own', async () => {
    held(signInConnection({ visibility: 'shared' }));
    const { user, navigate } = await renderPanel();
    expect(signIn().textContent).toBe('Not signed in Sign in');
    await user.click(screen.getByRole('link', { name: 'Sign in' }));
    expect(navigate).toHaveBeenCalledWith('connections', { connect: 'acme_account' });
  });

  it('keeps the focus in the row when "Sign in" leaves with the connection made', async () => {
    held();
    await renderPanel();
    screen.getByRole('link', { name: 'Sign in' }).focus();
    held(signInConnection());
    refocusWindow();
    await waitFor(() => {
      expect(signIn().textContent).toBe('Signed in as alice@acme.example');
    });
    await waitFor(() => {
      expect(signIn()).toHaveFocus();
    });
  });

  it('is absent where the kind signs in through no connector', async () => {
    api.listAgentKinds.mockResolvedValue(kindListing(null));
    await renderPanel();
    expect(rowLabels()).not.toContain('Sign-in');
  });

  it.each(['listAgentKinds', 'listConnections'] as const)(
    'is a skeleton while %s loads',
    async (read) => {
      api[read].mockImplementation(unanswered);
      await renderPanel();
      expect(signIn().textContent).toBe('');
      expect(signIn().querySelector('.tai-skeleton')).not.toBeNull();
    },
  );

  it("shows the connections' opening failure and reads them again at its Retry", async () => {
    api.listConnections.mockRejectedValueOnce(away('connections'));
    const { user } = await renderPanel();
    expect(signIn()).toHaveTextContent('connections are away');
    await user.click(retryIn('Sign-in'));
    await waitFor(() => {
      expect(signIn().textContent).toBe('Signed in as alice@acme.example');
    });
  });
});

describe("a read's opening failure", () => {
  it('of the kinds shows once, under the Kind, the Sign-in row reading "—"', async () => {
    api.listAgentKinds.mockRejectedValueOnce(away('kinds'));
    const { user } = await renderPanel();
    expect(rowValue('Kind')).toHaveTextContent('demo');
    expect(screen.getAllByText('kinds are away')).toHaveLength(1);
    expect(signIn().textContent).toBe('—');
    await user.click(retryIn('Kind'));
    await waitFor(() => {
      expect(signIn().textContent).toBe('Signed in as alice@acme.example');
    });
    expect(rowValue('Kind').textContent).toBe('demo');
  });

  it('of the sandbox leaves the tier alone, with the text and its Retry', async () => {
    api.getSandbox.mockRejectedValueOnce(away('policies')).mockResolvedValue(sandboxInfo(true));
    const { user } = await renderPanel({ network: 'egress' });
    expect(rowValue('Network')).toHaveTextContent(/^egress.*policies are away/);
    expect(rowValue('Network')).not.toHaveTextContent('(allow-list)');
    await user.click(retryIn('Network'));
    await waitFor(() => {
      expect(rowValue('Network').textContent).toBe('egress (allow-list)');
    });
  });
});

describe('the reads', () => {
  it('are made once as the detail opens and once more as the window regains focus', async () => {
    await renderPanel();
    expect(callCounts()).toEqual([1, 1, 1, 1, 1]);
    expect(api.getSession).toHaveBeenCalledWith('ses-1', expect.any(AbortSignal));
    expect(api.listAgentVersions).toHaveBeenCalledWith('writer', expect.any(AbortSignal));
    refocusWindow();
    await settleReads();
    expect(callCounts()).toEqual([2, 2, 2, 2, 2]);
  });

  it('failing again keep the rows and say so in the one line', async () => {
    await renderPanel();
    for (const read of Object.values(api)) read.mockRejectedValue(away('servers'));
    refocusWindow();
    expect(await screen.findByText('Could not refresh session: servers are away')).toBeVisible();
    await settleReads();
    expect(signIn().textContent).toBe('Signed in as alice@acme.example');
    expect(rowValue('Kind').textContent).toBe('demo');
    expect(rowValue('Network').textContent).toBe('internal');
  });

  it("leave the versions unread until the record names the session's agent", async () => {
    api.getSession.mockImplementation(unanswered);
    renderWithProviders(<Panel expiredLine={null} />, { client: api });
    await settleReads();
    expect(api.listAgentKinds).toHaveBeenCalledTimes(1);
    expect(api.listAgentVersions).not.toHaveBeenCalled();
  });
});
