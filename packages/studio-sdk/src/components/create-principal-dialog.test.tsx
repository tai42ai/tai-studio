import type { ApiClient, Principal } from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CreatePrincipalDialog } from './create-principal-dialog';
import type { RolesRead } from './principal-action-menu';
import { stubQuery } from './test-picker-reads';
import { completionOwed, renderAsAdmin, UNLANDED } from './test-principal-harness';

/** A rejection the API client would throw for `status`. */
function refusal(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

const CREATED: Principal = {
  user_id: 'p-new',
  display_name: 'Ada',
  kind: 'human',
  created_at: '2026-07-11T00:00:00Z',
  created_by: 'p-admin',
  disabled: false,
};

const ROLES: RolesRead = stubQuery({ data: [{ name: 'editor' }] });

function renderDialog(client: Partial<ApiClient>, roles: RolesRead = ROLES) {
  const onCreated = vi.fn();
  const onClose = vi.fn();
  const onFailed = vi.fn();
  const onOwed = vi.fn();
  renderAsAdmin(
    <CreatePrincipalDialog
      title="Add a person"
      description="A line under the title."
      kind="human"
      roles={roles}
      onCreated={onCreated}
      onFailed={onFailed}
      onOwed={onOwed}
      onClose={onClose}
    />,
    client,
  );
  return { onCreated, onClose, onFailed, onOwed };
}

async function fill(dialog: HTMLElement, name: string, userId = ''): Promise<void> {
  const user = userEvent.setup();
  await user.type(within(dialog).getByRole('textbox', { name: 'Display name' }), name);
  await user.click(within(dialog).getByRole('combobox', { name: 'Role' }));
  await user.click(screen.getByRole('option', { name: 'editor' }));
  if (userId !== '') {
    await user.type(within(dialog).getByRole('textbox', { name: 'Principal user ID' }), userId);
  }
  await user.click(within(dialog).getByRole('button', { name: 'Create principal' }));
}

describe('CreatePrincipalDialog', () => {
  it('creates a principal of the kind its opener fixes and hands it back', async () => {
    const createPrincipal = vi.fn().mockResolvedValue(CREATED);
    const { onCreated } = renderDialog({ createPrincipal });
    const dialog = screen.getByRole('dialog', { name: 'Add a person' });
    expect(dialog).toHaveAccessibleDescription('A line under the title.');
    await fill(dialog, 'Ada', 'p-new');
    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledWith(CREATED);
    });
    expect(createPrincipal).toHaveBeenCalledWith({
      kind: 'human',
      display_name: 'Ada',
      role: 'editor',
      user_id: 'p-new',
    });
  });

  it.each([
    ['an id that is taken', "principal already exists: 'p-new'", 409],
    [
      "the deployment's own id",
      "principal id 'deployment' is the deployment's own; choose another id",
      409,
    ],
    ['a reserved id', "principal id 'system:x' is reserved for the platform; choose another", 409],
    ['an unknown role', "unknown role: 'editor'", 400],
  ])(
    "shows the server's reason for refusing %s, and tells its host the same words",
    async (_what, reason, status) => {
      const { onFailed } = renderDialog({
        createPrincipal: vi.fn().mockRejectedValue(refusal(reason, status)),
      });
      await fill(screen.getByRole('dialog', { name: 'Add a person' }), 'Ada', 'p-new');
      expect(await screen.findByText(reason)).toBeInTheDocument();
      expect(onFailed.mock.calls).toEqual([
        [{ error: reason, scope: 'create principal', about: 'create principal Ada' }],
      ]);
    },
  );

  it("hands back the server's text of a create that landed and did not finish, as no refusal", async () => {
    const text = 'principal p-new was created; its enforcement is not yet refreshed';
    const { onCreated, onFailed, onOwed } = renderDialog({
      createPrincipal: vi.fn().mockRejectedValue(completionOwed(text)),
    });
    await fill(screen.getByRole('dialog', { name: 'Add a person' }), 'Ada');
    await waitFor(() => {
      expect(onOwed.mock.calls).toEqual([[text]]);
    });
    expect(onFailed).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.queryByText(text)).toBeNull();
  });

  it.each(UNLANDED)('reads a create answered by %s as a refusal', async (_what, answer) => {
    const { onFailed, onOwed } = renderDialog({
      createPrincipal: vi.fn().mockRejectedValue(answer),
    });
    await fill(screen.getByRole('dialog', { name: 'Add a person' }), 'Ada');
    expect(await screen.findByText(answer.message)).toBeInTheDocument();
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onOwed).not.toHaveBeenCalled();
  });

  it('asks for a display name before writing', async () => {
    const createPrincipal = vi.fn();
    renderDialog({ createPrincipal });
    await userEvent.setup().click(
      within(screen.getByRole('dialog', { name: 'Add a person' })).getByRole('button', {
        name: 'Create principal',
      }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('A display name is required.');
    expect(createPrincipal).not.toHaveBeenCalled();
  });

  it("shows the roles listing's failure with Retry", async () => {
    const roles = stubQuery<RolesRead['data']>({ isError: true, error: new Error('roles down') });
    renderDialog({}, roles);
    expect(screen.getByText('roles down')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(roles.refetch).toHaveBeenCalledTimes(1);
  });

  it('closes on Cancel', async () => {
    const { onClose } = renderDialog({});
    await userEvent.setup().click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });
});
