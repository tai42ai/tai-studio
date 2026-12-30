import type { ConnectionView, ConnectorView } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import type { CapabilityState } from './hooks/useCapabilities';
import {
  countedNoun,
  othersNote,
  othersToldNote,
  standingConnectionsOf,
} from './standing-connections';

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

const CONNECTOR: ConnectorView = {
  id: 'acme_mail',
  name: 'acme_mail',
  display_name: 'Acme Mail',
  description: '',
  icon_url: null,
  category: 'dev',
  source: { kind: 'marketplace', item: 'mail', plugin: 'acme' },
  cardinality: 'many',
  noun: { one: 'mailbox', many: 'mailboxes' },
  ways: [],
  sub_services: [],
  details_labels: [],
  connection_settings_schema: null,
  client_credentials: null,
  exclude_tools: null,
  others_connected: null,
};

/** A key of `u-test`, which acts as them. */
const KEY_OF_OWNER: CapabilityState = {
  status: 'ready',
  projection: {
    access_control_enabled: true,
    user_id: 'key-1',
    owner_user_id: 'u-test',
    principal: null,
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

describe('countedNoun', () => {
  it.each([
    [0, 'no mailboxes'],
    [1, '1 mailbox'],
    [2, '2 mailboxes'],
  ])('reads %i as "%s"', (count, words) => {
    expect(countedNoun(count, CONNECTOR.noun)).toBe(words);
  });
});

describe('what follows a count, of the connections other people hold', () => {
  it('is empty where they hold none', () => {
    expect(othersNote(0)).toBe('');
    expect(othersToldNote(0)).toBe('');
  });

  it('counts them, and says where they read why', () => {
    expect(othersNote(2)).toBe(' (2 of other people)');
    expect(othersToldNote(2)).toBe(' (2 of other people), who read why on their Connectors screen');
  });
});

describe('standingConnectionsOf', () => {
  const connections = [
    connection(),
    connection({ connection_id: 'shared', visibility: 'shared', shared_with: '*' }),
    connection({ connection_id: 'error', state: 'error' }),
    connection({ connection_id: 'revoked', state: 'revoked' }),
    connection({ connection_id: 'elsewhere', connector_id: 'acme_files' }),
    connection({ connection_id: 'theirs', owner: 'bob', visibility: 'shared', shared_with: '*' }),
  ];

  it("counts the caller's own that are not revoked, private and shared", () => {
    expect(standingConnectionsOf(KEY_OF_OWNER, CONNECTOR, connections)).toEqual({
      total: 3,
      others: 0,
    });
  });

  it("adds other people's as the connector counts them", () => {
    const connector = { ...CONNECTOR, others_connected: 4 };
    expect(standingConnectionsOf(KEY_OF_OWNER, connector, connections)).toEqual({
      total: 7,
      others: 4,
    });
  });
});
