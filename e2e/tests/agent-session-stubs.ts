/**
 * The caller's agents and agent sessions, for the suites that serve them through `page.route`:
 * the agents listing, an agent's versions, the sessions listing, the caller's limits, and one
 * session's own reads with its event log, each in the shape its door serves.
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
    disk_class: null,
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
      environment_reach: 'custom',
      disk_class: null,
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

/** One event of a session's log: what it says, its turn, and the open work it is of. */
export interface LogEntry {
  readonly event: string;
  readonly data: Record<string, unknown>;
  readonly turn?: number;
  readonly work_id?: string;
}

/** A served event log, which a case goes on writing while the page follows it. */
export interface SessionLog {
  readonly append: (...entries: readonly LogEntry[]) => void;
  /** Refuse the next open that resumes the log, so that the page reads it again from its start. */
  readonly refuseCursor: () => void;
}

function eventFrame(session: string, entry: LogEntry, seq: number): string {
  const event = { session_id: session, seq, turn: 0, at: '2026-12-01T09:00:00Z', ...entry };
  return `event: ${entry.event}\nid: ${String(seq)}\ndata: ${JSON.stringify(event)}\n\n`;
}

/**
 * Serve the event stream of the session `id` from a log that starts as `entries`. An open is
 * answered with what the log holds after its `Last-Event-ID`, and a resumed one waits until there
 * is some. A fulfilled answer is whole, so each stream ends once read and the page resumes it.
 */
export async function stubSessionLog(
  page: Page,
  id: string,
  entries: readonly LogEntry[],
): Promise<SessionLog> {
  const log = [...entries];
  let refusesCursor = false;
  const waiting: (() => void)[] = [];
  const change = (): void => {
    for (const wake of waiting.splice(0)) wake();
  };
  await page.route(
    (url) => url.pathname === `/api/sessions/${id}/events`,
    async (route) => {
      const cursor = await route.request().headerValue('last-event-id');
      const read = Number(cursor ?? 0);
      if (cursor !== null) {
        while (log.length === read && !refusesCursor) {
          await new Promise<void>((wake) => waiting.push(wake));
        }
        if (refusesCursor) {
          refusesCursor = false;
          await route.fulfill({ status: 409, json: { error: 'the cursor is gone' } });
          return;
        }
      }
      await route.fulfill({
        contentType: 'text/event-stream',
        body: log
          .slice(read)
          .map((entry, index) => eventFrame(id, entry, read + index + 1))
          .join(''),
      });
    },
  );
  return {
    append: (...more) => {
      log.push(...more);
      change();
    },
    refuseCursor: () => {
      refusesCursor = true;
      change();
    },
  };
}

/** The first event of every log: the session's own record, which carries no compute. */
export function openedEntry(session: Record<string, unknown>): LogEntry {
  const { compute: _compute, ...record } = session;
  return { event: 'session.opened', data: record };
}

/** One whole turn of a log: the message sent, a tool's call and result, the answer, its usage. */
export function turnEntries(turn: number, message: string, answer: string): readonly LogEntry[] {
  const input = { input_id: `in-${String(turn)}`, text: message, attachments: [] };
  const call = { call_id: `call-${String(turn)}`, name: 'read_alerts' };
  return [
    { event: 'input.received', data: { ...input, door: 'api:sessions' } },
    { event: 'turn.started', turn, data: { input_id: input.input_id } },
    { event: 'tool.call', turn, data: { ...call, arguments: { since: 'today' } } },
    { event: 'tool.result', turn, data: { ...call, ok: true, result: '3 alerts' } },
    { event: 'message.final', turn, data: { text: answer } },
    { event: 'usage', turn, data: { input_tokens: 1234, output_tokens: 56, cost_usd: 0.012 } },
    { event: 'turn.ended', turn, data: { stopped: false, duration_ms: 1200 } },
  ];
}

/** One question a session waits on, as the caller's interactions inbox holds it. */
export function sessionQuestion(
  id: string,
  question: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    interaction_id: id,
    group_id: `group-${id}`,
    answer_format: 'text',
    question,
    format_payload: {},
    created_at: '2026-12-01T09:00:00Z',
    timeout_at: '2999-01-01T00:00:00Z',
    sensitive: false,
    ...overrides,
  };
}

/** The log's event of asking `question`. */
export function askEntry(turn: number, question: Record<string, unknown>): LogEntry {
  return {
    event: 'ask',
    turn,
    data: {
      ask_id: question.interaction_id,
      question: question.question,
      answer_format: question.answer_format,
      expiry_at: question.timeout_at,
    },
  };
}

/** Serve `GET /api/interactions` as `questions`, the caller's pending ones. */
export async function stubPendingQuestions(
  page: Page,
  questions: readonly Record<string, unknown>[],
): Promise<void> {
  await stubRead(page, '/api/interactions', {
    data: {
      items: questions,
      total: questions.length,
      page_size: 200,
      next_cursor: null,
      truncated: false,
    },
  });
}

/** Serve the record of `session` and its usage. */
export async function stubSessionRecord(
  page: Page,
  session: Record<string, unknown>,
): Promise<void> {
  await stubRead(page, `/api/sessions/${String(session.id)}`, {
    data: {
      ...session,
      usage: { turns: 2, input_tokens: 2468, output_tokens: 112, cost_usd: 0.024 },
    },
  });
}

/** One entry of a workspace directory. */
export interface WorkspaceEntry {
  readonly name: string;
  readonly kind: 'file' | 'dir';
  readonly bytes: number;
}

/** Serve the listing of the directory `path` of a session's workspace, its root the empty path. */
export async function stubWorkspaceListing(
  page: Page,
  id: string,
  path: string,
  entries: readonly WorkspaceEntry[],
): Promise<void> {
  await stubRead(page, `/api/sessions/${id}/files/${path}`, {
    data: {
      path,
      entries: entries.map((entry) => ({ ...entry, modified_at: '2026-12-01T09:00:00Z' })),
    },
  });
}

/** What a session's page shows beside its record. */
export interface SessionPageStubs {
  /** The log after the session's opening. */
  readonly entries?: readonly LogEntry[];
  readonly questions?: readonly Record<string, unknown>[];
}

/**
 * Serve every read the page of `session` makes: its record, its log, its workspace's root, the
 * caller's questions, and what words its kind, its sign-in, its network and its agent's versions.
 */
export async function stubSessionPage(
  page: Page,
  session: Record<string, unknown>,
  { entries = [], questions = [] }: SessionPageStubs = {},
): Promise<SessionLog> {
  const id = String(session.id);
  await stubSessionRecord(page, session);
  await stubPendingQuestions(page, questions);
  await stubWorkspaceListing(page, id, '', [
    { name: 'notes', kind: 'dir', bytes: 0 },
    { name: 'report.md', kind: 'file', bytes: 1536 },
  ]);
  await stubAgentVersions(page, 'assistant', [
    { version: 1 },
    { version: 2 },
    { version: 3, active: true },
  ]);
  await stubRead(page, '/api/agent-kinds', {
    data: {
      items: [
        {
          name: 'demo',
          description: 'A demo agent.',
          capabilities: { custom_image: false, images: false, structured_output: false },
          kind_settings_schema: {},
          signin_connector: 'acme_account',
          skills_path: '.demo/skills',
        },
      ],
      total: 1,
    },
  });
  await stubRead(page, '/api/connections', { data: { items: [], total: 0, unhealthy: 0 } });
  await stubRead(page, '/api/sandbox', {
    data: {
      present: true,
      provider: 'local',
      module: null,
      sessions: 1,
      policy: {
        egress: 'egress',
        isolation: 'container',
        scrub_transcript: true,
        durable: false,
      },
      tiers_enforced: ['none', 'internal', 'egress'],
      egress_allow_list: true,
      prepared_environments: 0,
    },
  });
  return stubSessionLog(page, id, [openedEntry(session), ...entries]);
}

/**
 * Open the page of a session that waits on a question: two turns of its timeline, the question's
 * card, the composer, the record and the workspace. The reads are served here, so the frame needs
 * no session and writes nothing.
 */
export async function openWaitingSession(page: Page): Promise<SessionLog> {
  const session = callerSession('p-e2e', { state: 'waiting' });
  const question = sessionQuestion('ask-1', 'Which relay do I restart?');
  const log = await stubSessionPage(page, session, {
    entries: [
      ...turnEntries(1, 'Summarise the alerts of today.', 'Three alerts, **one** needs a person.'),
      ...turnEntries(2, 'Restart the relay.', 'On it.').slice(0, 2),
      askEntry(2, question),
    ],
    questions: [question],
  });
  await page.goto('/sessions?session=ses-e2e');
  await expect(page.getByTestId('interaction-card')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeVisible();
  return log;
}
