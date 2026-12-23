/** The harness the principal and team-thing component tests share: a caller over a stub client. */
import type { ApiClient, MemberDirectory, MemberRow, MeProjection } from '@tai42/api-client';
import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';

import { ApiProvider } from '../hooks/useApi';
import { AuthProvider } from '../hooks/useAuth';
import { CapabilityProvider } from '../hooks/useCapabilities';
import { writeFailureReaders } from '../test-listing-refusals';
import type { DirectoryRead } from './person-picker';

/** A rejection shaped like the client's `ApiError` for a `503` whose body is `body`. */
function unavailable(body: { readonly error: string } & Record<string, unknown>): Error {
  return Object.assign(new Error(body.error), { status: 503, body });
}

/** The answer of an act that landed with its completion owed, saying `message`. */
export const completionOwed = (message: string): Error =>
  unavailable({ error: message, completion_owed: true });

/** The `503` answers of an act that did not land. */
export const UNLANDED: readonly (readonly [string, Error])[] = [
  ['a reloading worker', unavailable({ error: 'reloading; retry shortly', reloading: true })],
  ['a leaving worker', unavailable({ error: 'leaving; retry shortly', leaving: 'recycle' })],
  ['an unbound identity', unavailable({ error: 'no identity provider is bound' })],
  ['a starting worker', unavailable({ error: 'the worker is starting' })],
];

/** An administrator acting as principal `p-admin`. */
export function adminProjection(): MeProjection {
  return {
    access_control_enabled: true,
    user_id: 'p-admin',
    owner_user_id: null,
    principal: null,
    admin: true,
    public_resource_id: 'public',
    scopes: [],
    routes: [],
    route_patterns: [],
    sub_mcp: [],
    tools: [],
    mintable: false,
  };
}

/** Render `ui` as `p-admin` over `client`. */
export function renderAsAdmin(ui: ReactElement, client: Partial<ApiClient> = {}): RenderResult {
  globalThis.sessionStorage.setItem('tai-studio.apiKey', 'sk-test');
  const api = {
    ...writeFailureReaders,
    isCompletionOwedError: (error: unknown) =>
      (error as { body?: { completion_owed?: unknown } }).body?.completion_owed === true,
    ...client,
    getMe: () => Promise.resolve(adminProjection()),
  } as unknown as ApiClient;
  return render(
    <ApiProvider value={api}>
      <AuthProvider>
        <CapabilityProvider>{ui}</CapabilityProvider>
      </AuthProvider>
    </ApiProvider>,
  );
}

/** A directory row of a provider's member over `ids`. */
export function memberRow(id: string, email: string | null, ids: readonly string[]): MemberRow {
  return {
    id,
    email,
    handle: email === null ? null : `h-${id}`,
    provider_name: email === null ? null : 'Alpha',
    role: null,
    created_at: '2026-07-11T00:00:00Z',
    disabled: false,
    principals: ids.map((user_id) => ({
      user_id,
      display_name: `Name ${user_id}`,
      disabled: false,
      role: null,
    })),
    action_keys: [],
  };
}

/** A settled directory read over `members`. */
export function directoryRead(
  members: MemberDirectory['members'],
  overrides: Partial<DirectoryRead> = {},
): DirectoryRead {
  return {
    data: { members, invites: [] },
    isError: false,
    isRefetchError: false,
    error: null,
    refetch: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}
