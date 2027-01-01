/**
 * The open dialog: its three fields in every state of their reads, the address it opens from and
 * leaves, the body it sends, a refusal, the keyboard, and the reads it makes.
 */
import { ApiError } from '@tai42/api-client';
import { agentsListKey, agentVersionsKey, type RouteSearch } from '@tai42/studio-sdk';
import { refocusWindow, settleReads } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, type Mock, onTestFinished, vi } from 'vitest';

import { OpenSessionDialog } from './OpenSessionDialog';
import { agentListing, agentVersion, makeSession, renderWithProviders } from './test-utils';

const VERSIONS = [
  agentVersion(1),
  agentVersion(2, { tags: ['stable', 'reviewed'], keepRunning: true }),
  agentVersion(3, { active: true }),
];

type Stubs = Record<
  'listAgents' | 'listAgentVersions' | 'getAgentVersion' | 'openSession' | 'listSessions',
  Mock
>;

let api: Stubs;

beforeEach(() => {
  api = {
    listAgents: vi.fn(() =>
      Promise.resolve(
        agentListing(
          { name: 'writer', kind: 'demo' },
          { name: 'reader', kind: 'deep-agent' },
          { name: 'old', enabled: false },
        ),
      ),
    ),
    listAgentVersions: vi.fn((name: string) =>
      Promise.resolve(name === 'reader' ? [agentVersion(7, { active: true })] : VERSIONS),
    ),
    getAgentVersion: vi.fn((_name: string, version: number) =>
      Promise.resolve(VERSIONS.find((entry) => entry.version === version) ?? agentVersion(version)),
    ),
    openSession: vi.fn(() => Promise.resolve(makeSession({ id: 'ses-9' }))),
    listSessions: vi.fn(() => Promise.resolve({ items: [], total: 0 })),
  };
});

function renderDialog(
  search: RouteSearch<'agents'> = {},
  seed?: Parameters<typeof renderWithProviders>[1]['seed'],
) {
  const onClose = vi.fn();
  const onFailed = vi.fn();
  const view = renderWithProviders(
    <OpenSessionDialog search={search} onClose={onClose} onFailed={onFailed} />,
    { client: api, seed },
  );
  return { ...view, onClose, onFailed, user: userEvent.setup() };
}

/** The runner process's rejection events; a browser package carries no Node types. */
interface RejectionSource {
  listeners(event: 'unhandledRejection'): ((reason: unknown) => void)[];
  on(event: 'unhandledRejection', listener: (reason: unknown) => void): void;
  removeAllListeners(event: 'unhandledRejection'): void;
}

/** Takes the test's unhandled rejections from the runner, which would fail on one. */
function catchRejections(): unknown[] {
  const { process } = globalThis as unknown as { readonly process: RejectionSource };
  const caught: unknown[] = [];
  const runners = process.listeners('unhandledRejection');
  process.removeAllListeners('unhandledRejection');
  process.on('unhandledRejection', (reason) => {
    caught.push(reason);
  });
  onTestFinished(() => {
    process.removeAllListeners('unhandledRejection');
    for (const listener of runners) process.on('unhandledRejection', listener);
  });
  return caught;
}

const agentControl = () => screen.findByRole('combobox', { name: 'Agent' });
const versionControl = () => screen.findByRole('combobox', { name: 'Version' });
const keepRunning = () => screen.getByRole('checkbox', { name: 'Keep running between turns' });
const openButton = () => screen.getByRole('button', { name: 'Open' });
const readsMade = () => [
  api.listAgents.mock.calls.length,
  api.listAgentVersions.mock.calls.length,
  api.getAgentVersion.mock.calls.length,
];

async function choose(user: ReturnType<typeof userEvent.setup>, field: string, option: string) {
  await user.click(await screen.findByRole('combobox', { name: field }));
  await user.click(await screen.findByRole('option', { name: option }));
}

/** The dialog on `writer`, its three reads landed. */
async function openedOnWriter() {
  const view = renderDialog({ open: 'writer' });
  await waitFor(() => {
    expect(keepRunning()).toBeEnabled();
  });
  return view;
}

describe('the Agent field', () => {
  it('opens with focus in it, empty, the Version hidden and Open disabled', async () => {
    renderDialog();
    const control = await agentControl();
    expect(control).toHaveTextContent('Search agents');
    await waitFor(() => {
      expect(control).toHaveFocus();
    });
    expect(screen.queryByText('Version')).toBeNull();
    expect(openButton()).toBeDisabled();
    expect(keepRunning()).toBeDisabled();
    expect(readsMade()).toEqual([1, 0, 0]);
  });

  it('lists each agent with its kind, a disabled one not choosable', async () => {
    const { user } = renderDialog();
    await user.click(await agentControl());
    expect(await screen.findByRole('option', { name: 'reader' })).toHaveAccessibleDescription(
      'deep-agent',
    );
    const disabled = screen.getByRole('option', { name: 'old (disabled)' });
    expect(disabled).toHaveAttribute('aria-disabled', 'true');
    await user.click(disabled);
    expect(openButton()).toBeDisabled();
  });

  it('is chosen from the address', async () => {
    await openedOnWriter();
    expect(await agentControl()).toHaveTextContent('writer');
    expect(openButton()).toBeEnabled();
  });

  it('says when the address names no agent of the list, until one is chosen', async () => {
    const { user } = renderDialog({ open: 'ghost' });
    const line = 'No agent named ghost is among your agents.';
    expect(await screen.findByText(line)).toBeVisible();
    expect(await agentControl()).toHaveTextContent('Search agents');
    expect(openButton()).toBeDisabled();
    await choose(user, 'Agent', 'writer');
    expect(screen.queryByText(line)).toBeNull();
    expect(openButton()).toBeEnabled();
  });

  it('leaves a disabled agent the address names unchosen', async () => {
    renderDialog({ open: 'old' });
    expect(await agentControl()).toHaveTextContent('Search agents');
    expect(screen.queryByText(/No agent named/)).toBeNull();
    expect(openButton()).toBeDisabled();
  });

  it('gives way to a line and a link where the caller has no agents', async () => {
    api.listAgents.mockResolvedValue(agentListing());
    renderDialog({ open: 'writer' });
    const link = await screen.findByRole('link', { name: 'Agents screen' });
    expect(link).toHaveAttribute('href', '/agents');
    expect(link.parentElement).toHaveTextContent(
      'You have no agents. Create one on the Agents screen.',
    );
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(openButton()).toBeDisabled();
  });

  it("shows the server's text with Retry where its first read fails", async () => {
    api.listAgents.mockRejectedValueOnce(new ApiError('agents are away', 503));
    const { user } = renderDialog({ open: 'writer' });
    expect(await screen.findByText('agents are away')).toBeVisible();
    expect(openButton()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await agentControl()).toHaveTextContent('writer');
  });

  it('waits for its own read over a copy another screen left', async () => {
    let land: (listing: ReturnType<typeof agentListing>) => void = vi.fn();
    api.listAgents.mockReturnValue(
      new Promise((resolve) => {
        land = resolve;
      }),
    );
    renderDialog({ open: 'writer' }, (queryClient) => {
      queryClient.setQueryData(agentsListKey, agentListing({ name: 'reader' }));
    });
    await settleReads();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByText(/No agent named/)).toBeNull();
    act(() => {
      land(agentListing({ name: 'writer' }));
    });
    expect(await agentControl()).toHaveTextContent('writer');
  });
});

describe('the Version field', () => {
  it('lists the versions newest first with their tags, the active one chosen', async () => {
    const { user } = await openedOnWriter();
    expect(await versionControl()).toHaveTextContent('v3 (active)');
    await user.click(await versionControl());
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'v3 (active)',
      'v2 (stable, reviewed)',
      'v1',
    ]);
  });

  it('after a rollback chooses the active version, not the newest, and opens on it', async () => {
    api.listAgentVersions.mockResolvedValue([
      agentVersion(1),
      agentVersion(2, { tags: ['stable'], active: true }),
      agentVersion(3),
    ]);
    const { user } = await openedOnWriter();
    expect(await versionControl()).toHaveTextContent('v2 (active) (stable)');
    expect(api.getAgentVersion).toHaveBeenCalledTimes(1);
    expect(api.getAgentVersion).toHaveBeenCalledWith('writer', 2, expect.any(AbortSignal));
    await user.click(openButton());
    expect(api.openSession).toHaveBeenCalledWith({ agent: 'writer', agent_version: 2 });
  });

  it('starts again from the active one of another agent', async () => {
    const { user } = await openedOnWriter();
    await choose(user, 'Version', 'v1');
    await choose(user, 'Agent', 'reader');
    await waitFor(async () => {
      expect(await versionControl()).toHaveTextContent('v7 (active)');
    });
  });

  it('where its first read fails, shows the text with Retry and opens on no version', async () => {
    api.listAgentVersions.mockRejectedValueOnce(new ApiError('versions are away', 503));
    const { user } = renderDialog({ open: 'writer' });
    expect(await screen.findByText('versions are away')).toBeVisible();
    expect(keepRunning()).toBeDisabled();
    await user.click(openButton());
    expect(api.openSession).toHaveBeenCalledWith({ agent: 'writer' });
  });

  it('a failed first read over a copy another screen left is still its failure', async () => {
    api.listAgentVersions.mockRejectedValueOnce(new ApiError('versions are away', 503));
    const { user } = renderDialog({ open: 'writer' }, (queryClient) => {
      queryClient.setQueryData(agentVersionsKey('writer'), [agentVersion(1)]);
    });
    expect(await screen.findByText('versions are away')).toBeVisible();
    expect(screen.queryByText(/Could not refresh/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await versionControl()).toHaveTextContent('v3 (active)');
  });
});

describe('the keep-running box', () => {
  it("shows the chosen version's own value and is not sent untouched", async () => {
    const { user } = await openedOnWriter();
    expect(keepRunning()).not.toBeChecked();
    expect(keepRunning()).toHaveAccessibleDescription(
      "The agent's engine stays up while the session is idle, until its idle shutdown.",
    );
    await choose(user, 'Version', 'v2 (stable, reviewed)');
    await waitFor(() => {
      expect(keepRunning()).toBeChecked();
    });
    await user.click(openButton());
    expect(api.openSession).toHaveBeenCalledWith({ agent: 'writer', agent_version: 2 });
  });

  it("keeps the person's value through a change of version and sends it", async () => {
    const { user } = await openedOnWriter();
    await user.click(keepRunning());
    await user.click(keepRunning());
    await choose(user, 'Version', 'v2 (stable, reviewed)');
    expect(keepRunning()).toBeEnabled();
    expect(keepRunning()).not.toBeChecked();
    await user.click(openButton());
    expect(api.openSession).toHaveBeenCalledWith({
      agent: 'writer',
      agent_version: 2,
      keep_running: false,
    });
  });

  it('is disabled, neither on nor off, while its read loads or has failed', async () => {
    let fail: (error: Error) => void = vi.fn();
    api.getAgentVersion.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    const { user } = renderDialog({ open: 'writer' });
    await versionControl();
    expect(keepRunning()).toBeDisabled();
    expect(keepRunning()).toBePartiallyChecked();
    act(() => {
      fail(new ApiError('version is away', 503));
    });
    expect(await screen.findByText('version is away')).toBeVisible();
    expect(keepRunning()).toBeDisabled();
    expect(keepRunning()).toBePartiallyChecked();
    expect(openButton()).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(keepRunning()).toBeEnabled();
    });
    expect(screen.queryByText('version is away')).toBeNull();
  });
});

describe('a failed re-read', () => {
  it.each(['listAgents', 'listAgentVersions', 'getAgentVersion'] as const)(
    'of %s is one line in the head, the fields kept, and Retry reads again',
    async (read) => {
      const { user } = await openedOnWriter();
      api[read].mockRejectedValueOnce(new ApiError('away for now', 503));
      refocusWindow();
      const line = await screen.findByText('Could not refresh agents: away for now');
      expect(await agentControl()).toHaveTextContent('writer');
      expect(await versionControl()).toHaveTextContent('v3 (active)');
      expect(keepRunning()).toBeEnabled();
      await user.click(
        within(line.closest<HTMLElement>('[role="alert"]') ?? line).getByRole('button', {
          name: 'Retry',
        }),
      );
      await waitFor(() => {
        expect(screen.queryByText(/Could not refresh/)).toBeNull();
      });
    },
  );
});

describe('a choice gone back to', () => {
  it('keeps the value its version was read with where the re-read fails', async () => {
    const { user } = await openedOnWriter();
    await choose(user, 'Version', 'v2 (stable, reviewed)');
    await waitFor(() => {
      expect(keepRunning()).toBeChecked();
    });
    api.getAgentVersion.mockRejectedValueOnce(new ApiError('away for now', 503));
    await choose(user, 'Version', 'v3 (active)');
    expect(await screen.findByText('Could not refresh agents: away for now')).toBeVisible();
    expect(keepRunning()).toBeEnabled();
    expect(keepRunning()).not.toBeChecked();
  });

  it('keeps the versions its agent was read with where the re-read fails', async () => {
    const { user } = await openedOnWriter();
    await choose(user, 'Agent', 'reader');
    await settleReads();
    api.listAgentVersions.mockRejectedValueOnce(new ApiError('away for now', 503));
    await choose(user, 'Agent', 'writer');
    expect(await screen.findByText('Could not refresh agents: away for now')).toBeVisible();
    expect(await versionControl()).toHaveTextContent('v3 (active)');
  });
});

describe('an agent that leaves the listing', () => {
  it.each([
    ['named by the address', undefined],
    ['picked', 'reader'],
  ])('%s is no longer chosen, and nothing is read for it', async (_how, picked) => {
    const { user, queryClient } = await openedOnWriter();
    if (picked !== undefined) await choose(user, 'Agent', picked);
    await choose(user, 'Version', picked === undefined ? 'v1' : 'v7 (active)');
    await settleReads();
    const [, versionLists, versions] = readsMade();
    const left = picked ?? 'writer';
    api.listAgents.mockResolvedValue(
      agentListing(
        ...['writer', 'reader'].filter((name) => name !== left).map((name) => ({ name })),
      ),
    );
    // The listing alone is read again, so every other read counted is one the dialog began.
    await act(() => queryClient.invalidateQueries({ queryKey: agentsListKey }));
    await settleReads();
    expect(await agentControl()).toHaveTextContent('Search agents');
    expect(screen.queryByRole('combobox', { name: 'Version' })).toBeNull();
    expect(openButton()).toBeDisabled();
    expect(keepRunning()).toBePartiallyChecked();
    expect(readsMade().slice(1)).toEqual([versionLists, versions]);
  });
});

describe('the open', () => {
  it('leaves the address without `open`, then moves to the session', async () => {
    const { user, navigate, onClose, onFailed } = renderDialog({
      tab: 'sessions',
      open: 'writer',
      state: 'idle',
    });
    await versionControl();
    await user.click(openButton());
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(api.openSession).toHaveBeenCalledWith({ agent: 'writer', agent_version: 3 });
    expect(navigate.mock.calls).toEqual([
      ['agents', { tab: 'sessions', state: 'idle' }, { replace: true }],
      ['agents', { tab: 'sessions', session: 'ses-9' }],
    ]);
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('reads Opening… while in flight and sends once', async () => {
    api.openSession.mockReturnValue(new Promise(() => undefined));
    const { user } = await openedOnWriter();
    await user.click(openButton());
    const pending = await screen.findByRole('button', { name: 'Opening…' });
    await user.click(pending);
    expect(api.openSession).toHaveBeenCalledTimes(1);
  });

  it.each([
    [429, 'You have 5 of 5 sessions open.'],
    [404, "agent 'writer' not found"],
    [409, 'sign in to the engine first'],
  ])("shows a %i's text as the server's, the values kept", async (status, text) => {
    api.openSession.mockRejectedValue(new ApiError(text, status));
    const { user, onClose, onFailed, navigate } = await openedOnWriter();
    await choose(user, 'Version', 'v1');
    await user.click(openButton());
    expect(await screen.findByText(text)).toBeVisible();
    expect(await agentControl()).toHaveTextContent('writer');
    expect(await versionControl()).toHaveTextContent('v1');
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('tells its host a refusal that lands after the dialog left', async () => {
    let refuse: (error: Error) => void = vi.fn();
    api.openSession.mockReturnValue(
      new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    );
    const { user, onFailed, unmount } = await openedOnWriter();
    await user.click(openButton());
    unmount();
    const refusal = new ApiError('limit reached', 429);
    refuse(refusal);
    await waitFor(() => {
      expect(onFailed).toHaveBeenCalled();
    });
    expect(onFailed.mock.calls[0]).toEqual([
      { error: refusal, scope: 'open a session', about: 'open a session with writer' },
    ]);
  });

  it('shows the refusal also where its host throws on being told', async () => {
    api.openSession.mockRejectedValue(new ApiError('limit reached', 429));
    const hostError = new Error('host broke');
    const rejections = catchRejections();
    const { user, onFailed } = await openedOnWriter();
    onFailed.mockImplementation(() => {
      throw hostError;
    });
    await user.click(openButton());
    expect(await screen.findByText('limit reached')).toBeVisible();
    await waitFor(() => {
      expect(rejections).toEqual([hostError]);
    });
  });
});

describe('the close', () => {
  it('on Escape takes `open` out of the address and keeps the filters', async () => {
    const { user, navigate, onClose } = renderDialog({
      tab: 'sessions',
      open: 'writer',
      agent: 'reader',
    });
    await versionControl();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls).toEqual([
      ['agents', { tab: 'sessions', agent: 'reader' }, { replace: true }],
    ]);
  });

  it('leaves the address also where its host throws on being told', async () => {
    const thrown = vi.fn((event: ErrorEvent) => {
      event.preventDefault();
    });
    globalThis.addEventListener('error', thrown);
    onTestFinished(() => {
      globalThis.removeEventListener('error', thrown);
    });
    const { user, navigate, onClose } = renderDialog({ tab: 'sessions', open: 'writer' });
    onClose.mockImplementation(() => {
      throw new Error('host broke');
    });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(navigate.mock.calls).toEqual([['agents', { tab: 'sessions' }, { replace: true }]]);
    expect(thrown.mock.calls[0]?.[0].message).toContain('host broke');
  });

  it('on Cancel leaves an address that holds no `open` as it is', async () => {
    const { user, navigate, onClose } = renderDialog({ state: 'idle' });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('Enter on the keep-running box', () => {
  it('opens the session', async () => {
    const { user } = await openedOnWriter();
    act(() => {
      keepRunning().focus();
    });
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(api.openSession).toHaveBeenCalledTimes(1);
    });
    expect(keepRunning()).not.toBeChecked();
  });
});

describe('the reads', () => {
  it('are three per open, one of each per choice, three per focus regained, and none otherwise', async () => {
    const { user } = await openedOnWriter();
    expect(readsMade()).toEqual([1, 1, 1]);
    await choose(user, 'Version', 'v1');
    await settleReads();
    expect(readsMade()).toEqual([1, 1, 2]);
    await choose(user, 'Agent', 'reader');
    await settleReads();
    expect(readsMade()).toEqual([1, 2, 3]);
    refocusWindow();
    await settleReads();
    expect(readsMade()).toEqual([2, 3, 4]);
    await user.click(keepRunning());
    await settleReads();
    expect(readsMade()).toEqual([2, 3, 4]);
  });
});
