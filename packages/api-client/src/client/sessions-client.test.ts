/**
 * Transport-level tests for the sessions sub-client: each method's method, URL, body and answer,
 * the event stream's open, and the content type a workspace put is sent under.
 */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiSchemaError } from '../index';
import { SESSION_RECORD } from '../test-utils';
import { createApiClient } from './index';

const VIEW = { ...SESSION_RECORD, compute: 'running', compute_cause: null, compute_detail: null };
const USAGE = { turns: 1, input_tokens: 12, output_tokens: null, cost_usd: null };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** A client whose fetch answers `respond()` and records each call as the `Request` built from it. */
function clientAnswering(respond: () => Response) {
  const requests: Request[] = [];
  const fetchImpl = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    const path = url instanceof Request ? url.url : url;
    requests.push(new Request(new URL(path, 'http://host.test'), init));
    return Promise.resolve(respond());
  });
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  const sent = (): Request => {
    const [request] = requests;
    if (!request || requests.length > 1) {
      throw new Error(`expected one request, got ${String(requests.length)}`);
    }
    return request;
  };
  return { client: createApiClient(config), requests, sent };
}

const urlOf = (request: Request) => request.url.replace('http://host.test', '');

type Client = ReturnType<typeof createApiClient>;

interface JsonCase {
  readonly name: string;
  readonly call: (client: Client) => Promise<unknown>;
  readonly method: string;
  readonly url: string;
  readonly body?: unknown;
  readonly data: unknown;
}

const JSON_CASES: readonly JsonCase[] = [
  {
    name: 'openSession',
    call: (c) => c.openSession({ agent: 'assistant', agent_version: 2, keep_running: true }),
    method: 'POST',
    url: '/api/sessions',
    body: { agent: 'assistant', agent_version: 2, keep_running: true },
    data: VIEW,
  },
  {
    name: 'listSessions without a filter',
    call: (c) => c.listSessions({}),
    method: 'GET',
    url: '/api/sessions',
    data: { items: [VIEW], total: 1 },
  },
  {
    name: 'listSessions with its filters',
    call: (c) => c.listSessions({ state: 'idle', agent: 'assistant' }),
    method: 'GET',
    url: '/api/sessions?state=idle&agent=assistant',
    data: { items: [], total: 0 },
  },
  {
    name: 'getSession',
    call: (c) => c.getSession('s/1'),
    method: 'GET',
    url: '/api/sessions/s%2F1',
    data: { ...VIEW, usage: USAGE },
  },
  {
    name: 'sendSessionInput',
    call: (c) => c.sendSessionInput('s/1', { text: 'hello', attachments: ['m-1'] }),
    method: 'POST',
    url: '/api/sessions/s%2F1/input',
    body: { text: 'hello', attachments: ['m-1'] },
    data: { input_id: 'in-1', turn: null },
  },
  {
    name: 'stopSession',
    call: (c) => c.stopSession('s/1'),
    method: 'POST',
    url: '/api/sessions/s%2F1/stop',
    data: { turn: 3 },
  },
  {
    name: 'closeSession',
    call: (c) => c.closeSession('s/1', { force: true }),
    method: 'POST',
    url: '/api/sessions/s%2F1/close',
    body: { force: true },
    data: VIEW,
  },
  {
    name: 'moveSessionAgentVersion',
    call: (c) => c.moveSessionAgentVersion('s/1', { version: 3 }),
    method: 'POST',
    url: '/api/sessions/s%2F1/agent-version',
    body: { version: 3 },
    data: VIEW,
  },
  {
    name: 'forkSession of the conversation as it stands',
    call: (c) => c.forkSession('s/1', {}),
    method: 'POST',
    url: '/api/sessions/s%2F1/fork',
    body: {},
    data: VIEW,
  },
  {
    name: 'rewindSession',
    call: (c) => c.rewindSession('s/1', { turn: 2 }),
    method: 'POST',
    url: '/api/sessions/s%2F1/rewind',
    body: { turn: 2 },
    data: VIEW,
  },
  {
    name: 'listSessionDir',
    call: (c) => c.listSessionDir('s/1', 'notes/a b'),
    method: 'GET',
    url: '/api/sessions/s%2F1/files/notes/a%20b',
    data: {
      entries: [{ name: 'a.md', kind: 'file', bytes: 5, modified_at: '2026-03-01T10:00:00Z' }],
    },
  },
];

describe('sessions client JSON methods', () => {
  it.each(JSON_CASES)('$name', async ({ call, method, url, body, data }) => {
    const { client, sent } = clientAnswering(() => jsonResponse({ data }));
    expect(await call(client)).toEqual(data);
    const request = sent();
    expect(request.method).toBe(method);
    expect(urlOf(request)).toBe(url);
    const text = await request.text();
    expect(text === '' ? undefined : JSON.parse(text)).toEqual(body);
  });

  it.each(JSON_CASES)('$name refuses an answer off its schema', async ({ call }) => {
    const { client } = clientAnswering(() => jsonResponse({ data: {} }));
    await expect(call(client)).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('throws a refusal with its status and the text of the server', async () => {
    const { client } = clientAnswering(() =>
      jsonResponse({ error: 'a turn is running', code: 'close_refused' }, 409),
    );
    await expect(client.closeSession('s1', {})).rejects.toMatchObject({
      name: 'ApiConflictError',
      status: 409,
      code: 'close_refused',
      message: 'a turn is running',
    });
  });
});

describe('streamSessionEvents', () => {
  const envelope = { session_id: 's1', turn: 1, at: '2026-03-01T10:00:00Z' };
  const final = { ...envelope, seq: 4, event: 'message.final', data: { text: 'hello' } };
  const delta = { ...envelope, seq: null, event: 'message.delta', data: { text: 'he' } };
  const unknown = { ...envelope, seq: 5, event: 'new.event', data: {} };
  const signal = new AbortController().signal;

  const sse = () =>
    new Response(
      [
        `event: message.delta\ndata: ${JSON.stringify(delta)}\n\n`,
        ': keepalive\n\n',
        `id: 4\nevent: message.final\ndata: ${JSON.stringify(final)}\n\n`,
        `id: 5\nevent: new.event\ndata: ${JSON.stringify(unknown)}\n\n`,
      ].join(''),
      { headers: { 'content-type': 'text/event-stream' } },
    );

  it('yields each event parsed, an unknown one surfaced', async () => {
    const { client, sent } = clientAnswering(sse);
    const events = [];
    for await (const event of await client.streamSessionEvents('s/1', signal)) events.push(event);
    expect(events).toEqual([
      { known: true, event: delta },
      { known: true, id: '4', event: final },
      {
        known: false,
        id: '5',
        raw: { event: 'new.event', data: JSON.stringify(unknown), id: '5' },
      },
    ]);
    expect(urlOf(sent())).toMatch(/^\/api\/sessions\/s%2F1\/events\?_=/);
    expect(sent().headers.get('x-api-key')).toBe('k');
    expect(sent().headers.get('last-event-id')).toBeNull();
  });

  it('resumes after the cursor, on a URL of its own', async () => {
    const { client, requests } = clientAnswering(sse);
    await client.streamSessionEvents('s1', signal, '4');
    await client.streamSessionEvents('s1', signal, '4');
    expect(requests.map((request) => request.headers.get('last-event-id'))).toEqual(['4', '4']);
    expect(new Set(requests.map(urlOf)).size).toBe(2);
  });

  it.each([
    [409, "Last-Event-ID 9 is not in this session's log"],
    [400, 'Last-Event-ID is not a sequence number'],
    [404, 'session s1 is not yours'],
  ])('a %i open rejects with its status and text', async (status, message) => {
    const { client } = clientAnswering(() => jsonResponse({ error: message }, status));
    await expect(client.streamSessionEvents('s1', signal, '9')).rejects.toMatchObject({
      status,
      message,
    });
  });

  it('an aborted signal ends the events with its reason', async () => {
    const controller = new AbortController();
    const { client } = clientAnswering(sse);
    const events = await client.streamSessionEvents('s1', controller.signal);
    const reason = new Error('left the page');
    controller.abort(reason);
    await expect(events.next()).rejects.toBe(reason);
  });
});

describe('workspace files', () => {
  const bytes = new Uint8Array([0, 255, 10]);
  const TAR = 'application/x-tar';

  it.each([
    [
      'a picked file',
      new File([bytes], 'a.txt', { type: 'text/plain' }),
      'application/octet-stream',
    ],
    ['a picked archive', new File([bytes], 'a.tar', { type: TAR }), 'application/octet-stream'],
    ['a tar of a directory', new Blob([bytes], { type: TAR }), TAR],
    ['an untyped blob', new Blob([bytes]), null],
  ])('putSessionFile sends %s byte for byte', async (_name, body, contentType) => {
    const put = { path: 'notes/a b#1', bytes: 3 };
    const { client, sent } = clientAnswering(() => jsonResponse({ data: put }));
    expect(await client.putSessionFile('s/1', 'notes/a b#1', body)).toEqual(put);
    const request = sent();
    expect(request.method).toBe('PUT');
    expect(urlOf(request)).toBe('/api/sessions/s%2F1/files/notes/a%20b%231');
    expect(request.headers.get('content-type')).toBe(contentType);
    expect(new Uint8Array(await request.arrayBuffer())).toEqual(bytes);
  });

  it('getSessionFile returns the bytes under the type the server names', async () => {
    const { client, sent } = clientAnswering(
      () => new Response(bytes, { headers: { 'content-type': TAR } }),
    );
    const blob = await client.getSessionFile('s1', 'notes/a');
    expect(blob.type).toBe(TAR);
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
    expect(urlOf(sent())).toBe('/api/sessions/s1/files/notes/a');
  });

  it('getSessionFile throws a missing path as the text of the server', async () => {
    const { client } = clientAnswering(() =>
      jsonResponse({ error: 'a.md is not in the workspace' }, 404),
    );
    await expect(client.getSessionFile('s1', 'a.md')).rejects.toMatchObject({
      status: 404,
      message: 'a.md is not in the workspace',
    });
  });

  it('listSessionDir asks for JSON, and an empty path is the root', async () => {
    const { client, sent } = clientAnswering(() => jsonResponse({ data: { entries: [] } }));
    expect(await client.listSessionDir('s1', '')).toEqual({ entries: [] });
    expect(urlOf(sent())).toBe('/api/sessions/s1/files/');
    expect(sent().headers.get('accept')).toBe('application/json');
  });
});

describe('uploadMedia', () => {
  it('posts one multipart file and parses the media it became', async () => {
    const media = { media_id: 'm-1', kind: 'document', mime: 'text/plain' };
    const { client, sent } = clientAnswering(() => jsonResponse({ data: media }));
    const file = new File(['hello'], 'note.txt', { type: 'text/plain' });
    expect(await client.uploadMedia(file)).toEqual(media);
    const request = sent();
    expect(request.method).toBe('POST');
    expect(urlOf(request)).toBe('/api/media');
    const parts = [...(await request.formData()).entries()];
    expect(parts).toHaveLength(1);
    const [name, part] = parts[0] ?? [];
    expect(name).toBe('file');
    expect(part).toBeInstanceOf(File);
    expect((part as File).name).toBe('note.txt');
  });
});
