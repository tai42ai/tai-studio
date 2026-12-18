/**
 * The schedule rows' ownership and state: Active · Paused read from `paused`, the
 * visibility and Disabled badges, the owner's Share… and Delete (another person's row
 * offers none), and the share it sends.
 */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SchedulingPage } from './SchedulingPage';
import { accountSessionProjection, makeClient, renderWithProviders, schedule } from './test-utils';

const rowOf = async (name: string): Promise<HTMLElement> => {
  const row = (await screen.findByText(name)).closest('tr');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
};

function renderPage(overrides: Parameters<typeof makeClient>[0]) {
  return renderWithProviders(<SchedulingPage search={{}} />, {
    client: makeClient({
      getServerDateTime: vi.fn().mockRejectedValue(new ApiError('no server time', 501)),
      ...overrides,
    }),
    projection: accountSessionProjection(),
  });
}

describe('SchedulingPage — ownership', () => {
  it('reads paused as Paused beside the visibility, and a disabled schedule as Disabled', async () => {
    renderPage({
      listSchedules: vi
        .fn()
        .mockResolvedValue([
          schedule({ name: 'running' }),
          schedule({ name: 'held', paused: true, shared_with: '*', enabled: false }),
        ]),
    });

    const running = await rowOf('running');
    expect(within(running).getByText('Active')).toBeInTheDocument();
    expect(within(running).getByText('Private')).toBeInTheDocument();
    const held = await rowOf('held');
    expect(within(held).getByText('Paused')).toBeInTheDocument();
    expect(within(held).getByText('Shared')).toBeInTheDocument();
    expect(within(held).getByText('Disabled')).toBeInTheDocument();
    expect(within(held).queryByRole('button', { name: /pause|resume/i })).not.toBeInTheDocument();
  });

  it("offers Share… and Delete on the caller's schedule and none on another person's", async () => {
    renderPage({
      listSchedules: vi
        .fn()
        .mockResolvedValue([
          schedule({ name: 'mine' }),
          schedule({ name: 'theirs', owner: 'bob', shared_with: '*' }),
        ]),
    });

    const mine = await rowOf('mine');
    expect(within(mine).getByRole('button', { name: 'Share schedule mine' })).toBeInTheDocument();
    expect(within(mine).getByRole('button', { name: 'Delete schedule mine' })).toBeInTheDocument();
    expect(within(await rowOf('theirs')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shares a schedule with everyone, then reloads the list', async () => {
    const user = userEvent.setup();
    const shareSchedule = vi.fn().mockResolvedValue({});
    const listSchedules = vi.fn().mockResolvedValue([schedule({ name: 'mine' })]);
    renderPage({ listSchedules, shareSchedule, listPrincipals: vi.fn().mockResolvedValue([]) });

    await user.click(await screen.findByRole('button', { name: 'Share schedule mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));

    await waitFor(() => {
      expect(shareSchedule).toHaveBeenCalledWith('mine', { with: '*' });
    });
    await waitFor(() => {
      expect(listSchedules).toHaveBeenCalledTimes(2);
    });
  });

  it('unshares a shared schedule through its unshare act', async () => {
    const user = userEvent.setup();
    const unshareSchedule = vi.fn().mockResolvedValue({});
    renderPage({
      listSchedules: vi.fn().mockResolvedValue([schedule({ name: 'mine', shared_with: '*' })]),
      unshareSchedule,
      listPrincipals: vi.fn().mockResolvedValue([]),
    });

    await user.click(await screen.findByRole('button', { name: 'Share schedule mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Unshare' }));

    await waitFor(() => {
      expect(unshareSchedule).toHaveBeenCalledExactlyOnceWith('mine');
    });
  });
});

describe('SchedulingPage — a share refused after its dialog is gone', () => {
  it("a share cancelled then refused shows the refusal under the page's header", async () => {
    const refused = deferred<never>();
    renderPage({
      listSchedules: vi.fn().mockResolvedValue([schedule({ name: 'mine' })]),
      listPrincipals: vi.fn().mockResolvedValue([]),
      shareSchedule: vi.fn(() => refused.promise),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Share schedule mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Share mine' })).toBeNull();

    refused.reject(new ApiError('sharing is off', 403));
    expect(
      await screen.findByText('Could not share schedule mine: sharing is off'),
    ).toBeInTheDocument();
  });
});
