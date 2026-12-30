/**
 * The schedule rows' ownership and state: Active · Paused read from `paused`, the
 * visibility and Disabled badges, the owner's Share… and Delete (another person's row
 * offers none), and the share it sends.
 */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog, heldWrite } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SchedulingPage } from './SchedulingPage';
import {
  accountSessionProjection,
  gateOffProjection,
  makeClient,
  renderWithProviders,
  schedulableTags,
  schedule,
} from './test-utils';

const rowOf = async (name: string): Promise<HTMLElement> => {
  const row = (await screen.findByText(name)).closest('tr');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
};

function renderPage(
  overrides: Parameters<typeof makeClient>[0],
  projection = accountSessionProjection(),
) {
  return renderWithProviders(<SchedulingPage search={{}} />, {
    client: makeClient({
      getServerDateTime: vi.fn().mockRejectedValue(new ApiError('no server time', 501)),
      ...overrides,
    }),
    projection,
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

  it('offers an owner whose role only reads schedules neither act', async () => {
    renderPage(
      { listSchedules: vi.fn().mockResolvedValue([schedule({ name: 'mine' })]) },
      accountSessionProjection({ routes: [{ path: '/api/schedules', methods: ['GET'] }] }),
    );

    expect(within(await rowOf('mine')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shares a schedule with everyone, then reloads the list', async () => {
    const user = userEvent.setup();
    const shareSchedule = vi.fn().mockResolvedValue({});
    const listSchedules = vi.fn().mockResolvedValue([schedule({ name: 'mine' })]);
    renderPage({
      listSchedules,
      shareSchedule,
      listPrincipals: vi.fn().mockResolvedValue([]),
      getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
    });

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

  it('reads a schedule as shared after a share that landed and answered an error', async () => {
    const user = userEvent.setup();
    let landed = false;
    renderPage({
      listSchedules: vi.fn(() =>
        Promise.resolve([schedule({ name: 'mine', shared_with: landed ? '*' : null })]),
      ),
      shareSchedule: vi.fn(() => {
        landed = true;
        return Promise.reject(new ApiError('the gateway timed out', 504));
      }),
      listPrincipals: vi.fn().mockResolvedValue([]),
      getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
    });

    await user.click(await screen.findByRole('button', { name: 'Share schedule mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(await within(dialog).findByText(/the gateway timed out/)).toBeInTheDocument();
    expect(within(await rowOf('mine')).getByText('Shared')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Share schedule mine' }));
    const reopened = await screen.findByRole('dialog', { name: 'Share mine' });
    expect(within(reopened).getByRole('button', { name: 'Unshare' })).toBeInTheDocument();
  });

  it('unshares a shared schedule through its unshare act', async () => {
    const user = userEvent.setup();
    const unshareSchedule = vi.fn().mockResolvedValue({});
    renderPage({
      listSchedules: vi.fn().mockResolvedValue([schedule({ name: 'mine', shared_with: '*' })]),
      unshareSchedule,
      listPrincipals: vi.fn().mockResolvedValue([]),
      getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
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
      getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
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

describe('SchedulingPage — a write that ends after its dialog was cancelled', () => {
  function openPage(
    overrides: Parameters<typeof makeClient>[0],
    projection = accountSessionProjection(),
  ) {
    renderPage(
      {
        listSchedules: vi
          .fn()
          .mockResolvedValue([schedule({ name: 'first' }), schedule({ name: 'second' })]),
        listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
        ...overrides,
      },
      projection,
    );
    return userEvent.setup({ delay: null, pointerEventsCheck: 0 });
  }
  type User = ReturnType<typeof openPage>;

  async function deleteFirst(user: User): Promise<void> {
    await user.click(await screen.findByRole('button', { name: 'Delete schedule first' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await cancelDialog(screen.getByRole('dialog'));
  }

  async function addSent(user: User, sent: ReturnType<typeof heldWrite>): Promise<void> {
    await user.click(await screen.findByRole('button', { name: 'Add schedule' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText('Name'), 'sent');
    const picker = await dialog.findByRole('combobox', { name: 'Tool' });
    await waitFor(() => {
      expect(picker).toBeEnabled();
    });
    await user.click(picker);
    await user.click(await screen.findByRole('option', { name: /run_report/ }));
    await user.type(dialog.getByLabelText('Cron expression'), '0 2 * * *');
    await user.click(dialog.getByRole('button', { name: 'Create schedule' }));
    await waitFor(() => {
      expect(sent.write).toHaveBeenCalledTimes(1);
    });
    await cancelDialog(screen.getByRole('dialog'));
  }

  it('leaves the confirm opened since where a delete lands', async () => {
    const remove = heldWrite();
    const user = openPage({ deleteSchedule: remove.write });
    await deleteFirst(user);
    await user.click(screen.getByRole('button', { name: 'Delete schedule second' }));

    await remove.land({ name: 'first', deleted: true });
    expect(within(screen.getByRole('dialog')).getByText('second')).toBeInTheDocument();
  });

  it('leaves the form opened since, and what is typed there, where an add lands', async () => {
    const add = heldWrite();
    const user = openPage({ addSchedule: add.write }, gateOffProjection());
    await addSent(user, add);
    await user.click(screen.getByRole('button', { name: 'Add schedule' }));
    await user.type(screen.getByLabelText('Name'), 'typed');

    await add.land({});
    expect(screen.getByLabelText('Name')).toHaveValue('typed');
  });

  it('says a refused delete under the header until the next dialog opens', async () => {
    const remove = heldWrite();
    const user = openPage({ deleteSchedule: remove.write });
    await deleteFirst(user);

    await remove.refuse(new ApiError('the backend is read-only', 409));
    const line = 'Could not delete schedule first: the backend is read-only';
    expect(screen.getByText(line)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add schedule' }));
    expect(screen.queryByText(line)).not.toBeInTheDocument();
  });

  it('says a refused add under the header', async () => {
    const add = heldWrite();
    const user = openPage({ addSchedule: add.write }, gateOffProjection());
    await addSent(user, add);

    await add.refuse(new ApiError('the backend is read-only', 409));
    expect(
      screen.getByText('Could not add schedule sent: the backend is read-only'),
    ).toBeInTheDocument();
  });
});
