import { type ApiClient, ApiError } from '@tai42/api-client';
import { refocusWindow, settleReads, unheldLineEnds } from '@tai42/test-support';
import { onlineManager, QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { settingsProfileKey } from './keys';
import type { ProfileBody } from './profile-secrets';
import { ProfileFormDialog } from './ProfileFormDialog';
import { ProfilesTab } from './ProfilesTab';
import { fullProjection, renderWithProviders } from './test-utils';

const EDIT = 'Edit profile prod';

function prodBody(): ProfileBody {
  return { description: 'Production settings', env: { PLAIN: 'hello' }, secret_keys: [] };
}

/** The profile's door on a server the test drives: its copy, whether it is down, and a held read. */
function profileServer() {
  const server = { stored: prodBody(), down: false, held: false };
  let waiting: (() => void)[] = [];
  const getSettingsProfile = vi.fn(async (): Promise<ProfileBody> => {
    if (server.held) {
      await new Promise<void>((resolve) => {
        waiting.push(resolve);
      });
    }
    if (server.down) throw new ApiError('bad gateway', 502);
    return server.stored;
  });
  const putSettingsProfile = vi.fn((_name: string, body: ProfileBody) => {
    server.stored = body;
    return Promise.resolve({ ok: true as const, version: 2 });
  });
  const client = {
    listSettingsProfiles: () =>
      Promise.resolve([{ name: 'prod', description: 'Production settings' }]),
    getSettingsSchema: () => Promise.resolve({ groups: [] }),
    getSettingsProfile,
    putSettingsProfile,
  } as unknown as ApiClient;
  /** Answer the held reads, and every read from now on at once. */
  const release = async (): Promise<void> => {
    server.held = false;
    const answered = waiting;
    waiting = [];
    act(() => {
      for (const resolve of answered) resolve();
    });
    await settleReads();
  };
  return { server, client, getSettingsProfile, putSettingsProfile, release };
}

function renderTab(client: ApiClient, queryClient?: QueryClient): void {
  renderWithProviders(<ProfilesTab lineEnds={unheldLineEnds} readOnly={false} />, {
    client,
    projection: fullProjection(),
    queryClient,
  });
}

/** A cache whose copy of the profile is still fresh, so a first open reads nothing. */
function freshCache(): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  queryClient.setQueryData(settingsProfileKey('prod'), prodBody());
  return queryClient;
}

async function openDialog(user: ReturnType<typeof userEvent.setup>, opener = EDIT) {
  await user.click(await screen.findByRole('button', { name: opener }));
  return screen.findByRole('dialog');
}

async function escapeTo(user: ReturnType<typeof userEvent.setup>, opener = EDIT): Promise<void> {
  await user.keyboard('{Escape}');
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  await waitFor(() => {
    expect(screen.getByRole('button', { name: opener })).toHaveFocus();
  });
}

function expectSkeleton(dialog: HTMLElement): void {
  expect(dialog.querySelector('.tai-skeleton')).not.toBeNull();
  expect(within(dialog).queryByRole('alert')).toBeNull();
  expect(within(dialog).queryByRole('button', { name: 'Save profile' })).toBeNull();
}

const plainField = (): Promise<HTMLElement> => screen.findByLabelText('Value of variable PLAIN');

afterEach(() => {
  onlineManager.setOnline(true);
});

describe('ProfileFormDialog — what an edit opens on', () => {
  it('waits on the skeleton, not the last failure, while the read of a reopening is in flight', async () => {
    const { server, client, release } = profileServer();
    renderTab(client);
    const user = userEvent.setup();
    await openDialog(user);
    await plainField();
    await user.keyboard('{Escape}');
    server.down = true;
    expect(await within(await openDialog(user)).findByText('bad gateway')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    server.down = false;
    server.held = true;
    const dialog = await openDialog(user);
    await settleReads();
    expectSkeleton(dialog);
    await release();
    expect(await plainField()).toHaveValue('hello');
  });

  it('waits on the skeleton while the re-read after a save is paused offline, then opens on the saved body', async () => {
    const { server, client, putSettingsProfile } = profileServer();
    let land: () => void = () => undefined;
    putSettingsProfile.mockImplementation(
      (_name, body) =>
        new Promise((resolve) => {
          land = () => {
            server.stored = body;
            resolve({ ok: true, version: 2 });
          };
        }),
    );
    renderTab(client);
    const user = userEvent.setup();
    await openDialog(user);
    await user.type(await plainField(), 'x');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    act(() => {
      onlineManager.setOnline(false);
      land();
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(putSettingsProfile).toHaveBeenCalledTimes(1);
    const dialog = await openDialog(user);
    await settleReads();
    expectSkeleton(dialog);
    act(() => {
      onlineManager.setOnline(true);
    });
    expect(await plainField()).toHaveValue('hellox');
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeEnabled();
  });

  it('waits on the skeleton on a reopening over a cached copy, then opens on the copy its read returns', async () => {
    const { server, client, release } = profileServer();
    renderTab(client);
    const user = userEvent.setup();
    await openDialog(user);
    expect(await plainField()).toHaveValue('hello');
    await user.keyboard('{Escape}');
    server.stored = { ...prodBody(), env: { PLAIN: 'changed elsewhere' } };
    server.held = true;
    const dialog = await openDialog(user);
    await settleReads();
    expectSkeleton(dialog);
    await release();
    expect(within(dialog).getByLabelText('Value of variable PLAIN')).toHaveValue(
      'changed elsewhere',
    );
  });

  it('waits on the skeleton over an empty cache while offline', async () => {
    const { client } = profileServer();
    renderTab(client);
    await screen.findByRole('button', { name: EDIT });
    act(() => {
      onlineManager.setOnline(false);
    });
    const dialog = await openDialog(userEvent.setup());
    await settleReads();
    expectSkeleton(dialog);
  });
});

describe('ProfileFormDialog — the open form through a re-read', () => {
  it('takes the newer copy a re-read brings while unchanged, and saves the newer document', async () => {
    const { server, client, putSettingsProfile } = profileServer();
    renderTab(client);
    const user = userEvent.setup();
    await openDialog(user);
    expect(await plainField()).toHaveValue('hello');
    const newer: ProfileBody = {
      description: 'Described elsewhere',
      env: { PLAIN: 'changed elsewhere', ADDED: 'added elsewhere' },
      secret_keys: ['ADDED'],
    };
    server.stored = newer;
    refocusWindow();
    await waitFor(() => {
      expect(screen.getByLabelText('Value of variable PLAIN')).toHaveValue('changed elsewhere');
    });
    expect(screen.getByLabelText('Value of variable ADDED')).toHaveValue('added elsewhere');
    expect(screen.getByLabelText('Profile description')).toHaveValue('Described elsewhere');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => {
      expect(putSettingsProfile).toHaveBeenCalledExactlyOnceWith('prod', newer);
    });
  });

  it('stays up with what is typed and holds "Save profile" while the re-read is in flight', async () => {
    const { server, client, getSettingsProfile, release } = profileServer();
    renderTab(client);
    const user = userEvent.setup();
    await openDialog(user);
    const field = await plainField();
    await user.type(field, 'x');
    const reads = getSettingsProfile.mock.calls.length;
    server.held = true;
    refocusWindow();
    await waitFor(() => {
      expect(getSettingsProfile.mock.calls.length).toBeGreaterThan(reads);
    });
    await settleReads();
    expect(field).toBeInTheDocument();
    expect(field).toHaveValue('hellox');
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled();
    await release();
    expect(field).toHaveValue('hellox');
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeEnabled();
  });

  it('stays up with what is typed and holds "Save profile" while the re-read is paused offline', async () => {
    const { client, getSettingsProfile } = profileServer();
    renderTab(client);
    const user = userEvent.setup();
    await openDialog(user);
    const field = await plainField();
    await user.type(field, 'x');
    const reads = getSettingsProfile.mock.calls.length;
    act(() => {
      onlineManager.setOnline(false);
    });
    refocusWindow();
    await settleReads();
    expect(getSettingsProfile).toHaveBeenCalledTimes(reads);
    expect(field).toHaveValue('hellox');
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled();
    act(() => {
      onlineManager.setOnline(true);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save profile' })).toBeEnabled();
    });
    expect(field).toBeInTheDocument();
    expect(field).toHaveValue('hellox');
  });
});

describe('ProfileFormDialog — focus', () => {
  it('returns to the opener on Escape at the skeleton, on a first open and on a reopen', async () => {
    const { server, client, release } = profileServer();
    server.held = true;
    renderTab(client);
    const user = userEvent.setup();
    expectSkeleton(await openDialog(user));
    await escapeTo(user);
    await release();
    server.held = true;
    expectSkeleton(await openDialog(user));
    await escapeTo(user);
  });

  it('returns to the opener on Escape and on Close at the wall, on a first open and on a reopen', async () => {
    const { server, client } = profileServer();
    server.down = true;
    renderTab(client);
    const user = userEvent.setup();
    await within(await openDialog(user)).findByText('bad gateway');
    await escapeTo(user);
    await within(await openDialog(user)).findByText('bad gateway');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: EDIT })).toHaveFocus();
    });
  });

  it('returns to the opener on Escape and on Cancel at the form, on a first open and on a reopen', async () => {
    const { client } = profileServer();
    renderTab(client);
    const user = userEvent.setup();
    await openDialog(user);
    await plainField();
    await escapeTo(user);
    await openDialog(user);
    await plainField();
    await escapeTo(user);
    await openDialog(user);
    await plainField();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: EDIT })).toHaveFocus();
    });
  });

  it('returns to the opener on Escape at the form of a first open over a cached copy', async () => {
    const { client } = profileServer();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(settingsProfileKey('prod'), prodBody());
    renderTab(client, queryClient);
    const user = userEvent.setup();
    await openDialog(user);
    await plainField();
    await escapeTo(user);
  });

  it('starts on the first field of an edit that opens on a fresh cached copy, and returns to the opener', async () => {
    const { client, getSettingsProfile } = profileServer();
    renderTab(client, freshCache());
    const user = userEvent.setup();
    await openDialog(user);
    expect(screen.getByLabelText('Profile description')).toHaveFocus();
    expect(getSettingsProfile).not.toHaveBeenCalled();
    await escapeTo(user);
  });

  it('starts on the first field of a create, and returns to "New profile"', async () => {
    const { client } = profileServer();
    renderTab(client);
    const user = userEvent.setup();
    await openDialog(user, 'New profile');
    expect(screen.getByLabelText('Profile name')).toHaveFocus();
    await escapeTo(user, 'New profile');
  });

  it('moves to the first field when the form takes the place of the skeleton', async () => {
    const { server, client, release } = profileServer();
    server.held = true;
    renderTab(client);
    const dialog = await openDialog(userEvent.setup());
    expectSkeleton(dialog);
    await release();
    expect(within(dialog).getByLabelText('Profile description')).toHaveFocus();
  });

  it('moves to the first field when Retry brings the form in place of the wall, and returns to the opener', async () => {
    const { server, client, release } = profileServer();
    server.down = true;
    renderTab(client);
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    await within(dialog).findByText('bad gateway');
    server.down = false;
    server.held = true;
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    expectSkeleton(dialog);
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await release();
    expect(within(dialog).getByLabelText('Profile description')).toHaveFocus();
    await escapeTo(user);
  });
});

describe('ProfileFormDialog — a renamed secret', () => {
  it('stays masked and is saved as secret under its new name', async () => {
    const { server, client, putSettingsProfile } = profileServer();
    server.stored = { ...prodBody(), secret_keys: ['PLAIN'] };
    renderTab(client);
    const user = userEvent.setup();
    await openDialog(user);
    await user.type(await screen.findByLabelText('Name of variable PLAIN'), '2');
    expect(screen.getByLabelText('Value of variable PLAIN2')).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => {
      expect(putSettingsProfile).toHaveBeenCalledExactlyOnceWith('prod', {
        description: 'Production settings',
        env: { PLAIN2: 'hello' },
        secret_keys: ['PLAIN2'],
      });
    });
  });
});

describe('ProfileFormDialog — the name of a create', () => {
  it('refuses the name of an existing profile in the form, and sends nothing', async () => {
    const { client, putSettingsProfile } = profileServer();
    renderTab(client);
    const user = userEvent.setup();
    await openDialog(user, 'New profile');
    const name = screen.getByLabelText('Profile name');
    await user.type(name, 'prod');
    expect(screen.getByText('A profile with that name already exists.')).toBeInTheDocument();
    const create = screen.getByRole('button', { name: 'Create profile' });
    expect(create).toBeDisabled();
    await user.type(name, '{Enter}');
    expect(putSettingsProfile).not.toHaveBeenCalled();
    await user.type(name, '-2');
    expect(screen.queryByText('A profile with that name already exists.')).toBeNull();
    await waitFor(() => {
      expect(create).toBeEnabled();
    });
  });

  it('waits until the profile list is read, which may hold the name by then', async () => {
    const { client } = profileServer();
    let answer: () => void = () => undefined;
    const listSettingsProfiles = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            answer = () => {
              resolve([{ name: 'staging', description: '' }]);
            };
          }),
      );
    renderTab({ ...client, listSettingsProfiles });
    const user = userEvent.setup();
    await openDialog(user, 'New profile');
    await user.type(screen.getByLabelText('Profile name'), 'staging');
    expect(screen.getByRole('button', { name: 'Create profile' })).toBeDisabled();
    expect(screen.queryByText('A profile with that name already exists.')).toBeNull();
    act(() => {
      answer();
    });
    expect(await screen.findByText('A profile with that name already exists.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create profile' })).toBeDisabled();
  });

  it('says a list that could not be read again, and holds the create until Retry reads it', async () => {
    const { client } = profileServer();
    let down = false;
    const listSettingsProfiles = vi.fn(() =>
      down ? Promise.reject(new ApiError('bad gateway', 502)) : Promise.resolve([]),
    );
    renderTab({ ...client, listSettingsProfiles });
    const user = userEvent.setup();
    await screen.findByRole('button', { name: 'New profile' });
    down = true;
    const dialog = within(await openDialog(user, 'New profile'));
    await user.type(screen.getByLabelText('Profile name'), 'staging');
    expect(
      await dialog.findByText('Could not refresh create profile: bad gateway'),
    ).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Create profile' })).toBeDisabled();
    down = false;
    await user.click(dialog.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(dialog.getByRole('button', { name: 'Create profile' })).toBeEnabled();
    });
  });
});

describe('ProfileFormDialog — a refused save', () => {
  it('is shown in the dialog, which stays open', async () => {
    const { client, putSettingsProfile } = profileServer();
    putSettingsProfile.mockRejectedValue(new ApiError('settings store is down', 503));
    const onClose = vi.fn();
    renderWithProviders(
      <ProfileFormDialog
        onFailed={vi.fn()}
        name="prod"
        ownedSecret={new Map()}
        onClose={onClose}
      />,
      { client },
    );
    const user = userEvent.setup();
    await plainField();
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText('settings store is down')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('ProfileFormDialog — close', () => {
  it('closes once when Escape lands mid-submit and the write later lands', async () => {
    const { client, putSettingsProfile } = profileServer();
    let land: () => void = () => undefined;
    putSettingsProfile.mockImplementation(
      () =>
        new Promise((resolve) => {
          land = () => {
            resolve({ ok: true, version: 2 });
          };
        }),
    );
    const onClose = vi.fn();
    renderWithProviders(
      <ProfileFormDialog
        onFailed={vi.fn()}
        name="prod"
        ownedSecret={new Map()}
        onClose={onClose}
      />,
      { client },
    );
    const user = userEvent.setup();
    await plainField();
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(putSettingsProfile).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      land();
    });
    await settleReads();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
