/**
 * The settings page's write line: a write refused after its dialog was cancelled is said under
 * the page's header, whichever tab the person moved to; a refusal its dialog is still open for
 * stays in it; the next dialog ends the line. A refusal a dialog on screen has its own line for
 * is said there, and on the page once that dialog is gone too.
 */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { cancelDialog, heldWrite, settleReads } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SettingsPage } from './SettingsPage';
import { fullProjection, renderWithProviders } from './test-utils';

const REFUSAL = 'the store is read-only';
const refused = new ApiError(REFUSAL, 409);

const ROLE = {
  name: 'viewer',
  description: '',
  scopes: [],
  condition: null,
  base_tier: 'viewer',
  allow_all: false,
  grants: {},
};

const PROFILE = { description: '', env: { PLAIN: 'hello' }, secret_keys: [] };

const ROBOT = {
  user_id: 'p-robot',
  display_name: 'Robot',
  kind: 'service',
  created_at: '2026-07-11T00:00:00Z',
  created_by: 'p-admin',
  disabled: false,
  role: 'viewer',
};

/** Versions 1 to 3 over `body`, the second current. */
const history = (body: unknown) =>
  [1, 2, 3].map((version) => ({
    version,
    body,
    tags: [],
    created_at: '2026-07-21T00:00:01Z',
    is_current: version === 2,
  }));

/** Every read the page's tabs and their dialogs make, with `over`. */
function pageClient(over: Partial<Record<keyof ApiClient, unknown>>): ApiClient {
  const read = (answer: unknown) => vi.fn(() => Promise.resolve(answer));
  return {
    getConfigMode: read({ config_mode: 'env-file', read_only: false }),
    getSettingsSchema: read({ groups: [] }),
    getEnvConfig: read({ env: {}, secret_keys: [] }),
    listSettingsProfiles: read([{ name: 'prod', description: '' }]),
    getSettingsProfile: read(PROFILE),
    diffSettingsProfile: read({
      added: [],
      removed: [],
      changed: [],
      recycle_keys: [],
      refused_keys: [],
    }),
    listSettingsProfileVersions: read(history(PROFILE)),
    getSettingsProfileVersion: vi.fn((_name: string, version: number) =>
      Promise.resolve(history(PROFILE).find((entry) => entry.version === version)),
    ),
    listTokensPayload: read([
      {
        condition: null,
        principal: null,
        orphaned: false,
        user_id: 'alice',
        description: 'Alice key',
        scopes: ['admin'],
        policy_data: {},
      },
    ]),
    listScopes: read({ 'https://a.com': 'admin' }),
    getAuthCapabilities: read({ mintable: true, providers: [] }),
    listPolicyVersions: read(history({ scopes: ['admin'] })),
    listTemplates: read([]),
    listAuthRoutes: read([]),
    listPublicRoutes: read([]),
    listSubMcp: read({}),
    listPrincipals: read([ROBOT]),
    listRoles: read([ROLE]),
    listRoleVersions: read({ versions: history(ROLE), audit: [] }),
    listTeamThings: read({
      items: [{ kind: 'presets', name: 'digest', owner: 'p-robot', enabled: true }],
      next: null,
    }),
    listMembers: read({ members: [], invites: [] }),
    ...over,
  } as unknown as ApiClient;
}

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
  /** The refusal as the dialog words it, where it rewords the server's. */
  readonly words?: string;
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
    door: 'key create',
    tab: 'API keys',
    method: 'createApiKey',
    open: () => press('Create key'),
    send: async () => {
      await user.type(screen.getByLabelText('Key user ID'), 'bob');
      await user.type(screen.getByLabelText('Description'), 'Bob key');
      await user.click(screen.getByRole('checkbox', { name: 'admin' }));
      await press('Create');
    },
    said: 'create the API key for bob',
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
    door: 'service principal create',
    tab: 'Service principals',
    method: 'createPrincipal',
    open: () => press('Create a service principal'),
    send: () => fillPrincipal('Relay'),
    said: 'create principal Relay',
    words: 'A principal with that user ID already exists.',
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

const lineOf = (said: string, words = REFUSAL): string => `Could not ${said}: ${words}`;

describe('SettingsPage write line', () => {
  it.each(DOORS)(
    'says a refused $door whose dialog was cancelled, until the next dialog opens',
    async ({ tab, method, open, send, said, words }) => {
      const { refuse, sent } = await renderOn(tab, method);
      await open();
      await send();
      await sent();
      await cancelDialog(screen.getByRole('dialog'));

      await refuse(refused);
      expect(screen.getByText(lineOf(said, words))).toBeInTheDocument();
      await open();
      expect(screen.queryByText(lineOf(said, words))).toBeNull();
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
    expect(screen.getByText(lineOf('disable presets digest'))).toBeInTheDocument();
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
  const line = 'Could not create principal Relay: A principal with that user ID already exists.';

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
