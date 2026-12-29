/**
 * The caller's conversation routes, for the suites that serve them through `page.route`, each
 * in the shape its door serves.
 */
import type { Page } from '@playwright/test';

import { stubRead } from './session-stubs';

/** The connection a route on a channel with a connector names, one its owner can use. */
export function routeConnection(connectionId: string, accountIdentity: string) {
  return {
    connection_id: connectionId,
    connection: {
      connection_id: connectionId,
      account_identity: accountIdentity,
      refusal: null,
    },
    our_identity: accountIdentity,
  };
}

/** One of `owner`'s routes on a channel door, targeting the session `ses-e2e` unless overridden. */
export function callerRoute(
  owner: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    route_name: 'line-1',
    door: 'channel:whatsapp',
    owner,
    ...routeConnection('conn-line-1', '+10000000000'),
    target_kind: 'session',
    target_name: 'ses-e2e',
    runs_as: 'p-e2e-key',
    runs_as_fingerprint: 'fp-e2e',
    ...overrides,
  };
}

/** Serve `GET /api/conversations` as `routes`. */
export async function stubRoutes(page: Page, routes: readonly unknown[]): Promise<void> {
  await stubRead(page, '/api/conversations', { data: { items: routes, total: routes.length } });
}
