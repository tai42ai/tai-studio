import type { MemberDirectory, Principal } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { personOptions } from './PersonPicker';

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
  it("lists members by email, a several-principal member per principal, then unheld humans, the caller's first", () => {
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
    expect(personOptions(directory, principals, (id) => id === 'p-b2')).toEqual([
      { value: 'p-b2', label: 'bob@example.com · Bob lab (you)' },
      { value: 'p-a', label: 'alice@example.com' },
      { value: 'p-b1', label: 'bob@example.com · Bob work' },
      { value: 'p-hand', label: 'Hand provisioned' },
    ]);
  });
});
