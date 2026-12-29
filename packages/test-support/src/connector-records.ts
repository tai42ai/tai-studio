/** A connector and a connection of it as the server answers them, for a test to set the facts it is about. */
import type { ConnectionView, ConnectorView } from '@tai42/api-client';

/** A plugin's `one` connector, with no way to connect it and no server. */
export function connectorView(overrides: Partial<ConnectorView> = {}): ConnectorView {
  return {
    id: 'acme_files',
    name: 'acme_files',
    display_name: 'Acme Files',
    description: '',
    icon_url: null,
    category: 'dev',
    source: { kind: 'marketplace', item: 'acme-files', plugin: 'acme/files' },
    cardinality: 'one',
    noun: { one: 'account', many: 'accounts' },
    ways: [],
    sub_services: [],
    details_labels: [],
    connection_settings_schema: null,
    client_credentials: null,
    exclude_tools: null,
    others_connected: null,
    ...overrides,
  };
}

/** A private, connected record of {@link connectorView} owned by `u-test`. */
export function connectionView(overrides: Partial<ConnectionView> = {}): ConnectionView {
  return {
    connection_id: 'conn-1',
    connector_id: 'acme_files',
    connector_display_name: 'Acme Files',
    owner: 'u-test',
    owner_display_name: 'Alice',
    way: 'oauth',
    kind: 'oauth',
    visibility: 'private',
    shared_with: null,
    unavailable: null,
    state: 'connected',
    state_text: null,
    holds_slot: true,
    vendor_revocation: null,
    account_identity: 'alice@acme.example',
    enabled_sub_services: [],
    granted_scopes: [],
    scopes_wanted: [],
    unreachable_sub_services: [],
    details: {},
    settings: {},
    values: {},
    grant: null,
    access_token_expires_at: null,
    credential_written_at: '2026-07-04T00:00:00Z',
    created_at: '2026-07-04T00:00:00Z',
    ...overrides,
  };
}
