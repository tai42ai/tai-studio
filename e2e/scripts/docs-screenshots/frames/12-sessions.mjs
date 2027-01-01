/**
 * The Sessions tab of the Agents screen: the agent and the two sessions its seed opens stand behind the open
 * dialog. The list and the detail pages are forced, since a live session is stamped when it
 * opens.
 *
 * - sessions — the sessions list over three sessions in three states, one opened by a route, one
 *   by a schedule and one forked (`GET /api/sessions`, forced: a live one is stamped when the
 *   seed opens it), under the count of open sessions.
 * - session-open — the "Open a session" dialog on the seeded `assistant` agent: its one version
 *   and the version's "Keep running between turns".
 * - session-detail — the page of a running session: its timeline, the card of the question its
 *   background work asks, the composer, and the rail of its record, its usage and its workspace
 *   (forced reads and a forced event stream).
 * - session-expired — the page of an expired session: the line that says why it expired and what
 *   is left of it, and its workspace, its files there to download (forced).
 * - session-code-tool — the page of a session whose turn called a code tool by its served name
 *   (forced).
 * - session-publish — the publish dialog opened from a session's workspace on the folder it shows,
 *   a new publication named in it (the session and the caller's limits forced).
 */
/** @import { Page } from '@playwright/test' */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { stubAgentKinds, stubOwnLimits } from '../shared/agent-stubs.mjs';
import { fitPage, WAIT_TIMEOUT } from '../shared/capture-target.mjs';
import { pickRouteOption } from '../shared/form-acts.mjs';
import { DOCS_SESSION } from '../shared/open-session.mjs';
import { pageOf, stubGet } from '../shared/route-stubs.mjs';

/**
 * What a session's page reads of its record.
 *
 * @typedef {{ id: string, agent: string, agent_version: number, last_turn_at: string }}
 *   SessionRecord
 */

/**
 * The events of a session's log.
 *
 * @typedef {{ input_tokens: number, output_tokens: number, cost_usd: number }} Usage
 * @typedef {{ event: 'usage', turn: number, data: Usage }} UsageEvent
 * @typedef {object} WorkEvent
 * @property {'session.opened' | 'session.expired' | 'input.received' | 'turn.started' |
 *   'turn.ended' | 'tool.call' | 'tool.result' | 'bridge.call' | 'bridge.result' |
 *   'background.started' | 'background.finished' | 'message.final' | 'ask'} event
 * @property {number} [turn]
 * @property {string} [work_id]
 * @property {object} data
 * @typedef {UsageEvent | WorkEvent} SessionEvent
 */

/** The running session a route opened (forced). */
const RELAY_SESSION = {
  ...DOCS_SESSION,
  id: 'ses-relay',
  state: 'running',
  compute: 'running',
  opened_at: '2026-12-03T14:05:00Z',
  last_turn_at: '2026-12-03T14:20:00Z',
  origin: { key: '+15550000001', record: { kind: 'route', name: 'chat-line' } },
};

/** The sessions the `sessions` frame lists, newest first, with fixed times (forced). */
const LISTED_SESSIONS = [
  RELAY_SESSION,
  {
    ...DOCS_SESSION,
    id: 'ses-digest',
    state: 'waiting',
    opened_at: '2026-12-02T07:00:00Z',
    last_turn_at: '2026-12-03T07:00:00Z',
    origin: { key: 'nightly-digest', record: { kind: 'schedule', name: 'nightly-digest' } },
  },
  {
    ...DOCS_SESSION,
    id: 'ses-review',
    opened_at: '2026-12-01T09:00:00Z',
    last_turn_at: '2026-12-01T09:30:00Z',
    forked_from: { session: 'ses-notes', turn: 3 },
  },
];

/** The running session of the `session-detail` frame: its second turn runs beside a work of its first. */
const RUNNING_SESSION = {
  ...RELAY_SESSION,
  kind: 'echo',
  expires_at: '2026-12-04T14:05:00Z',
  network: 'egress',
  open_work: { 'work-1': 1 },
};

/** The question that session's background work waits on, as the caller's inbox holds it. */
const SESSION_QUESTION = {
  interaction_id: 'ask-1',
  group_id: 'group-1',
  answer_format: 'confirm',
  question: 'relay-2 has not recovered. Restart it now?',
  format_payload: {},
  created_at: '2026-12-03T14:21:00Z',
  timeout_at: '2026-12-03T15:21:00Z',
  sensitive: false,
};

/**
 * A message of the line the session was opened by, as the first event of its turn's log.
 *
 * @param {string} inputId
 * @param {string} text
 * @returns {SessionEvent}
 */
const lineMessage = (inputId, text) => ({
  event: 'input.received',
  data: { input_id: inputId, text, attachments: [], door: 'channel:web' },
});

/**
 * The session's record as its log opens with it: without its compute.
 *
 * @param {object} session
 * @returns {SessionEvent}
 */
const openedEvent = (session) => ({
  event: 'session.opened',
  data: { ...session, compute: undefined },
});

/**
 * One whole turn over the alerts, up to its end.
 *
 * @type {SessionEvent[]}
 */
const ALERTS_TURN = [
  lineMessage('in-1', 'Which relays raised an alert today?'),
  { event: 'turn.started', turn: 1, data: { input_id: 'in-1' } },
  {
    event: 'tool.call',
    turn: 1,
    data: { call_id: 'call-1', name: 'read_alerts', arguments: { since: 'today' } },
  },
  {
    event: 'tool.result',
    turn: 1,
    data: { call_id: 'call-1', name: 'read_alerts', ok: true, result: 'relay-1, relay-2' },
  },
  { event: 'background.started', turn: 1, data: { work_id: 'work-1', label: 'Watch relay-2' } },
  {
    event: 'message.final',
    turn: 1,
    data: {
      text: 'Two relays today:\n\n- **relay-1** recovered by itself\n- **relay-2** is still down; I keep watching it',
    },
  },
  {
    event: 'usage',
    turn: 1,
    data: { input_tokens: 1840, output_tokens: 126, cost_usd: 0.0142 },
  },
  { event: 'turn.ended', turn: 1, data: { stopped: false, duration_ms: 4200 } },
];

/** @type {SessionEvent[]} */
const RUNNING_SESSION_EVENTS = [
  openedEvent(RUNNING_SESSION),
  ...ALERTS_TURN,
  lineMessage('in-2', 'Write a short note on relay-1 for the team.'),
  { event: 'turn.started', turn: 2, data: { input_id: 'in-2' } },
  {
    event: 'ask',
    turn: 1,
    work_id: 'work-1',
    data: {
      ask_id: SESSION_QUESTION.interaction_id,
      question: SESSION_QUESTION.question,
      answer_format: SESSION_QUESTION.answer_format,
      expiry_at: SESSION_QUESTION.timeout_at,
    },
  },
];

/** The expired session of the `session-expired` frame; its sandbox is up for its files. */
const EXPIRED_SESSION = {
  ...DOCS_SESSION,
  id: 'ses-alerts',
  kind: 'echo',
  state: 'expired',
  compute: 'running',
  network: 'egress',
  expires_at: '2026-12-02T09:00:00Z',
  removal_at: '2027-01-01T09:00:00Z',
  last_turn_at: '2026-12-01T09:30:00Z',
};

/** @type {SessionEvent[]} */
const EXPIRED_SESSION_EVENTS = [
  openedEvent(EXPIRED_SESSION),
  ...ALERTS_TURN,
  {
    event: 'background.finished',
    turn: 1,
    work_id: 'work-1',
    data: { work_id: 'work-1', ok: true, result: 'relay-2 recovered at 09:28' },
  },
  {
    event: 'session.expired',
    data: { expires_at: EXPIRED_SESSION.expires_at, cause: EXPIRED_SESSION.expiry_cause },
  },
];

/** The session of the `session-code-tool` frame: its one turn is over. */
const CODE_TOOL_SESSION = {
  ...DOCS_SESSION,
  id: 'ses-words',
  kind: 'echo',
  compute: 'running',
  network: 'egress',
  opened_at: '2026-12-03T10:00:00Z',
  expires_at: '2026-12-04T10:00:00Z',
  last_turn_at: '2026-12-03T10:02:00Z',
};

const CODE_TOOL_CALL = { call_id: 'call-1', name: 'word_count__word_count' };

/** @type {SessionEvent[]} */
const CODE_TOOL_SESSION_EVENTS = [
  openedEvent(CODE_TOOL_SESSION),
  lineMessage('in-1', 'How many words are in "The relay is back and every alert is closed"?'),
  { event: 'turn.started', turn: 1, data: { input_id: 'in-1' } },
  {
    event: 'bridge.call',
    turn: 1,
    data: {
      ...CODE_TOOL_CALL,
      arguments: { text: 'The relay is back and every alert is closed' },
    },
  },
  {
    event: 'bridge.result',
    turn: 1,
    data: { ...CODE_TOOL_CALL, ok: true, result: { words: 9 } },
  },
  { event: 'message.final', turn: 1, data: { text: 'That text has 9 words.' } },
  {
    event: 'usage',
    turn: 1,
    data: { input_tokens: 612, output_tokens: 38, cost_usd: 0.0031 },
  },
  { event: 'turn.ended', turn: 1, data: { stopped: false, duration_ms: 1900 } },
];

/** The root of the sessions' workspaces. */
const SESSION_FILES = [
  { name: 'notes', kind: 'dir', bytes: 0, modified_at: '2026-12-01T09:20:00Z' },
  { name: 'alerts.csv', kind: 'file', bytes: 18432, modified_at: '2026-12-01T09:25:00Z' },
  { name: 'summary.md', kind: 'file', bytes: 1536, modified_at: '2026-12-01T09:30:00Z' },
];

/** What the workspace's `notes` folder holds. */
const NOTES_FILES = [
  { name: 'relay-1.md', kind: 'file', bytes: 2048, modified_at: '2026-12-01T09:20:00Z' },
];

/**
 * Answer every read of the event stream at `pathname` with the log of `events`, left open after
 * them as a live stream is. A routed answer is whole, so its stream would end and the page would
 * say it reconnects: the page's own `fetch` is what answers here.
 *
 * @param {Page} page
 * @param {string} pathname
 * @param {{ event: string }[]} events
 */
async function stubEventStream(page, pathname, events) {
  const body = events
    .map(
      (event, index) =>
        `event: ${event.event}\nid: ${index + 1}\ndata: ${JSON.stringify({ seq: index + 1, ...event })}\n\n`,
    )
    .join('');
  await page.addInitScript(
    ([streamed, log]) => {
      const { fetch } = globalThis;
      globalThis.fetch = (input, init) => {
        const url = input instanceof globalThis.Request ? input.url : input;
        if (new URL(url, globalThis.location.href).pathname !== streamed) return fetch(input, init);
        const open = new globalThis.ReadableStream({
          start: (stream) => stream.enqueue(new globalThis.TextEncoder().encode(log)),
        });
        return Promise.resolve(
          new globalThis.Response(open, { headers: { 'content-type': 'text/event-stream' } }),
        );
      };
    },
    [pathname, body],
  );
}

/**
 * What a session's log adds up to: the turns it started and the usage they reported.
 *
 * @param {SessionEvent[]} events
 */
function usageOf(events) {
  const reported = events.filter((event) => event.event === 'usage').map((event) => event.data);
  const sum = (/** @type {keyof Usage} */ field) =>
    reported.reduce((total, data) => total + data[field], 0);
  return {
    turns: events.filter((event) => event.event === 'turn.started').length,
    input_tokens: sum('input_tokens'),
    output_tokens: sum('output_tokens'),
    cost_usd: sum('cost_usd'),
  };
}

/**
 * Serve every read the page of `session` makes: its record and usage, the stream of `events`, its
 * workspace's root, the caller's pending `questions`, and what words its kind and its agent's
 * versions.
 *
 * @param {Page} page
 * @param {SessionRecord} session
 * @param {SessionEvent[]} events
 * @param {object[]} [questions]
 */
async function stubSessionPage(page, session, events, questions = []) {
  const path = `/api/sessions/${session.id}`;
  await stubGet(page, path, { ...session, usage: usageOf(events) });
  await stubEventStream(
    page,
    `${path}/events`,
    events.map((event) => ({
      session_id: session.id,
      turn: 0,
      at: session.last_turn_at,
      ...event,
    })),
  );
  await stubGet(page, `${path}/files/`, { path: '', entries: SESSION_FILES });
  await stubGet(page, '/api/interactions', pageOf(questions, { page_size: 200 }));
  await stubAgentKinds(page);
  await stubGet(page, '/api/connections', { items: [], total: 0, unhealthy: 0 });
  await stubGet(
    page,
    `/api/agents/${session.agent}/versions`,
    [1, 2].map((version) => ({
      version,
      body: { kind: 'echo', instructions: 'Answer in one line.' },
      created_at: '2026-11-30T09:00:00Z',
      is_current: version === 2,
      tags: [],
    })),
  );
}

/**
 * Serve the page of the running session, its question waiting.
 *
 * @param {Page} page
 */
async function stubRunningSessionPage(page) {
  await stubSessionPage(page, RUNNING_SESSION, RUNNING_SESSION_EVENTS, [SESSION_QUESTION]);
}

/**
 * Wait until the stream of `session`'s page is live and its files are listed, then frame it whole.
 *
 * @param {Page} page
 * @param {SessionRecord} session
 */
async function settleSessionPage(page, session) {
  await page
    .getByRole('heading', { level: 1, name: `${session.agent} v${session.agent_version}` })
    .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
  await page
    .getByText('Live', { exact: true })
    .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
  await page
    .getByText('summary.md', { exact: true })
    .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
  await fitPage(page);
}

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // The sessions list: three sessions in three states under the count of open ones. The
    // listing and the limits are stubbed, so the rows and their times are fixed.
    name: 'sessions',
    path: '/agents?tab=sessions',
    wait: 'a[aria-label^="Open session ses-review,"]',
    setup: async (page) => {
      await stubGet(page, '/api/sessions', {
        items: LISTED_SESSIONS,
        total: LISTED_SESSIONS.length,
      });
      await stubOwnLimits(page, LISTED_SESSIONS.length);
    },
    action: async (page) => {
      await page
        .getByText(`${LISTED_SESSIONS.length} of 5 sessions open`)
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // The open dialog on the seeded agent, its reads live; the box is enabled once the
    // version's own read lands. Framed as the dialog: the live list behind it carries the
    // times the seed opened its sessions at. Nothing is submitted.
    name: 'session-open',
    path: '/agents?tab=sessions',
    wait: 'a[aria-label^="Open session "]',
    action: async (page) => {
      await page.getByRole('button', { name: 'Open a session' }).click();
      const dialog = page.getByRole('dialog', { name: 'Open a session' });
      await pickRouteOption(page, dialog, 'Agent', 'assistant');
      await dialog
        .getByRole('combobox', { name: 'Version' })
        .filter({ hasText: 'v1 (active)' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await dialog
        .getByRole('checkbox', { name: 'Keep running between turns', disabled: false })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await page.mouse.move(0, 0);
    },
    frame: (page) => page.getByRole('dialog'),
  },
  {
    // One running session's page, whole: the timeline, the question its background work asks on
    // its card, the composer, and the rail. Nothing is answered or sent.
    name: 'session-detail',
    path: `/agents?tab=sessions&session=${RUNNING_SESSION.id}`,
    wait: '[data-testid="interaction-card"]',
    setup: stubRunningSessionPage,
    action: (page) => settleSessionPage(page, RUNNING_SESSION),
  },
  {
    // An expired session's page: the line that says why, under its history, and its files, which
    // it still serves.
    name: 'session-expired',
    path: `/agents?tab=sessions&session=${EXPIRED_SESSION.id}`,
    wait: 'p[role="status"]:has-text("Expired")',
    setup: (page) => stubSessionPage(page, EXPIRED_SESSION, EXPIRED_SESSION_EVENTS),
    action: (page) => settleSessionPage(page, EXPIRED_SESSION),
  },
  {
    // A session whose turn called a code tool: the call's card names the tool as it is served,
    // over its arguments and its result.
    name: 'session-code-tool',
    path: `/agents?tab=sessions&session=${CODE_TOOL_SESSION.id}`,
    wait: `text=${CODE_TOOL_CALL.name}`,
    setup: (page) => stubSessionPage(page, CODE_TOOL_SESSION, CODE_TOOL_SESSION_EVENTS),
    action: (page) => settleSessionPage(page, CODE_TOOL_SESSION),
  },
  {
    // The publish dialog on the workspace's open folder: the panel's own act comes before those
    // of the folder's files. The enabled act is the settled signal; nothing is published.
    name: 'session-publish',
    path: `/agents?tab=sessions&session=${RUNNING_SESSION.id}`,
    wait: '[data-testid="interaction-card"]',
    setup: async (page) => {
      await stubRunningSessionPage(page);
      await stubGet(page, `/api/sessions/${RUNNING_SESSION.id}/files/notes`, {
        path: 'notes',
        entries: NOTES_FILES,
      });
      await stubOwnLimits(page, 1);
    },
    action: async (page) => {
      await settleSessionPage(page, RUNNING_SESSION);
      await page.getByRole('button', { name: 'notes', exact: true }).click();
      await page
        .getByText('relay-1.md', { exact: true })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await page.getByRole('button', { name: 'Publish…' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Publish notes' });
      await dialog.getByRole('textbox', { name: 'Name' }).fill('relay-notes');
      await dialog
        .getByRole('button', { name: 'Publish', exact: true, disabled: false })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await page.mouse.move(0, 0);
    },
    frame: (page) => page.getByRole('dialog'),
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
