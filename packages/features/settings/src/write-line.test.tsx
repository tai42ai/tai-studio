/**
 * The settings page's write line: a write refused after its dialog was cancelled is said under
 * the page's header, whichever tab the person moved to; a refusal its dialog is still open for
 * stays in it; the next dialog ends the line. A refusal a dialog on screen has its own line for
 * is said there, and on the page once that dialog is gone too. A form's own refusal stays in the
 * form while it is there, and is the page's once a tab switch has taken the form away.
 */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { cancelDialog, completionOwed, heldWrite, settleReads } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SettingsPage } from './SettingsPage';
import { pageClient, ROBOT } from './test-settings-page';
import { fullProjection, renderWithProviders } from './test-utils';

const REFUSAL = 'the store is read-only';
const refused = new ApiError(REFUSAL, 409);

const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });

async function press(name: string): Promise<void> {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  await user.click(button);
}

/** Pick `option` in the control `label` names. */
async function pick(label: string, option: string): Promise<void> {
  await user.click(await screen.findByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

/** Open the row menu of the sandbox profile `small` on `item`. */
async function pickSandboxAct(item: string): Promise<void> {
  await press('Actions for small');
  await user.click(screen.getByRole('menuitem', { name: item }));
}

async function fillPrincipal(name: string): Promise<void> {
  await user.type(screen.getByRole('textbox', { name: 'Display name' }), name);
  await pick('Role', 'viewer');
  await press('Create principal');
}

interface Door {
  readonly door: string;
  readonly tab: string;
  readonly method: keyof ApiClient;
  /** Opens the write's dialog. */
  readonly open: () => Promise<void>;
  /** Fills and sends the dialog's write. */
  readonly send: () => Promise<void>;
  readonly said: string;
}

const DOORS: readonly Door[] = [
  {
    door: 'profile create',
    tab: 'Profiles',
    method: 'putSettingsProfile',
    open: () => press('New profile'),
    send: async () => {
      await user.type(screen.getByLabelText('Profile name'), 'staging');
      await press('Create profile');
    },
    said: 'create profile staging',
  },
  {
    door: 'profile edit',
    tab: 'Profiles',
    method: 'putSettingsProfile',
    open: () => press('Edit profile prod'),
    send: () => press('Save profile'),
    said: 'save profile prod',
  },
  {
    door: 'profile delete',
    tab: 'Profiles',
    method: 'deleteSettingsProfile',
    open: () => press('Delete profile prod'),
    send: () => press('Delete profile'),
    said: 'delete profile prod',
  },
  {
    door: 'role create',
    tab: 'Roles',
    method: 'createRole',
    open: () => press('Create role'),
    send: async () => {
      await user.type(screen.getByLabelText('Role name'), 'auditor');
      await press('Create');
    },
    said: 'create role auditor',
  },
  {
    door: 'role delete',
    tab: 'Roles',
    method: 'deleteRole',
    open: () => press('Delete role viewer'),
    send: () => press('Delete role'),
    said: 'delete role viewer',
  },
  {
    door: 'key edit',
    tab: 'API keys',
    method: 'editApiKey',
    open: () => press('Edit key alice'),
    send: () => press('Save'),
    said: 'save the API key of alice',
  },
  {
    door: 'key revoke',
    tab: 'API keys',
    method: 'revokeApiKey',
    open: () => press('Revoke key alice'),
    send: () => press('Revoke'),
    said: 'revoke the API key of alice',
  },
  {
    door: 'sandbox profile create',
    tab: 'Sandbox profiles',
    method: 'createSandboxProfile',
    open: () => press('Add profile…'),
    send: async () => {
      await user.type(screen.getByRole('textbox', { name: 'Name' }), 'large');
      await press('Create');
    },
    said: 'add sandbox profile large',
  },
  {
    door: 'sandbox profile edit',
    tab: 'Sandbox profiles',
    method: 'editSandboxProfile',
    open: () => pickSandboxAct('Edit…'),
    send: () => press('Save'),
    said: 'save sandbox profile small',
  },
  {
    door: 'sandbox profile share',
    tab: 'Sandbox profiles',
    method: 'shareSandboxProfile',
    open: () => pickSandboxAct('Share…'),
    send: () => press('Share'),
    said: 'share sandbox profile small',
  },
  {
    door: 'sandbox profile delete',
    tab: 'Sandbox profiles',
    method: 'deleteSandboxProfile',
    open: () => pickSandboxAct('Delete'),
    send: () => press('Delete'),
    said: 'delete sandbox profile small',
  },
  {
    door: 'service principal create',
    tab: 'Service principals',
    method: 'createPrincipal',
    open: () => press('Create a service principal'),
    send: () => fillPrincipal('Relay'),
    said: 'create principal Relay',
  },
  {
    door: 'service principal disable',
    tab: 'Service principals',
    method: 'updatePrincipal',
    open: async () => {
      await press('Actions for Robot');
      await user.click(screen.getByRole('menuitem', { name: 'Disable' }));
    },
    send: () => press('Disable'),
    said: 'disable Robot',
  },
];

async function openTab(tab: string): Promise<void> {
  await user.click(await screen.findByRole('tab', { name: tab }));
}

/** Render the page on `tab` with `method` held. */
async function renderOn(tab: string, method: keyof ApiClient) {
  const held = heldWrite();
  renderWithProviders(<SettingsPage search={{}} />, {
    client: pageClient({ [method]: held.write }),
    projection: fullProjection(),
  });
  await openTab(tab);
  return {
    ...held,
    sent: () =>
      waitFor(() => {
        expect(held.write).toHaveBeenCalledOnce();
      }),
  };
}

const lineOf = (said: string): string => `Could not ${said}: ${REFUSAL}`;

describe('SettingsPage write line', () => {
  it.each(DOORS)(
    'says a refused $door whose dialog was cancelled, until the next dialog opens',
    async ({ tab, method, open, send, said }) => {
      const { refuse, sent } = await renderOn(tab, method);
      await open();
      await send();
      await sent();
      await cancelDialog(screen.getByRole('dialog'));

      await refuse(refused);
      expect(screen.getByText(lineOf(said))).toBeInTheDocument();
      await open();
      expect(screen.queryByText(lineOf(said))).toBeNull();
    },
  );

  it.each(DOORS)(
    'leaves a refused $door in its dialog while it is open',
    async ({ tab, method, open, send, said }) => {
      const { refuse, sent } = await renderOn(tab, method);
      await open();
      await send();
      await sent();
      await refuse(refused);
      expect(within(screen.getByRole('dialog')).getByRole('alert')).toBeInTheDocument();
      expect(screen.queryByText(new RegExp(`^Could not ${said}`))).toBeNull();
    },
  );

  it('says a refused role delete on the tab the person moved to', async () => {
    const { refuse, sent } = await renderOn('Roles', 'deleteRole');
    await press('Delete role viewer');
    await press('Delete role');
    await sent();
    await cancelDialog(screen.getByRole('dialog'));
    await openTab('Profiles');
    await screen.findByRole('button', { name: 'New profile' });

    await refuse(refused);
    expect(screen.getByText(lineOf('delete role viewer'))).toBeInTheDocument();
  });

  it.each([
    ['a diff', 'Diff profile prod'],
    ['a history', 'Version history for prod'],
    ['an apply', 'Apply profile prod'],
  ])('is ended by the opening of %s', async (_what, opener) => {
    const { refuse, sent } = await renderOn('Profiles', 'deleteSettingsProfile');
    await press('Delete profile prod');
    await press('Delete profile');
    await sent();
    await cancelDialog(screen.getByRole('dialog'));
    await refuse(refused);
    expect(screen.getByText(lineOf('delete profile prod'))).toBeInTheDocument();
    await press(opener);
    expect(screen.queryByText(lineOf('delete profile prod'))).toBeNull();
  });

  it("says a service principal's refused team thing once its dialogs are gone", async () => {
    const { refuse, sent } = await renderOn('Service principals', 'disableTeamThing');
    await press('Team things…');
    await press('Actions for digest');
    await user.click(screen.getByRole('menuitem', { name: 'Disable' }));
    await press('Disable');
    await sent();
    await press('Cancel');
    await press('Close');

    await refuse(refused);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(lineOf('disable digest (presets)'))).toBeInTheDocument();
  });
});

describe('SettingsPage: a refused rollback', () => {
  const HISTORIES: readonly {
    readonly record: string;
    readonly tab: string;
    readonly method: keyof ApiClient;
    readonly opener: string;
  }[] = [
    {
      record: 'profile prod',
      tab: 'Profiles',
      method: 'rollbackSettingsProfile',
      opener: 'Version history for prod',
    },
    {
      record: 'role viewer',
      tab: 'Roles',
      method: 'rollbackRole',
      opener: 'Version history for viewer',
    },
    {
      record: 'the policy of alice',
      tab: 'API keys',
      method: 'rollbackPolicy',
      opener: 'Policy history for alice',
    },
  ];

  /** Send version 1's rollback of `history`, then cancel its confirm. */
  async function rollBackThenCancel({ tab, method, opener }: (typeof HISTORIES)[number]) {
    const held = await renderOn(tab, method);
    await press(opener);
    await press('Roll back to version 1');
    await press('Roll back');
    await held.sent();
    await press('Cancel');
    await settleReads();
    return held;
  }

  it.each(HISTORIES)(
    'of $record is said in its history while that is open, until its next dialog opens',
    async (history) => {
      const { refuse } = await rollBackThenCancel(history);
      const line = lineOf(`roll back ${history.record} to version 1`);
      await refuse(refused);
      expect(screen.getAllByText(line)).toHaveLength(1);
      expect(within(screen.getByRole('dialog')).getByText(line)).toBeInTheDocument();
      await press('Roll back to version 3');
      expect(screen.queryByText(line)).toBeNull();
    },
  );

  it.each(HISTORIES)(
    'of $record is said on the page once its history is closed too',
    async (history) => {
      const { refuse } = await rollBackThenCancel(history);
      await press('Close');
      await refuse(refused);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(
        screen.getByText(lineOf(`roll back ${history.record} to version 1`)),
      ).toBeInTheDocument();
    },
  );
});

describe('SettingsPage: a refused principal created for a key', () => {
  /** Send the create of a principal from the key dialog's owner picker, then cancel it. */
  async function createThenCancel() {
    const held = await renderOn('API keys', 'createPrincipal');
    await press('Create key');
    await pick('Principal', 'Create a service principal…');
    await fillPrincipal('Relay');
    await held.sent();
    const form = screen.getByRole('form', { name: 'Create a service principal' });
    await user.click(within(form).getByRole('button', { name: 'Cancel' }));
    return held;
  }
  const line = lineOf('create principal Relay');

  it('is said under the picker while the key dialog is open, until the next create opens', async () => {
    const { refuse } = await createThenCancel();
    await refuse(refused);
    expect(screen.getAllByText(line)).toHaveLength(1);
    expect(within(screen.getByRole('dialog')).getByText(line)).toBeInTheDocument();
    await pick('Principal', 'Create a service principal…');
    expect(screen.queryByText(line)).toBeNull();
  });

  it('is said on the page once the key dialog is gone', async () => {
    const { refuse } = await createThenCancel();
    await cancelDialog(screen.getByRole('dialog'));
    await refuse(refused);
    expect(screen.getByText(line)).toBeInTheDocument();
  });
});

describe('SettingsPage: a write a form of a tab sends', () => {
  interface FormWrite {
    readonly write: string;
    readonly tab: string;
    readonly method: keyof ApiClient;
    readonly send: () => Promise<void>;
    readonly said: string;
    /** Leaving the form while its draft is unsaved asks first. */
    readonly asksFirst: boolean;
  }

  const FORMS: readonly FormWrite[] = [
    {
      write: 'route added to a scope',
      tab: 'API keys',
      method: 'addUrlToScope',
      send: async () => {
        const field = await screen.findByLabelText('Add route to admin');
        await user.type(field, '/x');
        const zone = field.closest<HTMLElement>('[data-zone]');
        if (zone === null) throw new Error('no zone holds the route field');
        await user.click(within(zone).getByRole('button', { name: 'Add route' }));
      },
      said: 'assign /x to scope admin',
      asksFirst: false,
    },
    {
      write: 'route removed from its scope',
      tab: 'API keys',
      method: 'removeUrlFromScope',
      send: () => press('Remove URL https://b.com'),
      said: 'remove https://b.com from its scope',
      asksFirst: false,
    },
    {
      write: 'settings save',
      tab: 'Settings',
      method: 'setEnvConfig',
      send: async () => {
        await user.type(await screen.findByLabelText('port'), '1');
        await press('Save');
      },
      said: 'save the settings',
      asksFirst: false,
    },
    {
      write: 'environment save',
      tab: 'Environment',
      method: 'setEnvConfig',
      send: async () => {
        await user.type(await screen.findByLabelText('Value of variable PLAIN'), 'x');
        await press('Save');
      },
      said: 'save the environment',
      asksFirst: true,
    },
    {
      write: 'grants save',
      tab: 'Roles',
      method: 'updateRole',
      send: async () => {
        await user.click(await screen.findByRole('option', { name: /^viewer/ }));
        const group = await screen.findByRole('group', { name: 'tools' });
        await user.click(within(group).getByRole('radio', { name: 'read' }));
        await press('Save grants');
      },
      said: 'save the grants of role viewer',
      asksFirst: false,
    },
  ];

  it.each(FORMS)(
    'says a refused $write on the page once a tab switch took its form away',
    async ({ tab, method, send, said, asksFirst }) => {
      const { refuse, sent } = await renderOn(tab, method);
      await send();
      await sent();
      await openTab('Profiles');
      if (asksFirst) await press('Discard changes');
      await screen.findByRole('button', { name: 'New profile' });

      await refuse(refused);
      expect(screen.getByText(lineOf(said))).toBeInTheDocument();
    },
  );

  it.each(FORMS)(
    'leaves a refused $write in its form while that is shown',
    async ({ tab, method, send, said }) => {
      const { refuse, sent } = await renderOn(tab, method);
      await send();
      await sent();

      await refuse(refused);
      expect(screen.getByText(REFUSAL)).toBeInTheDocument();
      expect(screen.queryByText(lineOf(said))).toBeNull();
    },
  );

  it("says a refused scope delete on the page after a tab switch, ended by the mapper's next write", async () => {
    const { refuse, sent } = await renderOn('API keys', 'removeScope');
    await press('Delete scope admin');
    await press('Delete scope');
    await sent();
    await cancelDialog(screen.getByRole('dialog'));
    await openTab('Profiles');
    await screen.findByRole('button', { name: 'New profile' });

    await refuse(refused);
    expect(screen.getByText(lineOf('delete scope admin'))).toBeInTheDocument();
    await openTab('API keys');
    await press('Remove URL https://b.com');
    expect(screen.queryByText(lineOf('delete scope admin'))).toBeNull();
  });
});

describe('SettingsPage: the completion a landed principal act owes', () => {
  const OWED = 'the principal was disabled; its enforcement was not refreshed';

  async function act(item: string, confirm: string): Promise<void> {
    await press('Actions for Robot');
    await user.click(await screen.findByRole('menuitem', { name: item }));
    await press(confirm);
  }

  it('stays through a tab switch and a later act that owes nothing, until dismissed', async () => {
    const updatePrincipal = vi
      .fn()
      .mockRejectedValueOnce(completionOwed(OWED))
      .mockResolvedValue(ROBOT);
    renderWithProviders(<SettingsPage search={{}} />, {
      client: pageClient({ updatePrincipal }),
      projection: fullProjection(),
    });
    await openTab('Service principals');
    await act('Disable', 'Disable');
    expect(await screen.findByText(OWED)).toBeInTheDocument();

    await openTab('Profiles');
    await screen.findByRole('button', { name: 'New profile' });
    expect(screen.getByText(OWED)).toBeInTheDocument();

    await openTab('Service principals');
    await act('Disable', 'Disable');
    await waitFor(() => {
      expect(updatePrincipal).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await settleReads();
    expect(screen.getByText(OWED)).toBeInTheDocument();
    await press('Dismiss');
    expect(screen.queryByText(OWED)).toBeNull();
  });

  it('of a create closes its dialog and is said once the listing is read again', async () => {
    const again = heldWrite();
    const listPrincipals = vi
      .fn()
      .mockResolvedValueOnce([ROBOT])
      .mockImplementation(() => again.write());
    renderWithProviders(<SettingsPage search={{}} />, {
      client: pageClient({
        listPrincipals,
        createPrincipal: vi.fn().mockRejectedValue(completionOwed(OWED)),
      }),
      projection: fullProjection(),
    });
    await openTab('Service principals');
    await press('Create a service principal');
    await fillPrincipal('Bot');
    await waitFor(() => {
      expect(listPrincipals).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(OWED)).toBeNull();

    await again.land([ROBOT]);
    expect(screen.getByText(OWED)).toBeInTheDocument();
  });

  /** The key dialog with its inline create sent and not answered. */
  async function createOwner() {
    const create = heldWrite();
    const listPrincipals = vi.fn().mockResolvedValue([ROBOT]);
    renderWithProviders(<SettingsPage search={{}} />, {
      client: pageClient({ listPrincipals, createPrincipal: create.write }),
      projection: fullProjection(),
    });
    await openTab('API keys');
    await press('Create key');
    await pick('Principal', 'Create a service principal…');
    await fillPrincipal('Bot');
    await waitFor(() => {
      expect(create.write).toHaveBeenCalledTimes(1);
    });
    return { create, listPrincipals };
  }

  it("of the key dialog's own create closes the form and is said there, the new owner in the list", async () => {
    const { create, listPrincipals } = await createOwner();
    listPrincipals.mockResolvedValue([ROBOT, { ...ROBOT, user_id: 'p-bot', display_name: 'Bot' }]);
    await create.refuse(completionOwed(OWED));

    const dialog = screen.getByRole('dialog', { name: 'Create API key' });
    expect(await within(dialog).findByText(OWED)).toBeInTheDocument();
    expect(within(dialog).queryByRole('form', { name: 'Create a service principal' })).toBeNull();
    expect(screen.getAllByText(OWED)).toHaveLength(1);
    await pick('Principal', 'Bot');
    expect(within(dialog).getByRole('combobox', { name: 'Principal' })).toHaveTextContent('Bot');
  });

  it("of the key dialog's own create is said on the page once that dialog is gone", async () => {
    const { create } = await createOwner();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await create.refuse(completionOwed(OWED));
    expect(await screen.findByText(OWED)).toBeInTheDocument();
  });
});
