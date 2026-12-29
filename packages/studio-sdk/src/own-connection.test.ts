import type { ConnectionView } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import type { CapabilityState } from './hooks/useCapabilities';
import { ownConnectionOf } from './own-connection';

const ALICE: CapabilityState = {
  status: 'ready',
  projection: {
    access_control_enabled: true,
    user_id: 'u-test',
    owner_user_id: null,
    principal: { user_id: 'u-test', kind: 'human', display_name: 'Alice' },
    admin: false,
    public_resource_id: 'public',
    scopes: [],
    routes: [],
    route_patterns: [],
    sub_mcp: [],
    tools: [],
    mintable: false,
  },
};

function connection(overrides: Partial<ConnectionView> = {}): ConnectionView {
  return {
    connection_id: 'conn-1',
    connector_id: 'acme_mail',
    connector_display_name: 'Acme Mail',
    owner: 'u-test',
    owner_display_name: 'Alice',
    way: 'oauth',
    kind: 'oauth',
    visibility: 'private',
    shared_with: null,
    unavailable: null,
    state: 'connected',
    state_text: null,
    holds_slot: null,
    vendor_revocation: null,
    account_identity: null,
    enabled_sub_services: [],
    granted_scopes: [],
    scopes_wanted: [],
    unreachable_sub_services: [],
    details: {},
    settings: {},
    values: {},
    grant: null,
    access_token_expires_at: null,
    credential_written_at: '2026-12-01T00:00:00Z',
    created_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe("ownConnectionOf — the caller's own connection that stands for a connector", () => {
  const theirs = { owner: 'u-other', visibility: 'shared', holds_slot: true } as const;

  it("is never another person's shared one, nor one of another connector", () => {
    const own = connection({ connection_id: 'own' });
    const shared = connection({ connection_id: 'shared', ...theirs });
    const other = connection({ connection_id: 'other', connector_id: 'acme_files' });
    expect(ownConnectionOf(ALICE, [shared, other, own], 'acme_mail')).toBe(own);
    expect(ownConnectionOf(ALICE, [shared, other], 'acme_mail')).toBeNull();
  });

  it('is the one they shared where they hold no private one', () => {
    const shared = connection({ visibility: 'shared', holds_slot: true });
    expect(ownConnectionOf(ALICE, [shared], 'acme_mail')).toBe(shared);
    expect(ownConnectionOf({ status: 'loading' }, [shared], 'acme_mail')).toBeNull();
  });

  it('is the private one where both hold their slot', () => {
    const shared = connection({
      connection_id: 'shared',
      visibility: 'shared',
      holds_slot: true,
    });
    const own = connection({ connection_id: 'own', holds_slot: true });
    expect(ownConnectionOf(ALICE, [shared, own], 'acme_mail')).toBe(own);
    const replaced = { ...own, holds_slot: false };
    expect(ownConnectionOf(ALICE, [replaced, shared], 'acme_mail')).toBe(shared);
  });

  it('is, of several, the one that holds the slot, whatever the states', () => {
    const beside = connection({ connection_id: 'beside', holds_slot: false });
    const holder = connection({ connection_id: 'holder', holds_slot: true, state: 'expired' });
    expect(ownConnectionOf(ALICE, [beside, holder], 'acme_mail')).toBe(holder);
  });

  it('is the first where none holds the slot', () => {
    const first = connection({ connection_id: 'first', holds_slot: false });
    const second = connection({ connection_id: 'second' });
    expect(ownConnectionOf(ALICE, [first, second], 'acme_mail')).toBe(first);
  });
});
