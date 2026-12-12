import type { ApiClient, MemberDirectory, Principal } from '@tai42/api-client';
import { FailedRefreshBoundary } from '@tai42/studio-sdk';
import { focusManager } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { personOptions, PersonPicker } from './PersonPicker';
import { adminProjection, wrapper } from './test-utils';

const principal = (
  user_id: string,
  display_name: string,
  kind: Principal['kind'] = 'human',
): Principal => ({
  user_id,
  display_name,
  kind,
  created_at: '2026-07-11T00:00:00Z',
  created_by: null,
  disabled: false,
});

const member = (id: string, email: string, ids: readonly string[]) => ({
  id,
  email,
  role: null,
  created_at: '2026-07-11T00:00:00Z',
  principals: ids.map((user_id) => ({ user_id, disabled: false, role: null })),
  disabled: false,
  handle: `h-${id}`,
  provider_name: 'Alpha',
  action_keys: [],
});

describe('personOptions', () => {
  it("lists members by email, a several-principal member per principal, then unheld humans, the caller's first and named as its own", () => {
    const directory: MemberDirectory = {
      members: [
        member('m-1', 'alice@example.com', ['p-a']),
        member('m-2', 'bob@example.com', ['p-b1', 'p-b2']),
      ],
      invites: [],
    };
    const principals = [
      principal('p-b1', 'Bob work'),
      principal('p-b2', 'Bob lab'),
      principal('p-hand', 'Hand provisioned'),
      principal('p-svc', 'Robot', 'service'),
      principal('p-dep', 'Deployment', 'deployment'),
    ];
    expect(personOptions(directory, principals, (id) => id === 'p-b2')).toEqual({
      options: [
        { value: 'p-b2', label: 'bob@example.com · Bob lab (you)' },
        { value: 'p-a', label: 'alice@example.com' },
        { value: 'p-b1', label: 'bob@example.com · Bob work' },
        { value: 'p-hand', label: 'Hand provisioned' },
      ],
      own: 'p-b2',
    });
  });
});

/** Render the picker as `p-admin` over `members` and `principals`; its `onChange` returned. */
function renderPicker(
  members: MemberDirectory['members'],
  principals: readonly Principal[],
  listMembers = vi.fn().mockResolvedValue({ members, invites: [] }),
): ReturnType<typeof vi.fn> {
  const onChange = vi.fn();
  const client = {
    listMembers,
    listPrincipals: vi.fn().mockResolvedValue(principals),
  } as unknown as ApiClient;
  render(
    <FailedRefreshBoundary noun="people">
      <PersonPicker value="" onChange={onChange} />
    </FailedRefreshBoundary>,
    { wrapper: wrapper(client, adminProjection()) },
  );
  return onChange;
}

describe('PersonPicker', () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it("keeps the people over a failed re-read, said on its confirm's line", async () => {
    const members = [member('m-0', 'admin@example.com', ['p-admin'])];
    const listMembers = vi
      .fn()
      .mockResolvedValueOnce({ members, invites: [] })
      .mockRejectedValue(new Error('directory down'));
    renderPicker(members, [], listMembers);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'New owner' })).toBeEnabled();
    });
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    expect(await screen.findByText('Could not refresh people: directory down')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'New owner' })).toBeEnabled();
  });

  it("preselects the caller's own option", async () => {
    const onChange = renderPicker(
      [
        member('m-1', 'alice@example.com', ['p-a']),
        member('m-0', 'admin@example.com', ['p-admin']),
      ],
      [],
    );
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('p-admin');
    });
  });

  it("preselects no one when the caller's principal is not offered, whatever a person is named", async () => {
    const onChange = renderPicker(
      [member('m-1', 'alice@example.com', ['p-a'])],
      [principal('p-named', 'Named (you)')],
    );
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'New owner' })).toHaveTextContent(
        'Select a person',
      );
    });
    expect(onChange).not.toHaveBeenCalled();
  });
});
