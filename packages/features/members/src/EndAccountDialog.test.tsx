import {
  type ApiClient,
  ApiError,
  type MemberActionDescriptor,
  type MemberRow,
} from '@tai42/api-client';
import { heldWrite, refusalReaders } from '@tai42/test-support';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ActionDialog } from './ActionDialog';
import { wrapper } from './test-utils';

const OWNED = {
  anyOf: [{ enum: ['keep', 'delete'], type: 'string' }, { type: 'null' }],
  default: null,
  title: 'Owned',
};

const REMOVE: MemberActionDescriptor = {
  key: 'act-end',
  label: 'Remove user',
  provider_name: 'Alpha',
  scope: 'member_row',
  destructive: true,
  ends_account: 'member',
  input_schema: { type: 'object', properties: { owned: OWNED } },
  result_schema: { type: 'object', properties: {} },
};

const REMOVE_LOGIN: MemberActionDescriptor = {
  ...REMOVE,
  label: 'Remove a login',
  ends_account: 'login',
  input_schema: {
    type: 'object',
    properties: { login: { type: 'string', title: 'Login' }, owned: OWNED },
    required: ['login'],
  },
};

const login = (id: string, name: string) => ({
  user_id: id,
  display_name: name,
  disabled: false,
  role: 'editor',
});

const MEMBER: MemberRow = {
  id: 'm-1',
  email: 'alice@example.com',
  handle: 'handle-m-1',
  provider_name: 'Alpha',
  role: 'editor',
  created_at: '2026-07-11T00:00:00Z',
  disabled: false,
  principals: [login('p-1', 'Alice'), login('p-2', 'Alice at work')],
  action_keys: ['act-end'],
};

const NAMES: Record<string, string[]> = { 'p-1': ['daily'], 'p-2': [] };

function renderEnd(descriptor: MemberActionDescriptor, overrides: Partial<ApiClient> = {}) {
  const client = {
    ...refusalReaders,
    invokeMemberAction: vi.fn().mockResolvedValue({ result: {} }),
    getPrincipalEnd: vi.fn((id: string) => {
      const names = NAMES[id] ?? [];
      return Promise.resolve({
        owns: names.length === 0 ? [] : [{ kind: 'presets', noun: 'presets', names }],
        used_by_others: [],
      });
    }),
    ...overrides,
  };
  const onClose = vi.fn();
  const onCompleted = vi.fn();
  render(
    <ActionDialog
      descriptor={descriptor}
      targetHandle={MEMBER.handle}
      member={MEMBER}
      onClose={onClose}
      onCompleted={onCompleted}
      onOwed={vi.fn()}
    />,
    { wrapper: wrapper(client as unknown as ApiClient) },
  );
  return { client, onClose, onCompleted };
}

const remove = () => screen.getByRole('button', { name: 'Remove' });

describe('EndAccountDialog', () => {
  it("reads every login's end, waits for the choice, and sends it as `owned`", async () => {
    const user = userEvent.setup();
    const { client, onCompleted } = renderEnd(REMOVE);
    expect(screen.getByRole('dialog', { name: 'Remove alice@example.com?' })).toBeInTheDocument();
    expect(screen.getByText('Reading what they own…')).toBeInTheDocument();
    expect(await screen.findByText('Owns 1 presets')).toBeInTheDocument();
    for (const id of ['p-1', 'p-2']) {
      expect(client.getPrincipalEnd).toHaveBeenCalledWith(id, expect.any(AbortSignal));
    }
    expect(screen.queryByLabelText('Owned')).toBeNull();
    expect(remove()).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: /^Delete them/ }));
    await user.click(remove());
    await waitFor(() => {
      expect(onCompleted).toHaveBeenCalledTimes(1);
    });
    expect(client.invokeMemberAction).toHaveBeenCalledExactlyOnceWith({
      action_key: 'act-end',
      target_handle: 'handle-m-1',
      input: { owned: 'delete' },
    });
  });

  it('reads and chooses for the login picked, and asks again for another', async () => {
    const user = userEvent.setup();
    const { client } = renderEnd(REMOVE_LOGIN);
    expect(screen.getByText('Pick a login to read what it owns.')).toBeInTheDocument();
    expect(client.getPrincipalEnd).not.toHaveBeenCalled();
    expect(remove()).toBeDisabled();

    const pick = async (name: string): Promise<void> => {
      await user.click(screen.getByRole('combobox', { name: 'Login' }));
      await user.click(await screen.findByRole('option', { name }));
    };
    await pick('Alice (p-1)');
    await user.click(await screen.findByRole('radio', { name: 'Keep them as mine' }));
    expect(remove()).toBeEnabled();
    await pick('Alice at work (p-2)');
    expect(await screen.findByText('Owns nothing.')).toBeInTheDocument();
    await pick('Alice (p-1)');
    expect(await screen.findByRole('radio', { name: 'Keep them as mine' })).not.toBeChecked();
    expect(remove()).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: 'Keep them as mine' }));
    await user.click(remove());
    await waitFor(() => {
      expect(client.invokeMemberAction).toHaveBeenCalledWith(
        expect.objectContaining({ input: { login: 'p-1', owned: 'keep' } }),
      );
    });
  });

  it('holds the removal on a failed read, showing its error, and Retry reads again', async () => {
    const getPrincipalEnd = vi
      .fn()
      .mockRejectedValueOnce(new Error('bad gateway'))
      .mockResolvedValue({ owns: [], used_by_others: [] });
    renderEnd(REMOVE, { getPrincipalEnd });
    expect(await screen.findByText('bad gateway')).toBeInTheDocument();
    expect(remove()).toBeDisabled();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Owns nothing.')).toBeInTheDocument();
    expect(remove()).toBeEnabled();
  });

  it('draws the other input the action declares, and sends nothing while it is not valid', async () => {
    const user = userEvent.setup();
    const { client } = renderEnd(
      {
        ...REMOVE,
        input_schema: {
          type: 'object',
          properties: { reason: { type: 'string', title: 'Reason' }, owned: OWNED },
          required: ['reason'],
        },
      },
      { getPrincipalEnd: vi.fn().mockResolvedValue({ owns: [], used_by_others: [] }) },
    );
    await screen.findByText('Owns nothing.');
    await user.click(remove());
    expect(client.invokeMemberAction).not.toHaveBeenCalled();
    await user.type(screen.getByRole('textbox', { name: /Reason/ }), 'left');
    await user.click(remove());
    await waitFor(() => {
      expect(client.invokeMemberAction).toHaveBeenCalledWith(
        expect.objectContaining({ input: { reason: 'left', owned: null } }),
      );
    });
  });

  it('cannot be left while the removal runs, and keeps its refusal in the dialog', async () => {
    const user = userEvent.setup();
    const invoke = heldWrite();
    const { onClose } = renderEnd(REMOVE, {
      invokeMemberAction: invoke.write as unknown as ApiClient['invokeMemberAction'],
    });
    await user.click(await screen.findByRole('radio', { name: 'Keep them as mine' }));
    await user.click(remove());
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
    await invoke.refuse(new ApiError('the last enabled admin cannot be removed', 409));
    expect(screen.getByText('the last enabled admin cannot be removed')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
