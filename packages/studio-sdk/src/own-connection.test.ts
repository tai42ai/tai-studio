import type { ConnectionView } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { ownConnectionOf } from './own-connection';

function connection(overrides: Partial<ConnectionView> = {}): ConnectionView {
  return {
    connection_id: 'conn-1',
    connector_id: 'acme_mail',
    owner: 'u-test',
    way: 'oauth',
    kind: 'oauth',
    visibility: 'private',
    state: 'connected',
    state_text: null,
    holds_slot: null,
    vendor_revocation: null,
    account_identity: null,
    enabled_sub_services: [],
    granted_scopes: [],
    scopes_wanted: [],
    unreachable_sub_services: [],
    created_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe("ownConnectionOf — the caller's private connection that stands for a connector", () => {
  it('is the private one, never a shared one or one of another connector', () => {
    const own = connection({ connection_id: 'own' });
    const shared = connection({ connection_id: 'shared', visibility: 'shared', holds_slot: true });
    const other = connection({ connection_id: 'other', connector_id: 'acme_files' });
    expect(ownConnectionOf([shared, other, own], 'acme_mail')).toBe(own);
    expect(ownConnectionOf([shared, other], 'acme_mail')).toBeNull();
  });

  it('is, of several, the one that holds the slot, whatever the states', () => {
    const beside = connection({ connection_id: 'beside', holds_slot: false });
    const holder = connection({ connection_id: 'holder', holds_slot: true, state: 'expired' });
    expect(ownConnectionOf([beside, holder], 'acme_mail')).toBe(holder);
  });

  it('is the first where none holds the slot', () => {
    const first = connection({ connection_id: 'first', holds_slot: false });
    const second = connection({ connection_id: 'second' });
    expect(ownConnectionOf([first, second], 'acme_mail')).toBe(first);
  });
});
