/**
 * The caller's agents and agent sessions, for the suites that serve them through `page.route`:
 * the agents listing, an agent's versions, the sessions listing and the caller's limits, each
 * in the shape its door serves.
 */
import { expect, type Locator, type Page } from '@playwright/test';

import { stubRead } from './session-stubs';

/** One of `owner`'s agents, `assistant` at version 2 unless overridden. */
export function callerAgent(
  owner: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    name: 'assistant',
    kind: 'demo',
    version: 2,
    owner,
    visibility: 'private',
    shared_with: null,
    enabled: true,
    ...overrides,
  };
}

/** Serve `GET /api/agents` as `agents`. */
export async function stubAgents(
  page: Page,
  agents: readonly Record<string, unknown>[],
): Promise<void> {
  await stubRead(page, '/api/agents', { data: { items: agents, total: agents.length } });
}

/** One version of an agent: its number, its labels, and whether its sessions keep running. */
interface StubbedVersion {
  readonly version: number;
  readonly active?: boolean;
  readonly tags?: readonly string[];
  readonly keepRunning?: boolean;
}

/** Serve the history of `agent` as `versions`, and each version's own read. */
export async function stubAgentVersions(
  page: Page,
  agent: string,
  versions: readonly StubbedVersion[],
): Promise<void> {
  const history = versions.map(({ version, active = false, tags = [], keepRunning = false }) => ({
    version,
    body: { kind: 'demo', instructions: 'Answer in one line.', keep_running: keepRunning },
    created_at: '2026-12-01T09:00:00Z',
    is_current: active,
    tags,
  }));
  await stubRead(page, `/api/agents/${agent}/versions`, { data: history });
  for (const entry of history) {
    await stubRead(page, `/api/agents/${agent}/versions/${String(entry.version)}`, { data: entry });
  }
}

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

/** Serve `GET /api/me/limits` with `used` of `limit` sessions open. */
export async function stubOpenSessionsLimit(
  page: Page,
  used: number,
  limit: number,
): Promise<void> {
  await stubRead(page, '/api/me/limits', {
    data: {
      max_open_sessions: { limit, used },
      max_agents: { limit: 20, used: 1 },
      max_lifetime_seconds: 86400,
      idle_shutdown_seconds: 1800,
      network_reach: 'open',
    },
  });
}

/** A session in each of the eight states and each compute word, opened by every kind of record and by none. */
export function sessionsOfEveryState(owner: string): readonly Record<string, unknown>[] {
  return [
    callerSession(owner, { id: 'ses-opening', state: 'opening', compute: 'creating' }),
    callerSession(owner, {
      id: 'ses-running',
      state: 'running',
      last_turn_at: '2026-12-02T09:00:00Z',
      origin: { record: { kind: 'route', name: 'line-1' }, key: '+15550000001' },
    }),
    callerSession(owner, {
      id: 'ses-waiting',
      state: 'waiting',
      compute: 'asleep',
      origin: { record: { kind: 'schedule', name: 'nightly' }, key: 'nightly' },
    }),
    callerSession(owner, {
      id: 'ses-idle',
      origin: { record: { kind: 'hook', name: 'brief-on-event' }, key: 'acme' },
    }),
    callerSession(owner, {
      id: 'ses-failed',
      state: 'failed',
      compute: 'none',
      forked_from: { session: 'ses-idle', turn: 3 },
    }),
    callerSession(owner, {
      id: 'ses-expired',
      state: 'expired',
      compute: 'none',
      forked_from: { session: 'ses-idle', turn: null },
    }),
    callerSession(owner, { id: 'ses-closing', state: 'closing' }),
    callerSession(owner, { id: 'ses-closed', state: 'closed', compute: 'none' }),
  ];
}

/**
 * Open the Sessions page on a session of every state with its open dialog on the agent
 * `assistant`, every field of it drawn. The reads are served here, so the frame needs no agent
 * and writes nothing. `onList` sees the list before the dialog covers it.
 */
export async function openSessionDialog(
  page: Page,
  onList: () => Promise<void> = () => Promise.resolve(),
): Promise<Locator> {
  const owner = 'p-e2e';
  await stubCallerSessions(page, sessionsOfEveryState(owner));
  await stubOpenSessionsLimit(page, 6, 20);
  await stubAgents(page, [callerAgent(owner)]);
  await stubAgentVersions(page, 'assistant', [
    { version: 2, active: true, tags: ['stable'] },
    { version: 1 },
  ]);
  await page.goto('/sessions');
  await expect(page.getByRole('link', { name: /^Open session ses-closed,/ })).toBeVisible();
  await onList();
  await page.getByRole('button', { name: 'Open a session' }).click();
  const dialog = page.getByRole('dialog', { name: 'Open a session' });
  await dialog.getByRole('combobox', { name: 'Agent', exact: true }).click();
  await page.getByRole('option', { name: 'assistant', exact: true }).click();
  await expect(dialog.getByRole('checkbox')).toBeEnabled();
  return dialog;
}
