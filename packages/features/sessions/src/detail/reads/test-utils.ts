/** The records the detail's reads answer. */
import type { AgentKindListing, ConnectionView, schemas, SessionDetail } from '@tai42/api-client';
import { connectionView } from '@tai42/test-support';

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
        name: 'demo',
        description: 'A coding agent.',
        capabilities: { custom_image: false, images: false, structured_output: false },
        kind_settings_schema: {},
        signin_connector: connector,
        skills_path: '.demo/skills',
      },
    ],
    total: 1,
  };
}

/** A connection of the sign-in connector, the caller's own unless a field says otherwise. */
export function signInConnection(overrides: Partial<ConnectionView> = {}): ConnectionView {
  return connectionView({
    connector_id: SIGN_IN_CONNECTOR,
    connector_display_name: 'Acme Account',
    ...overrides,
  });
}

export const connectionListing = (...items: ConnectionView[]) => ({
  items,
  total: items.length,
  unhealthy: 0,
});
