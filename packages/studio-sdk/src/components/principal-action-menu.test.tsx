import type { ApiClient, PrincipalEnd } from '@tai42/api-client';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { deferred } from '../testing';
import {
  PrincipalActionMenu,
  type PrincipalActionSubject,
  type RolesRead,
} from './principal-action-menu';
import { stubQuery } from './test-picker-reads';
import { completionOwed, renderAsAdmin, UNLANDED } from './test-principal-harness';

/** A rejection the API client would throw for `status`. */
function refusal(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

const SUBJECT: PrincipalActionSubject = {
  userId: 'p-robot',
  name: 'Robot',
  disabled: false,
  role: 'viewer',
  isOwn: false,
};

const ROLES: RolesRead = stubQuery({
  data: [{ name: 'admin' }, { name: 'editor' }, { name: 'viewer' }],
});

/** An end with a choice due: the principal owns two presets, one of them used by another. */
const END: PrincipalEnd = {
  owns: [{ kind: 'presets', noun: 'presets', names: ['daily', 'weekly'] }],
  used_by_others: [
    {
      kind: 'presets',
      noun: 'preset',
      name: 'daily',
      holders: [
        {
          kind: 'hook',
          name: 'nightly',
          summary: 'hook nightly',
          tag: 'hooks',
          owned_kind: 'hooks',
          locator: { name: 'nightly' },
        },
      ],
    },
  ],
};

const LAST_ADMIN = 'the last enabled admin principal cannot be demoted, disabled or deleted';

function renderMenu(
  client: Partial<ApiClient> = {},
  subject: PrincipalActionSubject = SUBJECT,
  roles: RolesRead = ROLES,
) {
  const api = {
    updatePrincipal: vi.fn().mockResolvedValue({}),
    deletePrincipal: vi.fn().mockResolvedValue({}),
    getPrincipalEnd: vi.fn().mockResolvedValue({ owns: [], used_by_others: [] }),
    ...client,
  };
  const onLanded = vi.fn();
  const onRefused = vi.fn();
  const onRolesNeeded = vi.fn();
  const lineEnds = { opened: vi.fn(), failed: vi.fn(), noted: vi.fn() };
  renderAsAdmin(
    <PrincipalActionMenu
      subject={subject}
      roles={roles}
      onRolesNeeded={onRolesNeeded}
      onLanded={onLanded}
      onRefused={onRefused}
      lineEnds={lineEnds}
    />,
    api,
  );
  return { api, onLanded, onRefused, onRolesNeeded, lineEnds };
}

async function choose(item: string, name = 'Robot'): Promise<void> {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: `Actions for ${name}` }));
  await user.click(screen.getByRole('menuitem', { name: item }));
}

describe('PrincipalActionMenu', () => {
  it('offers Rename, Disable, Change role and Remove on an enabled principal', async () => {
    renderMenu();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Actions for Robot' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Rename…',
      'Disable',
      'Change role…',
      'Remove…',
    ]);
  });

  it('offers Enable in place of Disable on a disabled principal', async () => {
    renderMenu({}, { ...SUBJECT, disabled: true });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Actions for Robot' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Rename…',
      'Enable',
      'Change role…',
      'Remove…',
    ]);
  });

  it('renames the principal and hands the landed act back', async () => {
    const { api, onLanded } = renderMenu();
    await choose('Rename…');
    const dialog = screen.getByRole('dialog', { name: 'Rename Robot' });
    const user = userEvent.setup();
    const input = within(dialog).getByRole('textbox', { name: 'Display name' });
    await user.clear(input);
    await user.type(input, 'Robot two');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(onLanded).toHaveBeenCalledWith(null);
    });
    expect(api.updatePrincipal).toHaveBeenCalledWith('p-robot', { display_name: 'Robot two' });
    expect(screen.queryByRole('dialog', { name: 'Rename Robot' })).toBeNull();
  });

  it('keeps the focus in the name field when Enter renames, and renames once', async () => {
    const user = userEvent.setup();
    let refuse: (error: Error) => void = () => undefined;
    const updatePrincipal = vi.fn(
      () =>
        new Promise<never>((_resolve, reject) => {
          refuse = reject;
        }),
    );
    renderMenu({ updatePrincipal });
    await choose('Rename…');
    const name = screen.getByLabelText('Display name');
    await user.clear(name);
    await user.type(name, 'Helper{Enter}');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Saving…' })).toBeInTheDocument();
    });
    expect(name).not.toHaveAttribute('disabled');
    expect(name).toHaveAttribute('readonly');
    expect(name).toHaveFocus();
    await user.keyboard('x{Enter}');
    expect(name).toHaveValue('Helper');
    expect(updatePrincipal).toHaveBeenCalledTimes(1);

    refuse(refusal('name taken', 409));
    expect(await screen.findByText('name taken')).toBeInTheDocument();
    expect(name).not.toHaveAttribute('readonly');
    expect(name).toHaveFocus();
  });

  it('asks once before disabling, with the line for another principal', async () => {
    const { api } = renderMenu();
    await choose('Disable');
    const dialog = screen.getByRole('dialog', { name: 'Disable Robot' });
    expect(
      within(dialog).getByText(
        'Open sessions stop, personal connections are revoked, shared connections and team things pass to you, and API keys stop authenticating until Robot is enabled again.',
      ),
    ).toBeInTheDocument();
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Disable' }));
    await waitFor(() => {
      expect(api.updatePrincipal).toHaveBeenCalledWith('p-robot', { disabled: true });
    });
  });

  it("reads the caller's own line on the caller's own row", async () => {
    renderMenu({}, { ...SUBJECT, isOwn: true });
    await choose('Disable');
    expect(
      within(screen.getByRole('dialog', { name: 'Disable Robot' })).getByText(
        'Open sessions stop, personal connections are revoked, and API keys stop authenticating until another administrator enables you again; your shared connections and team things stay yours.',
      ),
    ).toBeInTheDocument();
  });

  it('enables a disabled principal with a confirm that is not destructive', async () => {
    const { api } = renderMenu({}, { ...SUBJECT, disabled: true });
    await choose('Enable');
    const dialog = screen.getByRole('dialog', { name: 'Enable Robot' });
    expect(
      within(dialog).getByText(
        'API keys authenticate again and new sessions may open. What passed to an administrator when Robot was disabled stays where it went.',
      ),
    ).toBeInTheDocument();
    const enable = within(dialog).getByRole('button', { name: 'Enable' });
    expect(enable).toHaveClass('tai-btn-primary');
    expect(enable).not.toHaveClass('tai-btn-danger');
    await userEvent.setup().click(enable);
    await waitFor(() => {
      expect(api.updatePrincipal).toHaveBeenCalledWith('p-robot', { disabled: false });
    });
  });

  it.each([
    ['Keep them as mine', 'keep'],
    ['Delete them — Everything that uses them fails from now on.', 'delete'],
  ])('removes the principal once "%s" is picked, sending it', async (label, owned) => {
    const user = userEvent.setup();
    const { api, onLanded } = renderMenu({ getPrincipalEnd: vi.fn().mockResolvedValue(END) });
    await choose('Remove…');
    const dialog = within(screen.getByRole('dialog', { name: 'Remove Robot?' }));
    expect(dialog.getByRole('button', { name: 'Remove' })).toBeDisabled();
    expect(await dialog.findByText('Owns 2 presets')).toBeInTheDocument();
    expect(api.getPrincipalEnd).toHaveBeenCalledWith('p-robot', expect.any(AbortSignal));
    expect(dialog.getByText('preset daily — hook nightly')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Remove' })).toBeDisabled();
    await user.click(dialog.getByRole('radio', { name: label }));
    await user.click(dialog.getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(onLanded).toHaveBeenCalledWith(null);
    });
    expect(api.deletePrincipal).toHaveBeenCalledExactlyOnceWith('p-robot', { owned });
  });

  it('removes a principal that owns nothing with no choice asked', async () => {
    const { api } = renderMenu();
    await choose('Remove…');
    const dialog = within(screen.getByRole('dialog', { name: 'Remove Robot?' }));
    expect(await dialog.findByText('Owns nothing.')).toBeInTheDocument();
    expect(dialog.queryByRole('radio')).toBeNull();
    await userEvent.setup().click(dialog.getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(api.deletePrincipal).toHaveBeenCalledWith('p-robot', { owned: null });
    });
  });

  it("holds the removal while what the principal owns cannot be read, showing the read's error", async () => {
    renderMenu({ getPrincipalEnd: vi.fn().mockRejectedValue(new Error('bad gateway')) });
    await choose('Remove…');
    const dialog = within(screen.getByRole('dialog', { name: 'Remove Robot?' }));
    expect(await dialog.findByText('bad gateway')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Remove' })).toBeDisabled();
  });

  it('changes the role from the roles listing, asking for it while the dialog is open', async () => {
    const { api, onRolesNeeded } = renderMenu();
    await choose('Change role…');
    expect(onRolesNeeded).toHaveBeenLastCalledWith(true);
    const dialog = screen.getByRole('dialog', { name: 'Change role of Robot' });
    expect(dialog).toHaveAccessibleDescription('What Robot and every key they hold may reach.');
    const user = userEvent.setup();
    await user.click(within(dialog).getByRole('combobox', { name: 'Role' }));
    await user.click(screen.getByRole('option', { name: 'editor' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updatePrincipal).toHaveBeenCalledWith('p-robot', { role: 'editor' });
    });
    expect(onRolesNeeded).toHaveBeenLastCalledWith(false);
  });

  it('saves the role shown before after a change that answered an error', async () => {
    const updatePrincipal = vi
      .fn()
      .mockRejectedValueOnce(refusal('the answer was lost', 502))
      .mockResolvedValue({});
    const { onLanded, onRefused } = renderMenu({ updatePrincipal });
    await choose('Change role…');
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Role' }));
    await user.click(screen.getByRole('option', { name: 'admin' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('the answer was lost')).toBeInTheDocument();
    expect(onRefused).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('combobox', { name: 'Role' }));
    await user.click(screen.getByRole('option', { name: 'viewer' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(onLanded).toHaveBeenCalledWith(null);
    });
    expect(updatePrincipal).toHaveBeenLastCalledWith('p-robot', { role: 'viewer' });
    expect(onRefused).toHaveBeenCalledTimes(1);
  });

  it('saves the name shown before after a rename that answered an error', async () => {
    const updatePrincipal = vi
      .fn()
      .mockRejectedValueOnce(refusal('the answer was lost', 502))
      .mockResolvedValue({});
    renderMenu({ updatePrincipal });
    await choose('Rename…');
    const user = userEvent.setup();
    const name = screen.getByRole('textbox', { name: 'Display name' });
    await user.type(name, ' two{Enter}');
    expect(await screen.findByText('the answer was lost')).toBeInTheDocument();
    await user.clear(name);
    await user.type(name, 'Robot{Enter}');
    await waitFor(() => {
      expect(updatePrincipal).toHaveBeenLastCalledWith('p-robot', { display_name: 'Robot' });
    });
  });

  it('shows "Loading roles…" while the roles listing is first read', async () => {
    renderMenu({}, SUBJECT, stubQuery({ isPending: true }));
    await choose('Change role…');
    expect(
      within(screen.getByRole('dialog', { name: 'Change role of Robot' })).getByRole('combobox', {
        name: 'Role',
      }),
    ).toHaveTextContent('Loading roles…');
  });

  it("shows the roles listing's failure with Retry", async () => {
    const roles = stubQuery<RolesRead['data']>({
      isError: true,
      error: new Error('roles down'),
    });
    renderMenu({}, SUBJECT, roles);
    await choose('Change role…');
    expect(screen.getByText('roles down')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(roles.refetch).toHaveBeenCalledTimes(1);
  });

  it("keeps the dialog open on a refusal, showing the server's text", async () => {
    const { onLanded } = renderMenu({
      updatePrincipal: vi.fn().mockRejectedValue(refusal(LAST_ADMIN, 409)),
    });
    await choose('Disable');
    const dialog = screen.getByRole('dialog', { name: 'Disable Robot' });
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Disable' }));
    expect(await within(dialog).findByText(new RegExp(LAST_ADMIN))).toBeInTheDocument();
    expect(onLanded).not.toHaveBeenCalled();
  });

  it("closes on an act that landed with its completion owed and hands back the server's text", async () => {
    const text = 'the principal was disabled; its enforcement was not refreshed';
    const { onLanded, onRefused } = renderMenu({
      updatePrincipal: vi.fn().mockRejectedValue(completionOwed(text)),
    });
    await choose('Disable');
    await userEvent.setup().click(
      within(screen.getByRole('dialog', { name: 'Disable Robot' })).getByRole('button', {
        name: 'Disable',
      }),
    );
    await waitFor(() => {
      expect(onLanded).toHaveBeenCalledWith(text);
    });
    expect(onRefused).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Disable Robot' })).toBeNull();
  });

  it('leaves the dialog opened since where a cancelled act lands', async () => {
    const user = userEvent.setup();
    let land = (): void => undefined;
    const updatePrincipal = vi.fn(
      () =>
        new Promise<never>((resolve) => {
          land = () => {
            resolve({} as never);
          };
        }),
    );
    const { onLanded, onRolesNeeded } = renderMenu({ updatePrincipal });
    await choose('Disable');
    await user.click(screen.getByRole('button', { name: 'Disable' }));
    expect(updatePrincipal).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await choose('Change role…');

    land();
    await waitFor(() => {
      expect(onLanded).toHaveBeenCalledWith(null);
    });
    expect(screen.getByRole('dialog', { name: 'Change role of Robot' })).toBeInTheDocument();
    expect(onRolesNeeded).toHaveBeenLastCalledWith(true);
  });

  /** What each act's dialog needs before its confirm, and the words its line reads. */
  const ACTS: readonly [
    string,
    string,
    boolean,
    (user: ReturnType<typeof userEvent.setup>) => Promise<void>,
    string,
  ][] = [
    [
      'Rename…',
      'Save',
      false,
      async (user) => {
        await user.type(screen.getByRole('textbox', { name: 'Display name' }), ' two');
      },
      'rename Robot',
    ],
    [
      'Change role…',
      'Save',
      false,
      async (user) => {
        await user.click(screen.getByRole('combobox', { name: 'Role' }));
        await user.click(screen.getByRole('option', { name: 'editor' }));
      },
      'change role of Robot',
    ],
    ['Disable', 'Disable', false, () => Promise.resolve(), 'disable Robot'],
    ['Enable', 'Enable', true, () => Promise.resolve(), 'enable Robot'],
    [
      'Remove…',
      'Remove',
      false,
      async () => {
        await screen.findByText('Owns nothing.');
      },
      'remove Robot',
    ],
  ];

  it.each(ACTS)(
    "tells a refused %s to the page's line only once its dialog is cancelled",
    async (item, confirm, disabled, prepare, about) => {
      const user = userEvent.setup();
      const refused = refusal(LAST_ADMIN, 409);
      const late = deferred<never>();
      const write = vi.fn().mockRejectedValueOnce(refused).mockReturnValueOnce(late.promise);
      const { lineEnds, onLanded } = renderMenu(
        { updatePrincipal: write, deletePrincipal: write },
        { ...SUBJECT, disabled },
      );
      await choose(item);
      expect(lineEnds.opened).toHaveBeenCalledTimes(1);
      await prepare(user);
      await user.click(screen.getByRole('button', { name: confirm }));
      expect(await screen.findByText(LAST_ADMIN)).toBeInTheDocument();
      expect(lineEnds.failed).not.toHaveBeenCalled();

      await user.click(screen.getByRole('button', { name: confirm }));
      expect(write).toHaveBeenCalledTimes(2);
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      await choose('Rename…');
      expect(lineEnds.opened).toHaveBeenCalledTimes(2);
      await act(async () => {
        late.reject(refused);
        await Promise.resolve();
      });
      expect(lineEnds.failed).toHaveBeenCalledTimes(1);
      expect(lineEnds.failed).toHaveBeenCalledWith(
        expect.objectContaining({ error: refused, about }),
      );
      expect(screen.queryByText(LAST_ADMIN)).not.toBeInTheDocument();
      expect(onLanded).not.toHaveBeenCalled();
    },
  );

  it("hands a cancelled act that landed with its completion owed back as landed, never to the page's line", async () => {
    const user = userEvent.setup();
    const late = deferred<never>();
    const { lineEnds, onLanded } = renderMenu({ updatePrincipal: vi.fn(() => late.promise) });
    await choose('Disable');
    await user.click(screen.getByRole('button', { name: 'Disable' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await act(async () => {
      late.reject(completionOwed('its enforcement was not refreshed'));
      await Promise.resolve();
    });
    expect(onLanded).toHaveBeenCalledWith('its enforcement was not refreshed');
    expect(lineEnds.failed).not.toHaveBeenCalled();
  });

  it.each(UNLANDED)('keeps the dialog open on %s: the act did not land', async (_what, answer) => {
    const { onLanded } = renderMenu({ updatePrincipal: vi.fn().mockRejectedValue(answer) });
    await choose('Disable');
    const dialog = screen.getByRole('dialog', { name: 'Disable Robot' });
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Disable' }));
    expect(await within(dialog).findByText(answer.message)).toBeInTheDocument();
    expect(onLanded).not.toHaveBeenCalled();
  });
});
