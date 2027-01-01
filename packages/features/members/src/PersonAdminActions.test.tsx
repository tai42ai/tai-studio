import type { ApiClient, MemberRow, PersonLimits } from '@tai42/api-client';
import { cancelDialog, heldWrite } from '@tai42/test-support';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PersonAdminActions } from './PersonAdminActions';
import { adminProjection, wrapper } from './test-utils';

const MEMBER: MemberRow = {
  id: 'm-1',
  email: 'alice@example.com',
  role: 'editor',
  created_at: '2026-07-11T00:00:00Z',
  principals: [
    { user_id: 'p-1', display_name: 'Name p-1', disabled: false, role: 'editor' },
    { user_id: 'p-2', display_name: 'Name p-2', disabled: false, role: 'editor' },
  ],
  disabled: false,
  handle: 'handle-m-1',
  provider_name: 'Alpha',
  action_keys: [],
};

const NONE = {
  max_open_sessions: null,
  max_agents: null,
  max_lifetime_seconds: null,
  network_reach: null,
  environment_reach: null,
  share_with_everyone: null,
  max_publications: null,
  max_apps: null,
  max_publication_version_bytes: null,
  publish_not_live: null,
} as const;

const DEFAULTS = {
  max_open_sessions: 5,
  max_agents: 20,
  max_lifetime_seconds: 86400,
  network_reach: 'open',
  environment_reach: 'custom',
  share_with_everyone: true,
  max_publications: 20,
  max_apps: 5,
  max_publication_version_bytes: 268435456,
  publish_not_live: false,
} as const;

const LIMITS: PersonLimits = {
  person: 'm-1',
  override: NONE,
  defaults: DEFAULTS,
  effective: DEFAULTS,
};

function renderActions(overrides: Partial<ApiClient> = {}) {
  const client = {
    getLimits: vi.fn().mockResolvedValue(LIMITS),
    setLimits: vi.fn().mockResolvedValue(LIMITS),
    listTeamThings: vi.fn().mockResolvedValue({ items: [], next: null }),
    listMembers: vi.fn().mockResolvedValue({ members: [MEMBER], invites: [] }),
    ...overrides,
  } as unknown as ApiClient;
  render(
    <PersonAdminActions
      member={MEMBER}
      onPrincipalActLanded={vi.fn()}
      onPrincipalActRefused={vi.fn()}
      lineEnds={{ opened: vi.fn(), failed: vi.fn(), noted: vi.fn() }}
    />,
    {
      wrapper: wrapper(client, adminProjection()),
    },
  );
  return client;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('PersonAdminActions', () => {
  it('opens Team things… over every principal of the person, and its close drops it', async () => {
    const client = renderActions();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Team things…' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Team things of alice@example.com',
    });
    expect(
      await within(dialog).findByText('alice@example.com has no private or disabled things.'),
    ).toBeInTheDocument();
    expect(client.listTeamThings).toHaveBeenCalledWith(
      { owner: ['p-1', 'p-2'] },
      expect.anything(),
    );
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('shows Limits saved after a save, and drops it three seconds later', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderActions();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole('button', { name: 'Limits…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Limits for alice@example.com' });
    await user.type(await within(dialog).findByRole('spinbutton', { name: 'Agents' }), '25');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Limits saved');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Limits saved');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.queryByText('Limits saved')).toBeNull();
  });
});

describe('PersonAdminActions — a limits save that lands after its dialog was cancelled', () => {
  it('leaves the dialog opened since, and says the limits were saved', async () => {
    const save = heldWrite();
    renderActions({ setLimits: save.write });
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await user.click(screen.getByRole('button', { name: 'Limits…' }));
    await user.click(await screen.findByRole('button', { name: 'Save' }));
    await cancelDialog(screen.getByRole('dialog'));
    await user.click(screen.getByRole('button', { name: 'Team things…' }));

    await save.land(LIMITS);
    expect(
      screen.getByRole('dialog', { name: 'Team things of alice@example.com' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Limits saved')).toBeInTheDocument();
  });

  it.each([
    ['once its own read is shown', false],
    ['while its own first read is on its way', true],
  ])('shows the stored limits in the dialog opened again since, %s', async (_when, reading) => {
    const save = heldWrite();
    const agentsAt = (max_agents: number): PersonLimits => ({
      ...LIMITS,
      override: { ...NONE, max_agents },
    });
    const getLimits = vi.fn().mockResolvedValueOnce(agentsAt(30));
    if (reading) getLimits.mockReturnValueOnce(new Promise<never>(() => undefined));
    else getLimits.mockResolvedValueOnce(agentsAt(30));
    getLimits.mockResolvedValue(agentsAt(7));
    const client = renderActions({ getLimits, setLimits: save.write });
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await user.click(screen.getByRole('button', { name: 'Limits…' }));
    const agents = await screen.findByRole('spinbutton', { name: 'Agents' });
    await user.clear(agents);
    await user.type(agents, '7{Enter}');
    await cancelDialog(screen.getByRole('dialog'));
    await user.click(screen.getByRole('button', { name: 'Limits…' }));
    if (!reading) {
      expect(await screen.findByRole('spinbutton', { name: 'Agents' })).toHaveValue(30);
    }

    await save.land(agentsAt(7));
    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: 'Agents' })).toHaveValue(7);
    });
    expect(client.getLimits).toHaveBeenCalledTimes(3);
  });
});
