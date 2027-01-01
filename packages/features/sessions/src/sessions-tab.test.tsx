/**
 * The Sessions tab: the limits line, the open button, the two filters, the table, every state of
 * its reads, the dialog from the button and from the address, and the reads it makes.
 */
import { ApiError, type MeLimits, type MeProjection, type schemas } from '@tai42/api-client';
import { formatTimestamp } from '@tai42/studio-sdk';
import { refocusWindow, settleReads } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, type Mock, onTestFinished, vi } from 'vitest';

import {
  agentListing,
  agentVersion,
  makeSession,
  renderWithProviders,
  sessionsProjection,
  type SessionsSearch,
  SessionsTabHost,
} from './test-utils';

/** A caller who may open a session. */
const WRITER = sessionsProjection('GET', 'POST');

function limitsOf(used: number): MeLimits {
  return {
    max_agents: { limit: 10, used: 1 },
    max_lifetime_seconds: 86400,
    max_open_sessions: { limit: 5, used },
    network_reach: 'open',
    environment_reach: 'custom',
    share_with_everyone: true,
    max_publications: { limit: 20, used: 0 },
    max_apps: { limit: 5, used: 0 },
    max_publication_version_bytes: 104857600,
    publish_not_live: true,
  };
}

const listingOf = (...items: schemas.Session[]) => ({ items, total: items.length });

type Stubs = Record<
  | 'listSessions'
  | 'getMyLimits'
  | 'listAgents'
  | 'listAgentVersions'
  | 'getAgentVersion'
  | 'openSession',
  Mock
>;

let api: Stubs;

beforeEach(() => {
  api = {
    listSessions: vi.fn(() => Promise.resolve(listingOf(makeSession()))),
    getMyLimits: vi.fn(() => Promise.resolve(limitsOf(2))),
    listAgents: vi.fn(() =>
      Promise.resolve(agentListing({ name: 'writer' }, { name: 'reader', enabled: false })),
    ),
    listAgentVersions: vi.fn(() => Promise.resolve([agentVersion(3, { active: true })])),
    getAgentVersion: vi.fn(() => Promise.resolve(agentVersion(3, { active: true }))),
    openSession: vi.fn(() => Promise.resolve(makeSession({ id: 'ses-9' }))),
  };
});

function renderPage(search: SessionsSearch = {}, projection?: MeProjection) {
  const view = renderWithProviders(<SessionsTabHost search={search} />, {
    client: api,
    projection,
  });
  return { ...view, user: userEvent.setup() };
}

const away = (what: string) => new ApiError(`${what} are away`, 503);
const openButton = () => screen.findByRole('button', { name: 'Open a session' });
const stateControl = () => screen.getByRole('combobox', { name: 'State' });
const agentControl = () => screen.getByRole('combobox', { name: 'Agent' });
const readsMade = () => [
  api.listSessions.mock.calls.length,
  api.getMyLimits.mock.calls.length,
  api.listAgents.mock.calls.length,
];

async function rows(): Promise<HTMLElement[]> {
  await screen.findByRole('table');
  return screen.getAllByRole('row').slice(1);
}

/** `found`, which the test needs on screen. */
function present(found: HTMLElement | null | undefined): HTMLElement {
  if (found === null || found === undefined) throw new Error('not on screen');
  return found;
}

const cellsOf = (row: HTMLElement | undefined): HTMLElement[] =>
  within(present(row)).getAllByRole('cell');

/** The block that holds the line reading `text`. */
const blockOf = async (text: string): Promise<HTMLElement> =>
  present((await screen.findByText(text)).parentElement);

async function choose(user: ReturnType<typeof userEvent.setup>, field: string, option: string) {
  await waitFor(() => {
    expect(screen.getByRole('combobox', { name: field })).toBeEnabled();
  });
  await user.click(screen.getByRole('combobox', { name: field }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('the header', () => {
  it("says the caller's open sessions against its limit", async () => {
    renderPage();
    expect(await screen.findByText('2 of 5 sessions open')).toBeVisible();
  });

  it('holds a skeleton in the place of the line while it loads', async () => {
    api.getMyLimits.mockReturnValue(new Promise(() => undefined));
    const { container } = renderPage();
    await rows();
    expect(container.querySelector('.tai-page-description .tai-skeleton')).not.toBeNull();
  });

  it("shows the server's text with Retry in the line's place, the list unaffected", async () => {
    api.getMyLimits.mockRejectedValueOnce(away('limits'));
    const { user } = renderPage();
    const line = await blockOf('limits are away');
    expect(await rows()).toHaveLength(1);
    await user.click(within(line).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('2 of 5 sessions open')).toBeVisible();
    expect(screen.queryByText('limits are away')).toBeNull();
  });

  it('carries the open button at the limit too', async () => {
    api.getMyLimits.mockResolvedValue(limitsOf(5));
    renderPage({}, WRITER);
    expect(await screen.findByText('5 of 5 sessions open')).toBeVisible();
    expect(await openButton()).toBeEnabled();
  });

  it('has no open button for a caller who may not open a session', async () => {
    api.listSessions.mockResolvedValue(listingOf());
    renderPage({}, sessionsProjection('GET'));
    expect(await screen.findByText('No sessions yet')).toBeVisible();
    await settleReads();
    expect(screen.queryByRole('button', { name: 'Open a session' })).toBeNull();
  });
});

describe('the table', () => {
  it('shows each session under the seven columns, in the order the server answers', async () => {
    const opened = makeSession({
      id: 'ses-2',
      agent: 'writer',
      agent_version: 4,
      origin: { key: '+15550100', record: { kind: 'route', name: 'front' } },
      state: 'waiting',
      compute: 'asleep',
      last_turn_at: '2026-12-02T10:00:00Z',
    });
    const older = makeSession({ id: 'ses-1', state: 'closed', compute: 'none' });
    api.listSessions.mockResolvedValue(listingOf(opened, older));
    renderPage();
    const [first, second] = await rows();
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Label',
      'Agent',
      'Forked from',
      'State',
      'Compute',
      'Opened',
      'Last turn',
    ]);
    expect(cellsOf(first).map((cell) => cell.textContent)).toEqual([
      '+15550100ses-2',
      'writerv4',
      '—',
      'Waiting',
      'Asleep',
      formatTimestamp(opened.opened_at),
      formatTimestamp('2026-12-02T10:00:00Z'),
    ]);
    expect(cellsOf(second).map((cell) => cell.textContent)).toEqual([
      'writerses-1',
      'writerv3',
      '—',
      'Closed',
      'Off',
      formatTimestamp(older.opened_at),
      '—',
    ]);
    expect(screen.getByRole('link', { name: 'Open session ses-2, +15550100' })).toHaveAttribute(
      'href',
      '/agents?tab=sessions&session=ses-2',
    );
  });

  it('names the session a fork came from and where', async () => {
    api.listSessions.mockResolvedValue(
      listingOf(
        makeSession({ id: 'ses-3', forked_from: { session: 'ses-1', turn: 4 } }),
        makeSession({ id: 'ses-2', forked_from: { session: 'ses-1', turn: null } }),
      ),
    );
    renderPage();
    const [atTurn, whole] = await rows();
    expect(cellsOf(atTurn)[2]).toHaveTextContent('ses-1 before turn 4');
    expect(cellsOf(whole)[2]).toHaveTextContent('ses-1 as it stood');
    expect(within(present(cellsOf(whole)[2])).getByRole('link')).toHaveAttribute(
      'href',
      '/agents?tab=sessions&session=ses-1',
    );
  });

  it('opens a session by a click anywhere on its row, and by Enter on its link', async () => {
    const { user, navigate } = renderPage();
    const [row] = await rows();
    await user.click(present(cellsOf(row)[4]));
    expect(navigate.mock.calls).toEqual([['agents', { tab: 'sessions', session: 'ses-1' }]]);
    act(() => {
      screen.getByRole('link', { name: 'Open session ses-1, writer' }).focus();
    });
    await user.keyboard('{Enter}');
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(navigate.mock.calls[1]?.slice(0, 2)).toEqual([
      'agents',
      { tab: 'sessions', session: 'ses-1' },
    ]);
  });

  it("keeps the address's filters on a row's links and its click", async () => {
    const filter = { state: 'idle', agent: 'writer' } as const;
    api.listSessions.mockResolvedValue(
      listingOf(makeSession({ id: 'ses-2', forked_from: { session: 'ses-1', turn: null } })),
    );
    const { user, navigate } = renderPage(filter);
    const [row] = await rows();
    expect(
      within(present(row))
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual([
      '/agents?state=idle&agent=writer&tab=sessions&session=ses-2',
      '/agents?state=idle&agent=writer&tab=sessions&session=ses-1',
    ]);
    await user.click(present(cellsOf(row)[4]));
    expect(navigate.mock.calls).toEqual([
      ['agents', { tab: 'sessions', ...filter, session: 'ses-2' }],
    ]);
  });

  it('is reached by the keyboard after the button and the filters', async () => {
    const { user } = renderPage({ state: 'idle' }, WRITER);
    await rows();
    const stops = [
      await openButton(),
      stateControl(),
      agentControl(),
      screen.getByRole('button', { name: 'Clear filters' }),
      screen.getByRole('link', { name: 'Open session ses-1, writer' }),
    ];
    for (const stop of stops) {
      await user.tab();
      expect(stop).toHaveFocus();
    }
  });
});

describe('the list read', () => {
  it('holds three skeleton rows while it loads', () => {
    api.listSessions.mockReturnValue(new Promise(() => undefined));
    const { container } = renderPage();
    const bars = [...container.querySelectorAll<HTMLElement>('.tai-skeleton')];
    expect(bars.filter((bar) => bar.style.height === '32px')).toHaveLength(3);
  });

  it("shows the server's text with Retry where it fails", async () => {
    api.listSessions.mockRejectedValueOnce(away('sessions'));
    const { user } = renderPage();
    expect(await screen.findByText('sessions are away')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await rows()).toHaveLength(1);
  });

  it.each([
    ['listSessions', 'sessions'],
    ['getMyLimits', 'limits'],
    ['listAgents', 'agents'],
  ] as const)('a failed re-read of %s is one line, the content kept', async (read, what) => {
    const { user } = renderPage();
    await rows();
    await screen.findByText('2 of 5 sessions open');
    await settleReads();
    api[read].mockRejectedValueOnce(away(what));
    refocusWindow();
    expect(await screen.findByText(`Could not refresh sessions: ${what} are away`)).toBeVisible();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(await rows()).toHaveLength(1);
    expect(screen.getByText('2 of 5 sessions open')).toBeVisible();
    expect(agentControl()).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.queryByText(/Could not refresh/)).toBeNull();
    });
  });

  it('empty, offers to open the first session', async () => {
    api.listSessions.mockResolvedValue(listingOf());
    const { user } = renderPage({}, WRITER);
    const empty = await blockOf('No sessions yet');
    expect(within(empty).getByText('Open one from an agent to work with it here.')).toBeVisible();
    await user.click(await within(empty).findByRole('button', { name: 'Open a session' }));
    expect(await screen.findByRole('dialog', { name: 'Open a session' })).toBeVisible();
  });

  it("keeps the empty list's dialog as a session opened elsewhere is listed", async () => {
    api.listSessions.mockResolvedValueOnce(listingOf());
    const { user } = renderPage({}, WRITER);
    const empty = await blockOf('No sessions yet');
    await user.click(await within(empty).findByRole('button', { name: 'Open a session' }));
    const dialog = await screen.findByRole('dialog', { name: 'Open a session' });
    refocusWindow();
    await waitFor(() => {
      expect(screen.queryByText('No sessions yet')).toBeNull();
    });
    expect(dialog).toBeVisible();
  });

  it('empty under a filter, offers to clear it', async () => {
    api.listSessions.mockResolvedValue(listingOf());
    const { user, navigate } = renderPage({ agent: 'writer' }, WRITER);
    const empty = await blockOf('No sessions match these filters');
    expect(screen.queryByText('No sessions yet')).toBeNull();
    await user.click(within(empty).getByRole('button', { name: 'Clear filters' }));
    expect(navigate.mock.calls).toEqual([['agents', { tab: 'sessions' }]]);
  });
});

describe('the filters', () => {
  it('offer every state and every agent, and stand on all', async () => {
    const { user } = renderPage();
    await waitFor(() => {
      expect(agentControl()).toBeEnabled();
    });
    expect(stateControl()).toHaveTextContent('All states');
    expect(agentControl()).toHaveTextContent('All agents');
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
    expect(api.listSessions).toHaveBeenCalledWith({}, expect.any(AbortSignal));
    await user.click(stateControl());
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'All states',
      'Opening',
      'Idle',
      'Running',
      'Waiting',
      'Failed',
      'Expired',
      'Closing',
      'Closed',
    ]);
    await user.keyboard('{Escape}');
    await user.click(agentControl());
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'All agents',
      'writer',
      'reader',
    ]);
  });

  it('are the route query of the list, and each choice keeps the other', async () => {
    const { user, navigate } = renderPage({ state: 'idle', agent: 'writer' });
    await rows();
    expect(api.listSessions).toHaveBeenCalledWith(
      { state: 'idle', agent: 'writer' },
      expect.any(AbortSignal),
    );
    await choose(user, 'State', 'Waiting');
    await choose(user, 'State', 'All states');
    await choose(user, 'Agent', 'reader');
    await choose(user, 'Agent', 'All agents');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(navigate.mock.calls).toEqual([
      ['agents', { tab: 'sessions', state: 'waiting', agent: 'writer' }],
      ['agents', { tab: 'sessions', state: undefined, agent: 'writer' }],
      ['agents', { tab: 'sessions', state: 'idle', agent: 'reader' }],
      ['agents', { tab: 'sessions', state: 'idle', agent: undefined }],
      ['agents', { tab: 'sessions' }],
    ]);
  });

  it("disable the agents under the server's text where their read fails, the list loaded", async () => {
    api.listAgents.mockRejectedValueOnce(away('agents'));
    const { user } = renderPage({ agent: 'writer' });
    expect(await screen.findByText('agents are away')).toBeVisible();
    expect(agentControl()).toBeDisabled();
    expect(agentControl()).toHaveAccessibleDescription('agents are away');
    expect(agentControl()).toHaveTextContent('writer');
    expect(await rows()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(agentControl()).toBeEnabled();
    });
    expect(screen.queryByText('agents are away')).toBeNull();
  });
});

describe('the keyboard focus, once the control pressed has left', () => {
  const pressFocused = async (user: ReturnType<typeof userEvent.setup>, control: HTMLElement) => {
    control.focus();
    await user.keyboard('{Enter}');
  };

  it('stays on the filters after their Clear filters', async () => {
    const { user, navigate, rerender } = renderPage({ state: 'idle' });
    await rows();
    await pressFocused(user, screen.getByRole('button', { name: 'Clear filters' }));
    expect(navigate).toHaveBeenLastCalledWith('agents', { tab: 'sessions' });
    rerender(<SessionsTabHost search={{}} />);
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('group', { name: 'Filter sessions' })).toHaveFocus();
    });
  });

  it("stays on the page after the empty list's Clear filters", async () => {
    api.listSessions.mockResolvedValueOnce(listingOf());
    const { user, rerender } = renderPage({ state: 'idle' });
    const empty = await blockOf('No sessions match these filters');
    const page = screen.getByRole('group', { name: 'Filter sessions' }).parentElement;
    await pressFocused(user, within(empty).getByRole('button', { name: 'Clear filters' }));
    rerender(<SessionsTabHost search={{}} />);
    await waitFor(() => {
      expect(page).toHaveFocus();
    });
    expect(await rows()).toHaveLength(1);
    expect(page).toHaveFocus();
  });

  it("stays on the limits line after its Retry, through the read's answer", async () => {
    api.getMyLimits.mockRejectedValueOnce(away('limits'));
    const { user } = renderPage();
    const failed = await blockOf('limits are away');
    const line = failed.parentElement;
    await pressFocused(user, within(failed).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('2 of 5 sessions open')).toBeVisible();
    await waitFor(() => {
      expect(line).toHaveFocus();
    });
    expect(line).toHaveTextContent('2 of 5 sessions open');
  });

  it("stays on the filters after the Agent filter's Retry", async () => {
    api.listAgents.mockRejectedValueOnce(away('agents'));
    const { user } = renderPage();
    await screen.findByText('agents are away');
    await pressFocused(user, screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByRole('group', { name: 'Filter sessions' })).toHaveFocus();
    });
  });
});

describe('the dialog', () => {
  const dialog = () => screen.findByRole('dialog', { name: 'Open a session' });

  it('opens from the button with no agent chosen, and gives focus back', async () => {
    const { user } = renderPage({}, WRITER);
    await user.click(await openButton());
    const opened = await dialog();
    expect(await within(opened).findByRole('combobox', { name: 'Agent' })).toHaveTextContent(
      'Search agents',
    );
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await openButton()).toHaveFocus();
  });

  it('opens from the address on its agent, and leaves with the address', async () => {
    const { rerender } = renderPage({ open: 'writer' });
    expect(
      await within(await dialog()).findByRole('combobox', { name: 'Agent' }),
    ).toHaveTextContent('writer');
    rerender(<SessionsTabHost search={{}} />);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('reads the sessions and the limits again after an open, and moves to the session', async () => {
    const { user, navigate } = renderPage({ open: 'writer', state: 'idle' });
    const opened = await dialog();
    await within(opened).findByRole('combobox', { name: 'Version' });
    await settleReads();
    const before = readsMade();
    await user.click(within(opened).getByRole('button', { name: 'Open' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await settleReads();
    expect(navigate).toHaveBeenLastCalledWith('agents', { tab: 'sessions', session: 'ses-9' });
    expect(readsMade()).toEqual([(before[0] ?? 0) + 1, (before[1] ?? 0) + 1, before[2]]);
  });

  it('leaves a refusal that lands after it closed on the page, until it opens again', async () => {
    let refuse: (error: Error) => void = vi.fn();
    api.openSession.mockReturnValue(
      new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    );
    const { user } = renderPage({ open: 'writer' }, WRITER);
    const opened = await dialog();
    await within(opened).findByRole('combobox', { name: 'Version' });
    await user.click(within(opened).getByRole('button', { name: 'Open' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => {
      refuse(new ApiError('You have 5 of 5 sessions open.', 429));
    });
    const line = 'Could not open a session with writer: You have 5 of 5 sessions open.';
    expect(await screen.findByText(line)).toBeVisible();
    await user.click(await openButton());
    await dialog();
    expect(screen.queryByText(line)).toBeNull();
  });

  it('shows a refusal itself while it is open, and the page says nothing', async () => {
    api.openSession.mockRejectedValue(new ApiError('You have 5 of 5 sessions open.', 429));
    const { user } = renderPage({ open: 'writer' });
    const opened = await dialog();
    await within(opened).findByRole('combobox', { name: 'Version' });
    await user.click(within(opened).getByRole('button', { name: 'Open' }));
    expect(await within(opened).findByText('You have 5 of 5 sessions open.')).toBeVisible();
    expect(screen.queryByText(/Could not open a session/)).toBeNull();
  });
});

describe('the reads', () => {
  it('are one of each per open and per focus regained, and none by a timer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    renderPage();
    await rows();
    await settleReads();
    expect(readsMade()).toEqual([1, 1, 1]);
    refocusWindow();
    await settleReads();
    expect(readsMade()).toEqual([2, 2, 2]);
    await act(() => vi.advanceTimersByTimeAsync(3_600_000));
    expect(readsMade()).toEqual([2, 2, 2]);
  });
});
