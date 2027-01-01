import { ApiError, type MeProjection } from '@tai42/api-client';
import {
  cancelDialog,
  heldWrite,
  refocusWindow,
  sandboxProfile,
  unheldLineEnds,
} from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SandboxProfilesTab } from './SandboxProfilesTab';
import { pageClient } from './test-settings-page';
import { fullProjection, renderWithProviders, scopedProjection } from './test-utils';

const PROFILE_PATH = '/api/sandbox/profiles/{name}';

const DEFAULT = sandboxProfile({
  name: 'default',
  owner: 'deployment',
  visibility: 'shared',
  shared_with: '*',
});
const MINE = sandboxProfile();
const THEIRS = sandboxProfile({
  name: 'large',
  network: 'internal',
  cpu: 2.5,
  memory_mb: 4096,
  disk_class: 'fast',
  idle_seconds: 600,
  owner: 'u-other',
  visibility: 'shared',
  shared_with: ['u-test', 'u-third'],
  enabled: false,
});

function renderTab(
  over: Parameters<typeof pageClient>[0] = {},
  projection: MeProjection = fullProjection(),
) {
  const listSandboxProfiles = vi.fn(() => Promise.resolve({ items: [DEFAULT, THEIRS, MINE] }));
  const client = pageClient({ listSandboxProfiles, ...over });
  renderWithProviders(<SandboxProfilesTab lineEnds={unheldLineEnds} />, { client, projection });
  return { listSandboxProfiles };
}

const setup = () => userEvent.setup({ delay: null, pointerEventsCheck: 0 });

async function cellsOf(name: string): Promise<(string | null)[]> {
  const row = (await screen.findByRole('rowheader', { name })).closest('tr');
  if (row === null) throw new Error(`no row holds ${name}`);
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
}

/** The items of `name`'s row menu, opened. */
async function menuOf(user: ReturnType<typeof setup>, name: string): Promise<(string | null)[]> {
  await user.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
  return screen.getAllByRole('menuitem').map((item) => item.textContent);
}

async function act(user: ReturnType<typeof setup>, name: string, item: string) {
  await menuOf(user, name);
  await user.click(screen.getByRole('menuitem', { name: item }));
  return within(await screen.findByRole('dialog'));
}

describe('SandboxProfilesTab', () => {
  it('lists the profiles in reach with their limits and how each is shared', async () => {
    renderTab();
    expect(await cellsOf('large')).toEqual([
      'internal',
      '2.5',
      '4096 MiB',
      'fast',
      '600 s',
      'Shared with 2Disabled',
      'Actions',
    ]);
    expect(await cellsOf('small')).toEqual([
      "Person's reach",
      'Default',
      'Default',
      'Default',
      '1800 s',
      'Private',
      'Actions',
    ]);
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Name',
      'Network',
      'CPU',
      'Memory',
      'Disk class',
      'Idle',
      'Visibility',
      'Actions',
    ]);
    expect(screen.getByRole('rowheader', { name: 'small' })).toHaveClass('tai-table-id');
  });

  it('says so where no profile is in reach, inviting to add one', async () => {
    renderTab({ listSandboxProfiles: () => Promise.resolve({ items: [] }) });
    expect(await screen.findByText('No sandbox profiles')).toBeInTheDocument();
    expect(
      await screen.findByText('Add one to set the limits a sandbox runs with.'),
    ).toBeInTheDocument();
  });

  it("shows the opening read's failure with Retry, a failed re-read over the rows", async () => {
    let down = true;
    renderTab({
      listSandboxProfiles: () =>
        down
          ? Promise.reject(new ApiError('profiles down', 502))
          : Promise.resolve({ items: [MINE] }),
    });
    const user = setup();
    expect(await screen.findByText('profiles down')).toBeInTheDocument();
    down = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByRole('rowheader', { name: 'small' });
    down = true;
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh sandbox profiles: profiles down'),
    ).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'small' })).toBeInTheDocument();
  });
});

describe('SandboxProfilesTab: what each caller is offered', () => {
  it('offers an administrator the edit of every profile, and the share and delete of their own', async () => {
    const user = setup();
    renderTab();
    expect(await screen.findByRole('button', { name: 'Add profile…' })).toBeInTheDocument();
    expect(await menuOf(user, 'small')).toEqual(['Edit…', 'Share…', 'Delete']);
    await user.keyboard('{Escape}');
    expect(await menuOf(user, 'large')).toEqual(['Edit…']);
  });

  it("offers no share and no delete of the deployment's own profile, access control off", async () => {
    renderTab({}, fullProjection({ access_control_enabled: false }));
    expect(await menuOf(setup(), 'default')).toEqual(['Edit…']);
  });

  it('offers a caller without the fenced routes their own acts alone, and says who adds one', async () => {
    renderTab(
      {},
      scopedProjection({
        routes: [
          { path: '/api/sandbox/profiles', methods: ['GET'] },
          { path: PROFILE_PATH, methods: ['GET', 'DELETE'] },
          { path: `${PROFILE_PATH}/share`, methods: ['POST'] },
        ],
      }),
    );
    expect(await menuOf(setup(), 'small')).toEqual(['Share…', 'Delete']);
    expect(screen.queryByRole('button', { name: 'Actions for large' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add profile…' })).toBeNull();
    expect(
      screen.getByText(
        'Adding a sandbox profile is outside your access — it needs an administrator.',
      ),
    ).toBeInTheDocument();
  });
});

describe('SandboxProfilesTab: its acts', () => {
  it('adds a profile, then reads the list again', async () => {
    const user = setup();
    const createSandboxProfile = vi.fn().mockResolvedValue(MINE);
    const { listSandboxProfiles } = renderTab({ createSandboxProfile });
    await user.click(await screen.findByRole('button', { name: 'Add profile…' }));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'tiny');
    await user.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(createSandboxProfile).toHaveBeenCalledOnce();
    expect(listSandboxProfiles).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Saved.')).toBeNull();
  });

  it('says Saved. after an edit, until the next dialog opens', async () => {
    const user = setup();
    const editSandboxProfile = vi.fn().mockResolvedValue(THEIRS);
    const { listSandboxProfiles } = renderTab({ editSandboxProfile });
    const dialog = await act(user, 'large', 'Edit…');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(listSandboxProfiles).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: 'Add profile…' }));
    expect(screen.queryByText('Saved.')).toBeNull();
  });

  it('leaves the dialog opened since where a cancelled edit lands', async () => {
    const user = setup();
    const edit = heldWrite();
    renderTab({ editSandboxProfile: edit.write });
    const dialog = await act(user, 'small', 'Edit…');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await cancelDialog(screen.getByRole('dialog'));
    await user.click(screen.getByRole('button', { name: 'Add profile…' }));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'tiny');
    await edit.land(MINE);
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('tiny');
    expect(screen.queryByText('Saved.')).toBeNull();
  });

  it('shares a profile of the caller, then reads the list again', async () => {
    const user = setup();
    const shareSandboxProfile = vi.fn().mockResolvedValue({});
    const { listSandboxProfiles } = renderTab({ shareSandboxProfile });
    const dialog = await act(user, 'small', 'Share…');
    await user.click(dialog.getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(shareSandboxProfile).toHaveBeenCalledWith('small', { with: '*' });
    expect(listSandboxProfiles).toHaveBeenCalledTimes(2);
  });

  it('returns a shared profile of the caller to private', async () => {
    const user = setup();
    const unshareSandboxProfile = vi.fn().mockResolvedValue({});
    renderTab({
      listSandboxProfiles: () =>
        Promise.resolve({ items: [{ ...MINE, visibility: 'shared', shared_with: '*' }] }),
      unshareSandboxProfile,
    });
    const dialog = await act(user, 'small', 'Share…');
    await user.click(dialog.getByRole('button', { name: 'Unshare' }));
    await waitFor(() => {
      expect(unshareSandboxProfile).toHaveBeenCalledWith('small');
    });
  });

  it('deletes a profile once confirmed, a refusal standing in the confirm', async () => {
    const user = setup();
    const deleteSandboxProfile = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('the store is read-only', 409))
      .mockResolvedValueOnce({ name: 'small' });
    const { listSandboxProfiles } = renderTab({ deleteSandboxProfile });
    const dialog = await act(user, 'small', 'Delete');
    expect(dialog.getByRole('heading', { name: 'Delete small?' })).toBeInTheDocument();
    expect(
      dialog.getByText(
        'Agents, code tools, servers by command and published apps under this profile fail at their next open or start.',
      ),
    ).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Delete' }));
    expect(await dialog.findByText('the store is read-only')).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(deleteSandboxProfile).toHaveBeenLastCalledWith('small');
    expect(listSandboxProfiles).toHaveBeenCalledTimes(3);
  });
});
