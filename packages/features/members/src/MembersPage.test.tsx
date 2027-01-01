import { type ApiClient, ApiError } from '@tai42/api-client';
import {
  cancelDialog,
  completionOwed,
  heldWrite,
  refusalReaders,
  settleReads,
} from '@tai42/test-support';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MembersPage } from './MembersPage';
import { wrapper } from './test-utils';

function renderPage(client: ApiClient): ReturnType<typeof render> {
  return render(<MembersPage search={{}} />, { wrapper: wrapper(client) });
}

/** A stub client exposing only what the page consumes: the two reads and the invoke. */
function stubClient(overrides: Partial<ApiClient>): ApiClient {
  return {
    ...refusalReaders,
    listMembers: vi.fn().mockResolvedValue({ members: [], invites: [] }),
    listMemberActions: vi.fn().mockResolvedValue({ actions: [] }),
    invokeMemberAction: vi.fn().mockResolvedValue({ result: {} }),
    getPrincipalEnd: vi.fn().mockResolvedValue({ owns: [], used_by_others: [] }),
    ...overrides,
  } as unknown as ApiClient;
}

const member = {
  id: 'm-1',
  email: 'alice@example.com',
  role: 'editor',
  created_at: '2026-07-11T00:00:00Z',
  principals: [{ user_id: 'p-1', display_name: 'Name p-1', disabled: false, role: 'editor' }],
  disabled: false,
  handle: 'handle-m-1',
  provider_name: 'Alpha',
  action_keys: [] as string[],
};

const invite = {
  id: 'i-1',
  email: 'bob@example.com',
  role: 'viewer',
  created_at: '2026-07-12T00:00:00Z',
  expires_at: '2026-07-19T00:00:00Z',
  handle: 'handle-i-1',
  provider_name: 'Alpha',
  action_keys: [] as string[],
};

const emptySchema = { type: 'object', properties: {} };

describe('MembersPage listing', () => {
  it('renders people and invitation rows from the aggregated directory', async () => {
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({
        members: [
          member,
          {
            ...member,
            id: 'm-2',
            email: 'carol@example.com',
            role: 'admin',
            disabled: true,
            principals: [
              { user_id: 'p-2', display_name: 'Name p-2', disabled: true, role: 'admin' },
            ],
            handle: 'handle-m-2',
          },
        ],
        invites: [invite],
      }),
    });
    renderPage(client);

    const peopleTable = await screen.findByTestId('members-table');
    const peopleRows = within(peopleTable).getAllByTestId('member-row');
    expect(peopleRows).toHaveLength(2);
    expect(within(peopleTable).getByText('alice@example.com')).toBeInTheDocument();
    expect(within(peopleTable).getByText('carol@example.com')).toBeInTheDocument();
    // Role names render as badges; status reflects the joined `disabled` (alice active,
    // carol — every principal disabled — off).
    expect(within(peopleTable).getByText('editor')).toBeInTheDocument();
    expect(within(peopleTable).getByText('admin')).toBeInTheDocument();
    expect(within(peopleTable).getByText('Active')).toBeInTheDocument();
    expect(within(peopleTable).getByText('Disabled')).toBeInTheDocument();
    // Each row is named by its email for assistive tech (a row-header cell), in order.
    const rowHeaders = within(peopleTable).getAllByRole('rowheader');
    expect(rowHeaders.map((cell) => cell.textContent)).toEqual([
      'alice@example.com',
      'carol@example.com',
    ]);

    const invitesTable = screen.getByTestId('invites-table');
    const inviteRows = within(invitesTable).getAllByTestId('invite-row');
    expect(inviteRows).toHaveLength(1);
    expect(within(invitesTable).getByText('bob@example.com')).toBeInTheDocument();
    expect(within(invitesTable).getByText('viewer')).toBeInTheDocument();
  });

  it("shows each row's own provider name in the Source column", async () => {
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({
        members: [
          member,
          {
            ...member,
            id: 'm-2',
            email: 'carol@example.com',
            handle: 'handle-m-2',
            provider_name: 'Beta',
          },
        ],
        invites: [
          invite,
          {
            ...invite,
            id: 'i-2',
            email: 'dave@example.com',
            handle: 'handle-i-2',
            provider_name: 'Beta',
          },
        ],
      }),
    });
    renderPage(client);

    const providerCells = (table: HTMLElement): (string | null)[] => {
      const headers = within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent);
      const column = headers.indexOf('Source');
      expect(column).toBe(1);
      return within(table)
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.children[column]?.textContent ?? null);
    };
    expect(providerCells(await screen.findByTestId('members-table'))).toEqual(['Alpha', 'Beta']);
    expect(providerCells(screen.getByTestId('invites-table'))).toEqual(['Alpha', 'Beta']);
  });

  it('renders a null role as the neutral "No role" badge with its explanation', async () => {
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({
        members: [
          {
            ...member,
            role: null,
            principals: [{ user_id: 'p-1', display_name: 'Name p-1', disabled: false, role: null }],
          },
        ],
        invites: [{ ...invite, role: null }],
      }),
    });
    renderPage(client);

    const peopleTable = await screen.findByTestId('members-table');
    const memberBadge = within(peopleTable).getByTestId('no-role-badge');
    expect(memberBadge).toHaveTextContent('No role');
    expect(within(memberBadge).getByText('No role')).toHaveAttribute('data-variant', 'neutral');
    const invitesTable = screen.getByTestId('invites-table');
    expect(within(invitesTable).getByTestId('no-role-badge')).toHaveTextContent('No role');

    // Keyboard reachable: focusing the badge opens its explanation.
    memberBadge.focus();
    const note = await screen.findByRole('tooltip');
    expect(note).toHaveTextContent('Access was set directly, not from a role.');
  });

  it('renders logins holding different roles as a "Mixed roles" warning with each login\'s role', async () => {
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({
        members: [
          {
            ...member,
            role: null,
            principals: [
              { user_id: 'login-a', display_name: 'Name login-a', disabled: false, role: 'viewer' },
              { user_id: 'login-b', display_name: 'Name login-b', disabled: false, role: 'admin' },
              { user_id: 'login-c', display_name: 'Name login-c', disabled: false, role: null },
            ],
          },
        ],
        invites: [],
      }),
    });
    renderPage(client);

    const peopleTable = await screen.findByTestId('members-table');
    const badge = within(peopleTable).getByTestId('mixed-roles-badge');
    expect(badge).toHaveTextContent('Mixed roles');
    expect(within(badge).getByText('Mixed roles')).toHaveAttribute('data-variant', 'warning');
    expect(within(peopleTable).queryByTestId('no-role-badge')).not.toBeInTheDocument();

    // Keyboard reachable: focusing the badge lists every login's role and the repair.
    badge.focus();
    const note = await screen.findByRole('tooltip');
    expect(note).toHaveTextContent('login-a — viewer');
    expect(note).toHaveTextContent('login-b — admin');
    expect(note).toHaveTextContent('login-c — No role');
    expect(note).toHaveTextContent('Give every login of this person the same role.');
  });

  it('renders the one role every login holds as the neutral role badge', async () => {
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({
        members: [
          {
            ...member,
            role: 'editor',
            principals: [
              { user_id: 'p-1', display_name: 'Name p-1', disabled: false, role: 'editor' },
              { user_id: 'p-1b', display_name: 'Name p-1b', disabled: false, role: 'editor' },
            ],
          },
        ],
        invites: [],
      }),
    });
    renderPage(client);

    const peopleTable = await screen.findByTestId('members-table');
    expect(within(peopleTable).getByText('editor')).toHaveAttribute('data-variant', 'neutral');
    expect(within(peopleTable).queryByTestId('mixed-roles-badge')).not.toBeInTheDocument();
  });

  it('reads active with a partially-disabled badge when only some principals are off', async () => {
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({
        members: [
          {
            ...member,
            principals: [
              { user_id: 'p-1', display_name: 'Name p-1', disabled: false, role: 'editor' },
              { user_id: 'p-1b', display_name: 'Name p-1b', disabled: true, role: 'editor' },
            ],
            disabled: false,
          },
        ],
        invites: [],
      }),
    });
    renderPage(client);

    const peopleTable = await screen.findByTestId('members-table');
    expect(within(peopleTable).getByText('Active')).toBeInTheDocument();
    expect(within(peopleTable).getByText('Partially disabled')).toBeInTheDocument();
  });

  it('lists a member with no principal as one who cannot sign in, with its actions but no Team things…', async () => {
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({
        members: [
          { ...member, role: null, principals: [], disabled: true, action_keys: ['remove-key'] },
        ],
        invites: [],
      }),
      listMemberActions: vi.fn().mockResolvedValue({
        actions: [
          {
            key: 'remove-key',
            label: 'Remove user',
            provider_name: 'Alpha',
            scope: 'member_row',
            destructive: true,
            ends_account: null,
            input_schema: emptySchema,
            result_schema: emptySchema,
          },
        ],
      }),
    });
    renderPage(client);

    const row = await screen.findByTestId('member-row');
    expect(within(row).getByText('Cannot sign in')).toHaveAttribute('data-variant', 'warning');
    expect(within(row).getByRole('cell', { name: '—' })).toBeInTheDocument();
    expect(within(row).queryByText('Disabled')).not.toBeInTheDocument();
    expect(within(row).queryByText('No role')).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Remove user' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Limits…' })).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Team things…' })).not.toBeInTheDocument();
  });

  it('shows a whole-page empty state when there are no members and no invites', async () => {
    const client = stubClient({});
    renderPage(client);

    expect(await screen.findByText('No people yet')).toBeInTheDocument();
    expect(
      screen.getByText(
        "People — an accounts provider's members and the persons added by hand — and outstanding invitations appear here.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('members-table')).toBeNull();
    expect(screen.queryByTestId('invites-table')).toBeNull();
  });

  it('shows the people empty state while still listing pending invitations', async () => {
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({ members: [], invites: [invite] }),
    });
    renderPage(client);

    expect(await screen.findByText('No person has been added yet.')).toBeInTheDocument();
    expect(screen.getByTestId('invites-table')).toBeInTheDocument();
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();
  });

  it('shows the invitations empty state while still listing people', async () => {
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({ members: [member], invites: [] }),
    });
    renderPage(client);

    expect(await screen.findByText('No pending invitations')).toBeInTheDocument();
    expect(screen.getByTestId('members-table')).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
  });

  it('shows a loading skeleton before the reads resolve', () => {
    const client = stubClient({
      listMembers: vi.fn().mockReturnValue(new Promise(() => undefined)),
    });
    const { container } = renderPage(client);

    expect(container.querySelector('.tai-skeleton')).not.toBeNull();
    expect(screen.queryByTestId('members-table')).toBeNull();
  });

  it('renders a loud, retryable error when the directory read fails', async () => {
    const listMembers = vi
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ members: [member], invites: [] });
    const client = stubClient({ listMembers: listMembers as ApiClient['listMembers'] });
    renderPage(client);

    expect(await screen.findByText('boom')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByTestId('members-table')).toBeInTheDocument();
    });
    expect(listMembers).toHaveBeenCalledTimes(2);
  });

  it('renders a loud error when the action catalog read fails', async () => {
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({ members: [member], invites: [] }),
      listMemberActions: vi.fn().mockRejectedValue(new Error('catalog down')),
    });
    renderPage(client);

    expect(await screen.findByText('catalog down')).toBeInTheDocument();
    expect(screen.queryByTestId('members-table')).toBeNull();
  });

  it('renders an unparseable timestamp verbatim rather than swallowing it', async () => {
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({
        members: [{ ...member, created_at: 'not-a-date' }],
        invites: [],
      }),
    });
    renderPage(client);

    expect(await screen.findByText('not-a-date')).toBeInTheDocument();
  });
});

describe('MembersPage actions', () => {
  it('invokes a page-scoped action and shows its one-time result', async () => {
    const invokeMemberAction = vi
      .fn()
      .mockResolvedValue({ result: { link: 'https://host/invite#t=abc' } });
    const client = stubClient({
      listMemberActions: vi.fn().mockResolvedValue({
        actions: [
          {
            key: 'act-invite',
            label: 'Invite a person',
            provider_name: 'Alpha',
            scope: 'page',
            destructive: false,
            ends_account: null,
            input_schema: emptySchema,
            result_schema: {
              type: 'object',
              properties: { link: { type: 'string', title: 'Link' } },
            },
          },
        ],
      }),
      invokeMemberAction,
    });
    renderPage(client);

    await userEvent.click(await screen.findByRole('button', { name: 'Invite a person Alpha' }));
    // No input declared → a run prompt, then the invoke.
    expect(await screen.findByText('Run this action now?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Invite a person' }));

    await waitFor(() => {
      expect(invokeMemberAction).toHaveBeenCalledWith({
        action_key: 'act-invite',
        target_handle: null,
        input: {},
      });
    });
    // The one-time link renders through a CopyField (shown once).
    expect(await screen.findByTestId('member-action-result-link')).toBeInTheDocument();
    expect(screen.getByText('https://host/invite#t=abc')).toBeInTheDocument();
  });

  it("tells same-labelled page actions apart by their providers' declared names", async () => {
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({ members: [member], invites: [] }),
      listMemberActions: vi.fn().mockResolvedValue({
        actions: [
          {
            key: 'act-alpha-invite',
            label: 'Invite',
            provider_name: 'Alpha',
            scope: 'page',
            destructive: false,
            ends_account: null,
            input_schema: emptySchema,
            result_schema: emptySchema,
          },
          {
            key: 'act-beta-invite',
            label: 'Invite',
            provider_name: 'Beta',
            scope: 'page',
            destructive: false,
            ends_account: null,
            input_schema: emptySchema,
            result_schema: emptySchema,
          },
        ],
      }),
      invokeMemberAction,
    });
    renderPage(client);

    const pageGroup = await screen.findByRole('group', { name: 'Member actions' });
    expect(
      within(pageGroup)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Add a person', 'Invite Alpha', 'Invite Beta']);

    await userEvent.click(within(pageGroup).getByRole('button', { name: 'Invite Alpha' }));
    expect(await screen.findByRole('dialog', { name: 'Invite' })).toHaveAccessibleDescription(
      'Alpha',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Invite' }));
    await waitFor(() => {
      expect(invokeMemberAction).toHaveBeenCalledWith({
        action_key: 'act-alpha-invite',
        target_handle: null,
        input: {},
      });
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Done' }));

    await userEvent.click(await screen.findByRole('button', { name: 'Invite Beta' }));
    expect(await screen.findByRole('dialog', { name: 'Invite' })).toHaveAccessibleDescription(
      'Beta',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Invite' }));
    await waitFor(() => {
      expect(invokeMemberAction).toHaveBeenLastCalledWith({
        action_key: 'act-beta-invite',
        target_handle: null,
        input: {},
      });
    });
    expect(invokeMemberAction).toHaveBeenCalledTimes(2);
  });

  it('renders a member-row action joined by key and invokes it with the row handle', async () => {
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    const client = stubClient({
      listMembers: vi
        .fn()
        .mockResolvedValue({ members: [{ ...member, action_keys: ['act-remove'] }], invites: [] }),
      listMemberActions: vi.fn().mockResolvedValue({
        actions: [
          {
            key: 'act-remove',
            label: 'Remove person',
            provider_name: 'Alpha',
            scope: 'member_row',
            destructive: true,
            ends_account: null,
            input_schema: emptySchema,
            result_schema: emptySchema,
          },
          {
            // A page action should NOT appear in the row's menu.
            key: 'act-invite',
            label: 'Invite a person',
            provider_name: 'Alpha',
            scope: 'page',
            destructive: false,
            ends_account: null,
            input_schema: emptySchema,
            result_schema: emptySchema,
          },
        ],
      }),
      invokeMemberAction,
    });
    renderPage(client);

    const peopleTable = await screen.findByTestId('members-table');
    const rowGroup = within(peopleTable).getByRole('group', {
      name: 'Actions for alice@example.com',
    });
    expect(within(rowGroup).getByRole('button', { name: 'Remove person' })).toBeInTheDocument();
    expect(within(rowGroup).queryByRole('button', { name: 'Invite a person' })).toBeNull();

    await userEvent.click(within(rowGroup).getByRole('button', { name: 'Remove person' }));
    // The dialog opens; the row button behind the modal is inert, so the only
    // reachable "Remove person" is the dialog's submit. Destructive → submitting it
    // reveals a confirm step that gates the invoke.
    await userEvent.click(await screen.findByRole('button', { name: 'Remove person' }));
    expect(await screen.findByTestId('member-action-confirm')).toBeInTheDocument();
    expect(invokeMemberAction).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(invokeMemberAction).toHaveBeenCalledWith({
        action_key: 'act-remove',
        target_handle: 'handle-m-1',
        input: {},
      });
    });
  });

  it("asks what becomes of the row's person's things for an action that ends the account", async () => {
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    const getPrincipalEnd = vi.fn().mockResolvedValue({
      owns: [{ kind: 'presets', noun: 'presets', names: ['digest'] }],
      used_by_others: [],
    });
    renderPage(
      stubClient({
        listMembers: vi
          .fn()
          .mockResolvedValue({ members: [{ ...member, action_keys: ['act-end'] }], invites: [] }),
        listMemberActions: vi.fn().mockResolvedValue({
          actions: [
            {
              key: 'act-end',
              label: 'Remove user',
              provider_name: 'Alpha',
              scope: 'member_row',
              destructive: true,
              ends_account: 'member',
              input_schema: { type: 'object', properties: { owned: { type: 'string' } } },
              result_schema: emptySchema,
            },
          ],
        }),
        invokeMemberAction,
        getPrincipalEnd,
      }),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Remove user' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Remove alice@example.com?' }));
    await user.click(await dialog.findByRole('radio', { name: 'Keep them as mine' }));
    await user.click(dialog.getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(invokeMemberAction).toHaveBeenCalledWith({
        action_key: 'act-end',
        target_handle: 'handle-m-1',
        input: { owned: 'keep' },
      });
    });
    expect(getPrincipalEnd).toHaveBeenCalledWith('p-1', expect.any(AbortSignal));
  });

  it('renders a destructive page action as a danger button and confirms before invoking', async () => {
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({ members: [member], invites: [] }),
      listMemberActions: vi.fn().mockResolvedValue({
        actions: [
          {
            key: 'act-purge',
            label: 'Purge directory',
            provider_name: 'Alpha',
            scope: 'page',
            destructive: true,
            ends_account: null,
            input_schema: emptySchema,
            result_schema: emptySchema,
          },
        ],
      }),
      invokeMemberAction,
    });
    renderPage(client);

    await userEvent.click(await screen.findByRole('button', { name: 'Purge directory Alpha' }));
    // Destructive → the first submit reveals the confirm step, no invoke yet.
    await userEvent.click(await screen.findByRole('button', { name: 'Purge directory' }));
    expect(await screen.findByTestId('member-action-confirm')).toBeInTheDocument();
    expect(invokeMemberAction).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => {
      expect(invokeMemberAction).toHaveBeenCalledTimes(1);
    });
  });

  it('renders a non-destructive member-row action and invokes it with the row handle', async () => {
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    const client = stubClient({
      listMembers: vi
        .fn()
        .mockResolvedValue({ members: [{ ...member, action_keys: ['act-resend'] }], invites: [] }),
      listMemberActions: vi.fn().mockResolvedValue({
        actions: [
          {
            key: 'act-resend',
            label: 'Resend link',
            provider_name: 'Alpha',
            scope: 'member_row',
            destructive: false,
            ends_account: null,
            input_schema: emptySchema,
            result_schema: emptySchema,
          },
        ],
      }),
      invokeMemberAction,
    });
    renderPage(client);

    const peopleTable = await screen.findByTestId('members-table');
    const rowGroup = within(peopleTable).getByRole('group', {
      name: 'Actions for alice@example.com',
    });
    await userEvent.click(within(rowGroup).getByRole('button', { name: 'Resend link' }));
    // Non-destructive → the dialog runs the invoke directly on submit, no confirm step.
    await userEvent.click(await screen.findByRole('button', { name: 'Resend link' }));
    await waitFor(() => {
      expect(invokeMemberAction).toHaveBeenCalledWith({
        action_key: 'act-resend',
        target_handle: 'handle-m-1',
        input: {},
      });
    });
  });

  it('renders an invite-row action joined to the invitation and invokes it with the invite handle', async () => {
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    const client = stubClient({
      listMembers: vi
        .fn()
        .mockResolvedValue({ members: [], invites: [{ ...invite, action_keys: ['act-revoke'] }] }),
      listMemberActions: vi.fn().mockResolvedValue({
        actions: [
          {
            key: 'act-revoke',
            label: 'Revoke invitation',
            provider_name: 'Alpha',
            scope: 'invite_row',
            destructive: false,
            ends_account: null,
            input_schema: emptySchema,
            result_schema: emptySchema,
          },
        ],
      }),
      invokeMemberAction,
    });
    renderPage(client);

    const invitesTable = await screen.findByTestId('invites-table');
    const rowGroup = within(invitesTable).getByRole('group', {
      name: 'Actions for bob@example.com',
    });
    await userEvent.click(within(rowGroup).getByRole('button', { name: 'Revoke invitation' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Revoke invitation' }));
    await waitFor(() => {
      expect(invokeMemberAction).toHaveBeenCalledWith({
        action_key: 'act-revoke',
        target_handle: 'handle-i-1',
        input: {},
      });
    });
  });

  it('renders the input form for an action that declares input', async () => {
    const client = stubClient({
      listMemberActions: vi.fn().mockResolvedValue({
        actions: [
          {
            key: 'act-role',
            label: 'Change role',
            provider_name: 'Alpha',
            scope: 'page',
            destructive: false,
            ends_account: null,
            input_schema: {
              type: 'object',
              properties: { note: { type: 'string', title: 'Note' } },
              required: ['note'],
            },
            result_schema: emptySchema,
          },
        ],
      }),
    });
    renderPage(client);

    await userEvent.click(await screen.findByRole('button', { name: 'Change role Alpha' }));
    // The action's declared input renders through the platform SchemaForm (its root
    // carries the idPrefix as a test id).
    expect(await screen.findByTestId('member-action-act-role')).toBeInTheDocument();
  });

  it('clears the active action so cancelling the dialog returns to the directory', async () => {
    const invokeMemberAction = vi.fn().mockResolvedValue({ result: {} });
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({ members: [member], invites: [] }),
      listMemberActions: vi.fn().mockResolvedValue({
        actions: [
          {
            key: 'act-invite',
            label: 'Invite a person',
            provider_name: 'Alpha',
            scope: 'page',
            destructive: false,
            ends_account: null,
            input_schema: emptySchema,
            result_schema: emptySchema,
          },
        ],
      }),
      invokeMemberAction,
    });
    renderPage(client);

    await userEvent.click(await screen.findByRole('button', { name: 'Invite a person Alpha' }));
    expect(await screen.findByText('Run this action now?')).toBeInTheDocument();
    // Cancelling drops the active action: the dialog unmounts and nothing is invoked.
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByText('Run this action now?')).toBeNull();
    });
    expect(invokeMemberAction).not.toHaveBeenCalled();
    expect(screen.getByTestId('members-table')).toBeInTheDocument();
  });
});

describe('MembersPage person actions', () => {
  it('leads each people row with Limits… and Team things…, and a saved limits write reads Limits saved', async () => {
    const limits = {
      person: 'm-1',
      override: {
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
      },
      defaults: {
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
      },
      effective: {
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
      },
    };
    const setLimits = vi.fn().mockResolvedValue(limits);
    const client = stubClient({
      listMembers: vi.fn().mockResolvedValue({ members: [member], invites: [] }),
      getLimits: vi.fn().mockResolvedValue(limits),
      setLimits,
    });
    renderPage(client);
    const user = userEvent.setup();
    const group = await screen.findByRole('group', { name: 'Actions for alice@example.com' });
    expect(within(group).getByRole('button', { name: 'Team things…' })).toBeInTheDocument();
    await user.click(within(group).getByRole('button', { name: 'Limits…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Limits for alice@example.com' });
    await user.type(await within(dialog).findByRole('spinbutton', { name: 'Agents' }), '25');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(group).findByRole('status')).toHaveTextContent('Limits saved');
    expect(setLimits).toHaveBeenCalledWith('m-1', { max_agents: 25 });
  });

  it('shows a person the platform holds by its display name, its id on hover, "Platform" as its source and its own acts', async () => {
    const held = {
      ...member,
      id: 'p-hand',
      email: null,
      handle: null,
      provider_name: null,
      principals: [{ user_id: 'p-hand', display_name: 'Ada', disabled: false, role: 'editor' }],
    };
    renderPage(
      stubClient({ listMembers: vi.fn().mockResolvedValue({ members: [held], invites: [] }) }),
    );
    const peopleTable = await screen.findByTestId('members-table');
    const header = within(peopleTable).getByRole('rowheader');
    expect(header).toHaveTextContent('Ada');
    expect(header).toHaveAttribute('title', 'p-hand');
    expect(within(peopleTable).getByText('Platform')).toBeInTheDocument();
    const group = screen.getByRole('group', { name: 'Actions for Ada' });
    await userEvent.setup().click(within(group).getByRole('button', { name: 'Actions for Ada' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Rename…',
      'Disable',
      'Change role…',
      'Remove…',
    ]);
  });

  it("offers a provider's member no principal menu", async () => {
    renderPage(
      stubClient({ listMembers: vi.fn().mockResolvedValue({ members: [member], invites: [] }) }),
    );
    const group = await screen.findByRole('group', { name: 'Actions for alice@example.com' });
    expect(
      within(group).queryByRole('button', { name: 'Actions for alice@example.com' }),
    ).toBeNull();
  });

  it("reads the directory again after a landed act that owes its completion, then shows the server's text until dismissed", async () => {
    const text = 'the principal was disabled; its enforcement was not refreshed';
    const held = {
      ...member,
      id: 'p-hand',
      email: null,
      handle: null,
      provider_name: null,
      principals: [{ user_id: 'p-hand', display_name: 'Ada', disabled: false, role: 'editor' }],
    };
    const listMembers = vi.fn().mockResolvedValue({ members: [held], invites: [] });
    const updatePrincipal = vi.fn().mockRejectedValue(completionOwed(text));
    renderPage(stubClient({ listMembers, updatePrincipal }));
    const user = userEvent.setup();
    const group = await screen.findByRole('group', { name: 'Actions for Ada' });
    await user.click(within(group).getByRole('button', { name: 'Actions for Ada' }));
    await user.click(screen.getByRole('menuitem', { name: 'Disable' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Disable Ada' })).getByRole('button', {
        name: 'Disable',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(updatePrincipal).toHaveBeenCalledWith('p-hand', { disabled: true });
    expect(listMembers).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(text)).toBeNull();
  });

  it('shows the stored role after a change that answered an error though it landed', async () => {
    const held = (role: string) => ({
      ...member,
      id: 'p-hand',
      email: null,
      handle: null,
      provider_name: null,
      role,
      principals: [{ user_id: 'p-hand', display_name: 'Ada', disabled: false, role }],
    });
    const listMembers = vi
      .fn()
      .mockResolvedValueOnce({ members: [held('viewer')], invites: [] })
      .mockResolvedValue({ members: [held('editor')], invites: [] });
    const updatePrincipal = vi.fn().mockRejectedValue(new ApiError('the answer was lost', 502));
    const listRoles = vi.fn().mockResolvedValue([{ name: 'editor' }, { name: 'viewer' }]);
    renderPage(stubClient({ listMembers, updatePrincipal, listRoles }));
    const user = userEvent.setup();
    const group = await screen.findByRole('group', { name: 'Actions for Ada' });
    await user.click(within(group).getByRole('button', { name: 'Actions for Ada' }));
    await user.click(screen.getByRole('menuitem', { name: 'Change role…' }));
    await user.click(await screen.findByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('the answer was lost')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    const people = within(await screen.findByTestId('members-table'));
    expect(await people.findByText('editor')).toBeInTheDocument();
    expect(people.queryByText('viewer')).toBeNull();
  });

  it("shows the server's owed-completion text over the empty state when the last person's removal answers 503", async () => {
    const text = 'the principal was removed; its enforcement was not refreshed';
    const held = {
      ...member,
      id: 'p-hand',
      email: null,
      handle: null,
      provider_name: null,
      principals: [{ user_id: 'p-hand', display_name: 'Ada', disabled: false, role: 'editor' }],
    };
    const listMembers = vi
      .fn()
      .mockResolvedValueOnce({ members: [held], invites: [] })
      .mockResolvedValue({ members: [], invites: [] });
    const deletePrincipal = vi.fn().mockRejectedValue(completionOwed(text));
    renderPage(stubClient({ listMembers, deletePrincipal }));
    const user = userEvent.setup();
    const group = await screen.findByRole('group', { name: 'Actions for Ada' });
    await user.click(within(group).getByRole('button', { name: 'Actions for Ada' }));
    await user.click(screen.getByRole('menuitem', { name: 'Remove…' }));
    await screen.findByText('Owns nothing.');
    await user.click(
      within(screen.getByRole('dialog', { name: 'Remove Ada?' })).getByRole('button', {
        name: 'Remove',
      }),
    );
    expect(await screen.findByText('No people yet')).toBeInTheDocument();
    expect(deletePrincipal).toHaveBeenCalledWith('p-hand', { owned: null });
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('places the owed-completion text under the People table, before Pending invitations, and with the empty state once the last person is gone', async () => {
    const disabledText = 'the principal was disabled; its enforcement was not refreshed';
    const removedText = 'the principal was removed; its enforcement was not refreshed';
    const held = {
      ...member,
      id: 'p-hand',
      email: null,
      handle: null,
      provider_name: null,
      principals: [{ user_id: 'p-hand', display_name: 'Ada', disabled: false, role: 'editor' }],
    };
    const listMembers = vi
      .fn()
      .mockResolvedValueOnce({ members: [held], invites: [] })
      .mockResolvedValueOnce({ members: [held], invites: [] })
      .mockResolvedValue({ members: [], invites: [] });
    const updatePrincipal = vi.fn().mockRejectedValue(completionOwed(disabledText));
    const deletePrincipal = vi.fn().mockRejectedValue(completionOwed(removedText));
    renderPage(stubClient({ listMembers, updatePrincipal, deletePrincipal }));
    const user = userEvent.setup();
    const openMenu = async (): Promise<void> => {
      const group = await screen.findByRole('group', { name: 'Actions for Ada' });
      await user.click(within(group).getByRole('button', { name: 'Actions for Ada' }));
    };

    await openMenu();
    await user.click(screen.getByRole('menuitem', { name: 'Disable' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Disable Ada' })).getByRole('button', {
        name: 'Disable',
      }),
    );
    const underTable = await screen.findByRole('alert');
    expect(underTable).toHaveTextContent(disabledText);
    const peopleSection = screen.getByRole('heading', { name: 'People' }).parentElement;
    expect(peopleSection).toContainElement(underTable);
    expect(
      screen.getByTestId('members-table').compareDocumentPosition(underTable) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      underTable.compareDocumentPosition(
        screen.getByRole('heading', { name: 'Pending invitations' }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await openMenu();
    await user.click(screen.getByRole('menuitem', { name: 'Remove…' }));
    await screen.findByText('Owns nothing.');
    await user.click(
      within(screen.getByRole('dialog', { name: 'Remove Ada?' })).getByRole('button', {
        name: 'Remove',
      }),
    );
    const empty = await screen.findByText('No people yet');
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(removedText);
    });
    const emptyCard = empty.closest('.tai-card');
    expect(emptyCard).toContainElement(screen.getByRole('alert'));
  });
});

describe('MembersPage add a person', () => {
  const created = {
    user_id: 'p-new',
    display_name: 'Ada',
    kind: 'human',
    created_at: '2026-07-11T00:00:00Z',
    created_by: 'p-admin',
    disabled: false,
  };

  it('adds a person by hand and reads the directory again', async () => {
    const createPrincipal = vi.fn().mockResolvedValue(created);
    const listMembers = vi.fn().mockResolvedValue({ members: [], invites: [] });
    renderPage(
      stubClient({
        listMembers,
        createPrincipal,
        listRoles: vi.fn().mockResolvedValue([{ name: 'editor' }]),
      }),
    );
    const user = userEvent.setup();
    await screen.findByRole('group', { name: 'Member actions' });
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a person' });
    expect(dialog).toHaveAccessibleDescription(
      "A person added here has a principal and a role before any sign-in: how they sign in is their accounts provider's; their API keys are minted on the API keys tab.",
    );
    await user.type(within(dialog).getByRole('textbox', { name: 'Display name' }), 'Ada');
    await user.click(await within(dialog).findByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(within(dialog).getByRole('button', { name: 'Create principal' }));
    await waitFor(() => {
      expect(createPrincipal).toHaveBeenCalledWith({
        kind: 'human',
        display_name: 'Ada',
        role: 'editor',
      });
    });
    await waitFor(() => {
      expect(listMembers).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('dialog', { name: 'Add a person' })).toBeNull();
  });

  it('leaves the dialog opened since, and what is typed there, where a create lands after a Cancel', async () => {
    const create = heldWrite();
    renderPage(
      stubClient({
        createPrincipal: create.write,
        listRoles: vi.fn().mockResolvedValue([{ name: 'editor' }]),
      }),
    );
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await screen.findByRole('group', { name: 'Member actions' });
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    await user.type(screen.getByRole('textbox', { name: 'Display name' }), 'Ada');
    await user.click(await screen.findByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(screen.getByRole('button', { name: 'Create principal' }));
    await cancelDialog(screen.getByRole('dialog'));
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    await user.type(screen.getByRole('textbox', { name: 'Display name' }), 'Typed');

    await create.land(created);
    expect(screen.getByRole('textbox', { name: 'Display name' })).toHaveValue('Typed');
  });

  it('drops the Add a person dialog on Cancel, creating nothing', async () => {
    const createPrincipal = vi.fn();
    renderPage(
      stubClient({ createPrincipal, listRoles: vi.fn().mockResolvedValue([{ name: 'editor' }]) }),
    );
    const user = userEvent.setup();
    await screen.findByRole('group', { name: 'Member actions' });
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a person' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add a person' })).toBeNull();
    });
    expect(createPrincipal).not.toHaveBeenCalled();
  });

  it('keeps the rows shown under the refresh notice when a re-read fails', async () => {
    const listMembers = vi
      .fn()
      .mockResolvedValueOnce({ members: [member], invites: [] })
      .mockRejectedValueOnce(new Error('directory down'));
    renderPage(
      stubClient({
        listMembers: listMembers as ApiClient['listMembers'],
        createPrincipal: vi.fn().mockResolvedValue(created),
        listRoles: vi.fn().mockResolvedValue([{ name: 'editor' }]),
      }),
    );
    const user = userEvent.setup();
    await screen.findByRole('group', { name: 'Member actions' });
    await user.click(screen.getByRole('button', { name: 'Add a person' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a person' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Display name' }), 'Ada');
    await user.click(await within(dialog).findByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(within(dialog).getByRole('button', { name: 'Create principal' }));
    expect(await screen.findByText(/directory down/)).toBeInTheDocument();
    expect(screen.getByTestId('members-table')).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
  });
});

describe('MembersPage: a write refused after its dialog was cancelled', () => {
  const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
  const REFUSAL = 'the directory is read-only';
  const NO_LIMITS = {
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
  };
  const held = {
    ...member,
    id: 'p-hand',
    email: null,
    handle: null,
    provider_name: null,
    principals: [{ user_id: 'p-hand', display_name: 'Ada', disabled: false, role: 'editor' }],
  };
  const PAGE_ACTION = {
    key: 'act-sync',
    label: 'Sync people',
    provider_name: 'Alpha',
    scope: 'page',
    destructive: false,
    ends_account: null,
    input_schema: emptySchema,
    result_schema: emptySchema,
  };

  const press = async (name: string): Promise<void> => {
    const button = await screen.findByRole('button', { name });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
  };

  interface Door {
    readonly door: string;
    readonly method: string;
    readonly open: () => Promise<void>;
    readonly send: () => Promise<void>;
    readonly said: string;
  }

  const DOORS: readonly Door[] = [
    {
      door: 'person create',
      method: 'createPrincipal',
      open: () => press('Add a person'),
      send: async () => {
        await user.type(screen.getByRole('textbox', { name: 'Display name' }), 'Grace');
        await user.click(await screen.findByRole('combobox', { name: 'Role' }));
        await user.click(await screen.findByRole('option', { name: 'editor' }));
        await press('Create principal');
      },
      said: 'create principal Grace',
    },
    {
      door: 'limits save',
      method: 'setLimits',
      open: () => press('Limits…'),
      send: async () => {
        await user.type(await screen.findByRole('spinbutton', { name: 'Agents' }), '25');
        await press('Save');
      },
      said: 'save the limits of Ada',
    },
    {
      door: 'removal',
      method: 'deletePrincipal',
      open: async () => {
        await press('Actions for Ada');
        await user.click(screen.getByRole('menuitem', { name: 'Remove…' }));
      },
      send: () => press('Remove'),
      said: 'remove Ada',
    },
  ];

  async function renderHeld(method: string) {
    const write = heldWrite();
    const limits = { person: 'p-hand', override: NO_LIMITS, defaults: DEFAULT_LIMITS };
    renderPage(
      stubClient({
        listMembers: vi.fn().mockResolvedValue({ members: [held], invites: [] }),
        listMemberActions: vi.fn().mockResolvedValue({ actions: [PAGE_ACTION] }),
        listRoles: vi.fn().mockResolvedValue([{ name: 'editor' }]),
        getLimits: vi.fn().mockResolvedValue({ ...limits, effective: DEFAULT_LIMITS }),
        listTeamThings: vi.fn().mockResolvedValue({
          items: [{ kind: 'presets', name: 'digest', owner: 'p-hand', enabled: true }],
          next: null,
        }),
        [method]: write.write,
      }),
    );
    await screen.findByTestId('members-table');
    return {
      ...write,
      sent: () =>
        waitFor(() => {
          expect(write.write).toHaveBeenCalledOnce();
        }),
    };
  }
  const DEFAULT_LIMITS = {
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
  };

  it.each(DOORS)(
    'a $door is said under the header, until the next dialog opens',
    async ({ method, open, send, said }) => {
      const { refuse, sent } = await renderHeld(method);
      await open();
      await send();
      await sent();
      await cancelDialog(screen.getByRole('dialog'));
      await refuse(new ApiError(REFUSAL, 400));
      const line = `Could not ${said}: ${REFUSAL}`;
      expect(screen.getByText(line)).toBeInTheDocument();
      await press('Sync people Alpha');
      expect(screen.queryByText(line)).toBeNull();
    },
  );

  it.each(DOORS)(
    'a $door still open keeps its refusal in the dialog',
    async ({ method, open, send, said }) => {
      const { refuse, sent } = await renderHeld(method);
      await open();
      await send();
      await sent();
      await refuse(new ApiError(REFUSAL, 400));
      expect(within(screen.getByRole('dialog')).getByText(REFUSAL)).toBeInTheDocument();
      expect(screen.queryByText(`Could not ${said}: ${REFUSAL}`)).toBeNull();
    },
  );

  it('a team thing is said under the header once its dialogs are gone', async () => {
    const { refuse, sent } = await renderHeld('disableTeamThing');
    await press('Team things…');
    await press('Actions for digest');
    await user.click(screen.getByRole('menuitem', { name: 'Disable' }));
    await press('Disable');
    await sent();
    await press('Cancel');
    await press('Close');
    await refuse(new ApiError(REFUSAL, 409));
    expect(screen.getByText(`Could not disable digest (presets): ${REFUSAL}`)).toBeInTheDocument();
  });
});

describe('MembersPage: the completion an act owes', () => {
  const OWED = 'the change was made; its enforcement was not refreshed';
  const ada = {
    ...member,
    id: 'p-hand',
    email: null,
    handle: null,
    provider_name: null,
    principals: [{ user_id: 'p-hand', display_name: 'Ada', disabled: false, role: 'editor' }],
  };

  it('stays through a later act that owes nothing', async () => {
    const updatePrincipal = vi.fn().mockRejectedValueOnce(completionOwed(OWED));
    updatePrincipal.mockResolvedValue({});
    renderPage(
      stubClient({
        listMembers: vi.fn().mockResolvedValue({ members: [ada], invites: [] }),
        updatePrincipal,
      }),
    );
    const user = userEvent.setup();
    const disable = async (): Promise<void> => {
      await user.click(await screen.findByRole('button', { name: 'Actions for Ada' }));
      await user.click(screen.getByRole('menuitem', { name: 'Disable' }));
      await user.click(
        within(screen.getByRole('dialog', { name: 'Disable Ada' })).getByRole('button', {
          name: 'Disable',
        }),
      );
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    };
    await disable();
    expect(await screen.findByText(OWED)).toBeInTheDocument();
    await disable();
    expect(updatePrincipal).toHaveBeenCalledTimes(2);
    await settleReads();
    expect(screen.getByText(OWED)).toBeInTheDocument();
  });

  it('of a member action closes its dialog and is said on the page once the directory is read again', async () => {
    const directory = { members: [{ ...member, action_keys: ['act-end'] }], invites: [] };
    const again = heldWrite();
    const listMembers = vi
      .fn()
      .mockResolvedValueOnce(directory)
      .mockImplementation(() => again.write());
    const listMemberActions = vi.fn().mockResolvedValue({
      actions: [
        {
          key: 'act-end',
          label: 'End access',
          provider_name: 'Alpha',
          scope: 'member_row',
          destructive: false,
          ends_account: null,
          input_schema: emptySchema,
          result_schema: emptySchema,
        },
      ],
    });
    renderPage(
      stubClient({
        listMembers,
        listMemberActions,
        invokeMemberAction: vi.fn().mockRejectedValue(completionOwed(OWED)),
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'End access' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'End access' }),
    );
    await waitFor(() => {
      expect(listMembers).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    await settleReads();
    expect(listMemberActions).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(OWED)).toBeNull();

    await again.land(directory);
    expect(screen.getByText(OWED)).toBeInTheDocument();
  });

  it('of a create closes its dialog and is said on the page once the directory is read again', async () => {
    const directory = { members: [member], invites: [] };
    const again = heldWrite();
    const listMembers = vi
      .fn()
      .mockResolvedValueOnce(directory)
      .mockImplementation(() => again.write());
    renderPage(
      stubClient({
        listMembers,
        listRoles: vi.fn().mockResolvedValue([{ name: 'editor' }]),
        createPrincipal: vi.fn().mockRejectedValue(completionOwed(OWED)),
      }),
    );
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await user.click(await screen.findByRole('button', { name: 'Add a person' }));
    await user.type(screen.getByRole('textbox', { name: 'Display name' }), 'Ada');
    await user.click(screen.getByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(screen.getByRole('button', { name: 'Create principal' }));
    await waitFor(() => {
      expect(listMembers).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(OWED)).toBeNull();

    await again.land(directory);
    expect(screen.getByText(OWED)).toBeInTheDocument();
  });
});
