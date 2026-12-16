/**
 * What a record's target reads in the suites that serve it through `page.route`: one of the
 * caller's agent sessions, the agents listing the Agent picker offers, and one of the caller's
 * conversation routes, each in the shape its door serves.
 */
import type { Page } from '@playwright/test';

import { stubRead } from './session-stubs';

/** One of `owner`'s agent sessions, open until 2999. */
export function callerSession(
  owner: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 'ses-e2e',
    agent: 'assistant',
    agent_version: 2,
    built_version: 2,
    closed_at: null,
    compute: 'running',
    expires_at: '2999-01-01T00:00:00Z',
    expiry_cause: 'lifetime',
    forked_from: null,
    holder: null,
    idle_shutdown_seconds: 1800,
    keep_running: false,
    key: null,
    kind: 'demo',
    kind_state_until: null,
    last_files_at: null,
    last_turn_at: null,
    last_work_at: null,
    lease_until: null,
    network: 'egress',
    open_work: {},
    opened_at: '2026-12-01T09:00:00Z',
    origin: null,
    owner,
    removal_at: null,
    sandbox_session_id: null,
    started_builds: [],
    state: 'idle',
    ...overrides,
  };
}

/** Serve `GET /api/sessions` as `sessions`, the caller's own. */
export async function stubCallerSessions(
  page: Page,
  sessions: readonly Record<string, unknown>[],
): Promise<void> {
  await stubRead(page, '/api/sessions', { data: { items: sessions, total: sessions.length } });
}

/** Serve `GET /api/agents` as one agent, `assistant` at version 2, owned by `owner`. */
export async function stubAgents(page: Page, owner: string): Promise<void> {
  await stubRead(page, '/api/agents', {
    data: {
      items: [
        {
          name: 'assistant',
          kind: 'demo',
          version: 2,
          owner,
          visibility: 'private',
          shared_with: null,
          enabled: true,
        },
      ],
      total: 1,
    },
  });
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
    our_identity: '+10000000000',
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
