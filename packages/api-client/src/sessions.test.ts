import { describe, expect, it } from 'vitest';

import { mediaRef, session, workspaceEntry } from './schemas/sessions';
import { parseSessionFrame, sessionEvent, type SessionEventOf } from './sessions';
import { SseFrameParser } from './sse';
import { SESSION_RECORD } from './test-utils';

const AT = '2026-03-01T10:00:00.123456+00:00';
const EXPIRES_AT = '2026-03-08T10:00:00Z';

const ECHO = { input_id: 'in-1', text: 'hello', attachments: ['m-1'], door: 'studio' };
const REPLY_TO = { route: 'alerts', address: 'a-1', message_id: 'msg-1' };
const ENGINE = { source: 'engine', kind: 'timer' };

/** Data the server writes under each name, the variants of a name's shape one entry each. */
const LOGGED: Record<string, readonly unknown[]> = {
  'session.opened': [SESSION_RECORD],
  'session.agent_version': [{ from: 1, to: 2 }],
  'session.asleep': [{}],
  'session.woke': [{}],
  'session.expired': ['lifetime', 'kind_state', 'account_ended'].map((cause) => ({
    expires_at: EXPIRES_AT,
    cause,
  })),
  'session.failed': [{ code: 'start_failed', message: 'no engine' }],
  'session.closed': [{ by: 'alice', forced: true }],
  'session.forked': [
    { session: 'ses-2', turn: 3 },
    { session: 'ses-2', turn: null },
  ],
  'session.rewound': [{ turn: 3, files_restored: false }],
  'kind.shutdown_failed': [{ cause: 'the engine did not stop' }],
  'tools.changed': [{ added: ['search'], removed: [] }],
  'input.received': [
    ECHO,
    { ...ECHO, text: null },
    { ...ECHO, reply_to: { ...REPLY_TO, inbound_kind: 'message' } },
    { ...ECHO, reply_to: { ...REPLY_TO, inbound_kind: 'event' } },
  ],
  'input.queued': [ECHO],
  'input.dropped': [
    'closed',
    'expired',
    'failed',
    'key revoked',
    'engine gone',
    'no input',
    'superseded',
  ].map((cause) => ({ ...ECHO, cause })),
  'turn.started': [
    { input_id: 'in-1' },
    { origin: ENGINE },
    { origin: { source: 'engine', kind: null } },
  ],
  'turn.ended': [
    { stopped: false, duration_ms: 1200 },
    { stopped: false, duration_ms: 1200, origin: ENGINE },
    ...['worker lost', 'ask expired', 'engine gone'].map((cause) => ({
      stopped: true,
      duration_ms: 0,
      cause,
    })),
  ],
  'message.final': [
    { text: 'done', structured: { total: 1 } },
    { text: 'done', structured: null },
    { text: 'done' },
  ],
  'tool.call': [{ call_id: 'c-1', name: 'read', arguments: { path: 'a.txt' } }],
  // Arguments, or a result, the log could not hold are absent.
  'bridge.call': [
    { call_id: 'c-2', name: 'search', arguments: {} },
    { call_id: 'c-2', name: 'search' },
  ],
  'bridge.result': [
    { call_id: 'c-2', name: 'search', ok: true, result: null },
    { call_id: 'c-2', name: 'search', ok: true, cost_usd: 0.01 },
    { call_id: 'c-2', name: 'search', ok: true, result: [1], cost_usd: 0.01 },
    { call_id: 'c-2', name: 'search', ok: false, error: 'refused', cost_usd: 0.01 },
  ],
  ask: [
    { ask_id: 'a-1', question: 'Go on?', answer_format: 'confirm', expiry_at: AT },
    {
      ask_id: 'a-2',
      question: '',
      answer_format: 'free',
      schema: { type: 'object' },
      payload: { rows: [1] },
      expiry_at: AT,
      on_expiry: 'resume',
      call_id: 'c-2',
    },
    { ask_id: 'a-3', question: 'Which?', answer_format: 'select', options: ['x'], expiry_at: AT },
    {
      ask_id: 'a-4',
      question: 'Sign in',
      answer_format: 'external',
      url: 'https://example.com/connect',
      expiry_at: AT,
      on_expiry: 'kill',
    },
  ],
  'ask.answered': [{ ask_id: 'a-1', by: 'alice' }],
  'ask.expired': [{ ask_id: 'a-1' }, { ask_id: 'a-1', on_expiry: 'kill' }],
  'ask.withdrawn': [
    'stopped',
    'closed',
    'expired',
    'failed',
    'worker lost',
    'work ended',
    'cancelled',
    'engine gone',
  ].map((cause) => ({ ask_id: 'a-1', cause })),
  'background.started': [{ work_id: 'w-1', label: 'index' }],
  'background.finished': [
    { work_id: 'w-1', ok: true, result: 'ok', result_path: null },
    { work_id: 'w-1', ok: true, result: 'ok', result_path: 'out/w-1.txt' },
  ],
  'background.lost': ['failed', 'engine gone', 'closed', 'expired'].map((cause) => ({
    work_id: 'w-1',
    cause,
  })),
  usage: [
    { input_tokens: 10, output_tokens: 4, cost_usd: 0.2 },
    { input_tokens: null, output_tokens: null, cost_usd: null },
  ],
  error: [{ code: 'turn_failed', message: 'boom' }],
};

/** An engine's own call ends with both outcomes' fields, the other one `null`. */
const TOOL_RESULTS = [
  {
    sent: { call_id: 'c-1', name: 'read', ok: true, result: 'text', error: null },
    read: { call_id: 'c-1', name: 'read', ok: true, result: 'text' },
  },
  {
    sent: { call_id: 'c-1', name: 'read', ok: false, result: null, error: 'no such file' },
    read: { call_id: 'c-1', name: 'read', ok: false, error: 'no such file' },
  },
];

const LIVE_ONLY = ['message.delta', 'reasoning.delta'];

const body = (event: string, data: unknown, seq: number | null = 7) => ({
  seq,
  session_id: 'ses-1',
  turn: 1,
  at: AT,
  event,
  data,
});

const frame = (event: string, data: unknown) => ({
  id: '7',
  event,
  data: JSON.stringify(body(event, data)),
});

describe('parseSessionFrame', () => {
  it('has a case for every member of the union', () => {
    const members = sessionEvent.options.map((member) => member.shape.event.value);
    expect([...Object.keys(LOGGED), 'tool.result', ...LIVE_ONLY].sort()).toEqual(members.sort());
  });

  it.each(Object.entries(LOGGED).flatMap(([event, all]) => all.map((data) => ({ event, data }))))(
    'reads $event $data whole',
    ({ event, data }) => {
      expect(parseSessionFrame(frame(event, data))).toEqual({
        known: true,
        id: '7',
        event: body(event, data),
      });
    },
  );

  it.each(TOOL_RESULTS)('reads a tool.result by its outcome, ok $read.ok', ({ sent, read }) => {
    expect(parseSessionFrame(frame('tool.result', sent))).toEqual({
      known: true,
      id: '7',
      event: body('tool.result', read),
    });
  });

  it.each(LIVE_ONLY)('reads a %s, which has no seq and no id', (event) => {
    const sent = body(event, { text: 'hel' }, null);
    const parsed = parseSessionFrame({ event, data: JSON.stringify(sent) });
    expect(parsed).toEqual({ known: true, event: sent });
    expect(parsed).not.toHaveProperty('id');
  });

  it('keeps the frame and work ids of the envelope', () => {
    const sent = {
      ...body('error', { code: 'no_work', message: 'closed' }),
      frame_id: 'f-1',
      work_id: 'w-1',
    };
    expect(parseSessionFrame({ event: 'error', data: JSON.stringify(sent) })).toEqual({
      known: true,
      event: sent,
    });
  });

  it('keeps the mark of an error that fails its turn', () => {
    const sent = body('error', { code: 'engine_error', message: 'it broke', fails_turn: true });
    expect(parseSessionFrame({ event: 'error', data: JSON.stringify(sent) })).toEqual({
      known: true,
      event: sent,
    });
  });

  it('reads a frame off the wire', () => {
    const sent = body('session.woke', {});
    const [read] = new SseFrameParser().push(
      `id: 7\nevent: session.woke\ndata: ${JSON.stringify(sent)}\n\n`,
    );
    expect(read && parseSessionFrame(read)).toEqual({ known: true, id: '7', event: sent });
  });

  it.each([
    ['an unknown name', 'session.renamed', { to: 'x' }],
    ['an unknown shape', 'usage', { input_tokens: 'many' }],
    ['an unknown cause', 'background.lost', { work_id: 'w-1', cause: 'bored' }],
    ['a reply address with no inbound kind', 'input.received', { ...ECHO, reply_to: REPLY_TO }],
    [
      'an unknown inbound kind',
      'input.received',
      { ...ECHO, reply_to: { ...REPLY_TO, inbound_kind: 'call' } },
    ],
  ])('surfaces %s whole, with its id', (_case, event, data) => {
    const sent = frame(event, data);
    expect(parseSessionFrame(sent)).toEqual({ known: false, id: '7', raw: sent });
  });

  it('surfaces a logged event with no seq', () => {
    const sent = { event: 'session.woke', data: JSON.stringify(body('session.woke', {}, null)) };
    expect(parseSessionFrame(sent)).toEqual({ known: false, raw: sent });
  });

  it('surfaces a frame whose data is no JSON whole', () => {
    const sent = { event: 'usage', data: '{"seq": 7' };
    expect(parseSessionFrame(sent)).toEqual({ known: false, raw: sent });
  });

  it('types a member by its name', () => {
    const asked: SessionEventOf<'ask.answered'>['data'] = { ask_id: 'a-1', by: 'alice' };
    const parsed = parseSessionFrame(frame('ask.answered', asked));
    expect(parsed.known && parsed.event.event === 'ask.answered' && parsed.event.data.by).toBe(
      'alice',
    );
  });
});

describe('the session schemas', () => {
  it('reads a session with its compute', () => {
    const view = {
      ...SESSION_RECORD,
      compute: 'asleep',
      compute_cause: 'sleep',
      compute_detail: null,
    };
    expect(session.parse(view)).toEqual(view);
  });

  it('takes a media id, never an empty one', () => {
    expect(mediaRef.parse('m-1')).toBe('m-1');
    expect(mediaRef.safeParse('').success).toBe(false);
  });

  it('reads a workspace entry of either kind and refuses another', () => {
    const entry = { name: 'notes.md', kind: 'file', bytes: 12, modified_at: AT };
    expect(workspaceEntry.parse(entry)).toEqual(entry);
    expect(workspaceEntry.parse({ ...entry, kind: 'dir' }).kind).toBe('dir');
    expect(workspaceEntry.safeParse({ ...entry, kind: 'link' }).success).toBe(false);
  });
});
