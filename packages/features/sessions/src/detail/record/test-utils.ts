/** The records the detail's reads answer, and the rows a panel draws. */
import type {
  AgentKindListing,
  ConnectionView,
  SandboxInfo,
  schemas,
  SessionDetail,
} from '@tai42/api-client';
import { screen } from '@testing-library/react';

import { makeSession } from '../../test-utils';

/** The connector the sessions' kind signs in through. */
export const SIGN_IN_CONNECTOR = 'acme_account';

/** A session with its usage, as its own read answers it. */
export function makeDetail(
  overrides: Partial<schemas.Session> = {},
  usage: Partial<SessionDetail['usage']> = {},
): SessionDetail {
  return {
    ...makeSession(overrides),
    usage: { turns: 0, input_tokens: null, output_tokens: null, cost_usd: null, ...usage },
  };
}

/** The sessions' one installed kind, signing in through `connector`. */
export function kindListing(connector: string | null = SIGN_IN_CONNECTOR): AgentKindListing {
  return {
    items: [
      {
        name: 'claude-code',
        description: 'A coding agent.',
        capabilities: { custom_image: false, images: false, structured_output: false },
        kind_settings_schema: {},
        signin_connector: connector,
        skills_path: '.claude/skills',
      },
    ],
    total: 1,
  };
}

/** A connection of the sign-in connector, the caller's own unless a field says otherwise. */
export function signInConnection(overrides: Partial<ConnectionView> = {}): ConnectionView {
  return {
    connection_id: 'conn-1',
    connector_id: SIGN_IN_CONNECTOR,
    owner: 'u-test',
    way: 'oauth',
    kind: 'oauth',
    visibility: 'private',
    state: 'connected',
    state_text: null,
    holds_slot: true,
    vendor_revocation: null,
    account_identity: 'alice@acme.example',
    enabled_sub_services: [],
    granted_scopes: [],
    scopes_wanted: [],
    unreachable_sub_services: [],
    created_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

export const connectionListing = (...items: ConnectionView[]) => ({
  items,
  total: items.length,
  unhealthy: 0,
});

export function sandboxInfo(allowList = false): SandboxInfo {
  return {
    present: true,
    provider: 'local',
    module: null,
    sessions: 0,
    policy: { egress: 'egress', isolation: 'container', scrub_transcript: true, durable: false },
    tiers_enforced: ['none', 'internal', 'egress'],
    egress_allow_list: allowList,
    prepared_environments: 0,
  };
}

/** The labels of the rows on screen, in order. */
export const rowLabels = (): (string | null)[] =>
  screen.getAllByRole('term').map((term) => term.textContent);

/** The value beside a row's label. */
export function rowValue(label: string): HTMLElement {
  const value = screen.getByText(label, { selector: 'dt' }).nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`The row ${label} has no value.`);
  return value;
}
