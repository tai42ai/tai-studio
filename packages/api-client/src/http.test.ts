import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createApiClient } from './client';
import { makeTransport } from './client/transport';
import { ApiError, ApiSchemaError, ApiUnauthorizedError } from './errors';
import {
  type ApiConfig,
  apiDownload,
  apiRequest,
  apiStream,
  apiText,
  apiUpload,
  encodePathPart,
  encodeSegment,
} from './http';
import { servedConstants } from './schemas';

function textResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'content-type': 'text/plain' } });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** A 200 response whose body is a live ReadableStream carrying one SSE frame. */
function sseResponse(frameText: string): Response {
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(frameText));
        controller.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );
}

function config(fetchImpl: typeof fetch, token: string | null = 'k'): ApiConfig {
  return { getToken: () => token, fetch: fetchImpl };
}

describe('apiRequest', () => {
  it('unwraps the { data } envelope and validates it', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ data: ['a', 'b'] }));
    const out = await apiRequest(config(fetchImpl), '/api/tools', z.array(z.string()));
    expect(out).toEqual(['a', 'b']);
  });

  it('attaches the x-api-key header when a token exists', async () => {
    let captured: Record<string, string> = {};
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      captured = (init?.headers ?? {}) as Record<string, string>;
      return jsonResponse({ data: 1 });
    });
    await apiRequest(config(fetchImpl as unknown as typeof fetch), '/api/x', z.number());
    expect(captured['x-api-key']).toBe('k');
  });

  it('omits the auth header when unauthenticated', async () => {
    let captured: Record<string, string> = {};
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      captured = (init?.headers ?? {}) as Record<string, string>;
      return jsonResponse({ data: 1 });
    });
    await apiRequest(config(fetchImpl as unknown as typeof fetch, null), '/api/x', z.number());
    expect(captured['x-api-key']).toBeUndefined();
  });

  it('throws ApiUnauthorizedError on 401', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'nope' }, 401));
    await expect(apiRequest(config(fetchImpl), '/api/x', z.unknown())).rejects.toBeInstanceOf(
      ApiUnauthorizedError,
    );
  });

  it('calls onUnauthorized once when a 401 answers a request that carried the token', async () => {
    const onUnauthorized = vi.fn();
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'nope' }, 401));
    await expect(
      apiRequest({ ...config(fetchImpl), onUnauthorized }, '/api/x', z.unknown()),
    ).rejects.toBeInstanceOf(ApiUnauthorizedError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('rejects with the raise of an onUnauthorized that throws', async () => {
    const raised = new Error('the handler failed');
    const onUnauthorized = () => {
      throw raised;
    };
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'nope' }, 401));
    await expect(
      apiRequest({ ...config(fetchImpl), onUnauthorized }, '/api/x', z.unknown()),
    ).rejects.toBe(raised);
  });

  it('a 401 to a request that carried no token throws alone', async () => {
    const onUnauthorized = vi.fn();
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'nope' }, 401));
    await expect(
      apiRequest({ ...config(fetchImpl, null), onUnauthorized }, '/api/x', z.unknown()),
    ).rejects.toBeInstanceOf(ApiUnauthorizedError);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('a 401 to a request that carried an earlier token throws alone', async () => {
    const onUnauthorized = vi.fn();
    let token = 'earlier';
    const fetchImpl = vi.fn(async () => {
      token = 'current';
      return jsonResponse({ error: 'nope' }, 401);
    });
    await expect(
      apiRequest(
        { getToken: () => token, fetch: fetchImpl, onUnauthorized },
        '/api/x',
        z.unknown(),
      ),
    ).rejects.toBeInstanceOf(ApiUnauthorizedError);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('a 403 does not call onUnauthorized', async () => {
    const onUnauthorized = vi.fn();
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'forbidden' }, 403));
    await expect(
      apiRequest({ ...config(fetchImpl), onUnauthorized }, '/api/x', z.unknown()),
    ).rejects.toMatchObject({ name: 'ApiError', status: 403 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('throws ApiConflictError on 409 with the server message', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'already answered elsewhere' }, 409));
    await expect(apiRequest(config(fetchImpl), '/api/x', z.unknown())).rejects.toMatchObject({
      name: 'ApiConflictError',
      message: 'already answered elsewhere',
      code: undefined,
    });
  });

  it('captures the optional error `code` of a 409 onto ApiConflictError', async () => {
    const body = { error: 'a turn is running; close with force to stop it', code: 'close_refused' };
    const fetchImpl = vi.fn(async () => jsonResponse(body, 409));
    await expect(apiRequest(config(fetchImpl), '/api/x', z.unknown())).rejects.toMatchObject({
      name: 'ApiConflictError',
      message: body.error,
      code: 'close_refused',
      body,
    });
  });

  it('carries the machine-readable code of a 409', async () => {
    const body = { error: 'the schema narrows the stored one', code: 'state-schema-narrows' };
    const fetchImpl = vi.fn(async () => jsonResponse(body, 409));
    await expect(apiRequest(config(fetchImpl), '/api/x', z.unknown())).rejects.toMatchObject({
      name: 'ApiConflictError',
      code: 'state-schema-narrows',
      body,
    });
  });

  it('throws ApiError with the { error } message on other non-2xx', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'boom' }, 500));
    await expect(apiRequest(config(fetchImpl), '/api/x', z.unknown())).rejects.toMatchObject({
      name: 'ApiError',
      message: 'boom',
    });
  });

  it('captures the optional error `code` from the failure envelope onto ApiError', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: 'reads unavailable', code: 'monitoring-read-not-supported' }, 501),
    );
    await expect(apiRequest(config(fetchImpl), '/api/x', z.unknown())).rejects.toMatchObject({
      name: 'ApiError',
      message: 'reads unavailable',
      code: 'monitoring-read-not-supported',
    });
  });

  it('carries the response `Retry-After` delay onto ApiError', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: 'config is reloading', reloading: true }), {
          status: 503,
          headers: { 'content-type': 'application/json', 'Retry-After': '5' },
        }),
    );
    await expect(apiRequest(config(fetchImpl), '/api/x', z.unknown())).rejects.toMatchObject({
      name: 'ApiError',
      status: 503,
      retryAfterSeconds: 5,
    });
  });

  it('leaves ApiError.retryAfterSeconds undefined when the response names no delay', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'boom' }, 500));
    const caught = await apiRequest(config(fetchImpl), '/api/x', z.unknown()).catch(
      (e: unknown) => e,
    );
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).retryAfterSeconds).toBeUndefined();
  });

  it('leaves ApiError.code undefined when the envelope carries no code', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'boom' }, 500));
    const caught = await apiRequest(config(fetchImpl), '/api/x', z.unknown()).catch(
      (e: unknown) => e,
    );
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).code).toBeUndefined();
  });

  it('throws ApiSchemaError when the payload fails its zod schema', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ data: { wrong: true } }));
    await expect(
      apiRequest(config(fetchImpl), '/api/x', z.array(z.string())),
    ).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('throws ApiSchemaError when the body is not a { data } envelope', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ notData: 1 }));
    await expect(apiRequest(config(fetchImpl), '/api/x', z.unknown())).rejects.toBeInstanceOf(
      ApiSchemaError,
    );
  });
});

describe('apiText', () => {
  it('returns the raw body verbatim (no envelope, no zod)', async () => {
    const fetchImpl = vi.fn(async () => textResponse('OK'));
    const out = await apiText(config(fetchImpl), '/health');
    expect(out).toBe('OK');
  });

  it('throws ApiUnauthorizedError on 401', async () => {
    const fetchImpl = vi.fn(async () => textResponse('', 401));
    await expect(apiText(config(fetchImpl), '/health')).rejects.toBeInstanceOf(
      ApiUnauthorizedError,
    );
  });

  it('throws ApiError on other non-2xx', async () => {
    const fetchImpl = vi.fn(async () => textResponse('nope', 503));
    await expect(apiText(config(fetchImpl), '/health')).rejects.toBeInstanceOf(ApiError);
  });

  it('the client exposes getHealth over apiText', async () => {
    const fetchImpl = vi.fn(async () => textResponse('OK'));
    const client = createApiClient(config(fetchImpl));
    expect(await client.getHealth()).toBe('OK');
  });
});

/** A fetch that records each call as the `Request` the platform builds from it, so a test
 *  reads the content type `fetch` derives from the body and not only the headers passed. */
function recordingFetch(respond: () => Response) {
  const requests: Request[] = [];
  const fetchImpl = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    const path = url instanceof Request ? url.url : url;
    requests.push(new Request(new URL(path, 'http://host.test'), init));
    return Promise.resolve(respond());
  });
  return { fetchImpl, requests };
}

function only(requests: Request[]): Request {
  const [request, ...rest] = requests;
  if (!request || rest.length > 0)
    throw new Error(`expected one request, got ${String(requests.length)}`);
  return request;
}

/** The refusals every sender throws typed: the response and the error it stands for. */
const REFUSALS = [
  { status: 401, name: 'ApiUnauthorizedError', body: { error: 'nope' }, fields: {} },
  {
    status: 409,
    name: 'ApiConflictError',
    body: { error: 'the session is closed', code: 'session_closed' },
    fields: { message: 'the session is closed', code: 'session_closed' },
  },
  {
    status: 413,
    name: 'ApiError',
    body: { error: 'the file exceeds the bound' },
    fields: { message: 'the file exceeds the bound', status: 413 },
  },
] as const;

describe('RequestOptions.accept', () => {
  const senders = {
    apiRequest: (c: ApiConfig, accept?: string) => apiRequest(c, '/api/x', z.number(), { accept }),
    apiText: (c: ApiConfig, accept?: string) => apiText(c, '/api/x', { accept }),
    apiDownload: (c: ApiConfig, accept?: string) => apiDownload(c, '/api/x', { accept }),
    apiUpload: (c: ApiConfig, accept?: string) =>
      apiUpload(c, '/api/x', z.number(), new FormData(), { accept }),
  };

  it.each(Object.entries(senders))('%s sends it, and no header without it', async (_name, send) => {
    const { fetchImpl, requests } = recordingFetch(() => jsonResponse({ data: 1 }));
    await send(config(fetchImpl), 'application/json');
    await send(config(fetchImpl));
    expect(requests.map((request) => request.headers.get('accept'))).toEqual([
      'application/json',
      null,
    ]);
  });

  it.each(REFUSALS)('throws a $status answer as $name', async ({ status, name, body, fields }) => {
    const { fetchImpl } = recordingFetch(() => jsonResponse(body, status));
    await expect(
      apiRequest(config(fetchImpl), '/api/x', z.unknown(), { accept: 'application/json' }),
    ).rejects.toMatchObject({ name, ...fields });
  });
});

describe('a raw Blob body', () => {
  const bytes = new Uint8Array([0, 255, 10]);

  it.each([
    ['application/x-tar', 'application/x-tar'],
    ['', null],
  ])('of type %j is sent byte for byte with the content type %j', async (type, contentType) => {
    const { fetchImpl, requests } = recordingFetch(() => jsonResponse({ data: 3 }));
    const out = await apiRequest(config(fetchImpl), '/api/x', z.number(), {
      method: 'PUT',
      body: new Blob([bytes], { type }),
    });
    expect(out).toBe(3);
    const request = only(requests);
    expect(request.method).toBe('PUT');
    expect(request.headers.get('content-type')).toBe(contentType);
    expect(request.headers.get('x-api-key')).toBe('k');
    expect(new Uint8Array(await request.arrayBuffer())).toEqual(bytes);
  });

  it.each(REFUSALS)('throws a $status answer as $name', async ({ status, name, body, fields }) => {
    const { fetchImpl } = recordingFetch(() => jsonResponse(body, status));
    await expect(
      apiRequest(config(fetchImpl), '/api/x', z.unknown(), {
        method: 'PUT',
        body: new Blob([bytes]),
      }),
    ).rejects.toMatchObject({ name, ...fields });
  });
});

describe('apiDownload', () => {
  it('sends a JSON body with its content type, and neither without a body', async () => {
    const { fetchImpl, requests } = recordingFetch(() => textResponse('document'));
    const blob = await apiDownload(config(fetchImpl), '/api/x', {
      method: 'POST',
      body: { sections: ['a'] },
    });
    await apiDownload(config(fetchImpl), '/api/x');
    expect(await blob.text()).toBe('document');
    expect(requests.map((request) => request.headers.get('content-type'))).toEqual([
      'application/json',
      null,
    ]);
    expect(await requests[0]?.json()).toEqual({ sections: ['a'] });
  });
});

describe('apiUpload', () => {
  function form(): FormData {
    const out = new FormData();
    out.append('file', new File(['hello'], 'note.txt', { type: 'text/plain' }));
    return out;
  }

  it('posts the file as multipart, with the auth header and no JSON content type', async () => {
    const { fetchImpl, requests } = recordingFetch(() => jsonResponse({ data: { id: 'm1' } }));
    const schema = z.object({ id: z.string() });
    const out = await makeTransport(config(fetchImpl)).upload('/api/x', schema, form());
    expect(out).toEqual({ id: 'm1' });
    const request = only(requests);
    expect(request.method).toBe('POST');
    expect(request.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/);
    expect(request.headers.get('x-api-key')).toBe('k');
    const file = (await request.formData()).get('file') as File;
    expect(file.name).toBe('note.txt');
    expect(file.type).toBe('text/plain');
    expect(await file.text()).toBe('hello');
  });

  it('refuses an answer that misses its schema', async () => {
    const { fetchImpl } = recordingFetch(() => jsonResponse({ data: { id: 1 } }));
    await expect(
      apiUpload(config(fetchImpl), '/api/x', z.object({ id: z.string() }), form()),
    ).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it.each(REFUSALS)('throws a $status answer as $name', async ({ status, name, body, fields }) => {
    const { fetchImpl } = recordingFetch(() => jsonResponse(body, status));
    await expect(apiUpload(config(fetchImpl), '/api/x', z.unknown(), form())).rejects.toMatchObject(
      { name, ...fields },
    );
  });

  it('hands its signal to the fetch', async () => {
    const controller = new AbortController();
    controller.abort();
    const { fetchImpl, requests } = recordingFetch(() => jsonResponse({ data: 1 }));
    await apiUpload(config(fetchImpl), '/api/x', z.number(), form(), {
      signal: controller.signal,
    });
    expect(only(requests).signal.aborted).toBe(true);
  });

  it('propagates what the config callbacks throw', async () => {
    const refused = new Error('the key store is locked');
    const getToken = () => {
      throw refused;
    };
    const { fetchImpl } = recordingFetch(() => jsonResponse({ data: 1 }));
    await expect(
      apiUpload({ getToken, fetch: fetchImpl }, '/api/x', z.number(), form()),
    ).rejects.toBe(refused);
    expect(fetchImpl).not.toHaveBeenCalled();

    const offline = new TypeError('fetch failed');
    const failingFetch = vi.fn(() => Promise.reject(offline));
    await expect(apiUpload(config(failingFetch), '/api/x', z.number(), form())).rejects.toBe(
      offline,
    );
  });
});

describe('createApiClient', () => {
  it('carries the constants the contract serves beside its base url', () => {
    const client = createApiClient(config(vi.fn()));
    expect(client.constants).toBe(servedConstants);
  });

  it('runs a tool via POST and returns the run answer', async () => {
    const fetchImpl = vi.fn(async (_url, init) => {
      expect((init as RequestInit).method).toBe('POST');
      return jsonResponse({ data: { kind: 'result', result: { ok: 1 } } });
    });
    const client = createApiClient(config(fetchImpl));
    const result = await client.runTool({ tool: 'echo', kwargs: { x: 1 } });
    expect(result).toEqual({ kind: 'result', result: { ok: 1 } });
  });

  it('refuses a run answer of an unknown kind', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ data: { kind: 'maybe' } }));
    const client = createApiClient(config(fetchImpl));
    await expect(client.runTool({ tool: 'echo' })).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('maps the SPA tool/kwargs args onto the { tool_name, arguments } wire body', async () => {
    let capturedUrl = '';
    let capturedBody: unknown;
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      expect(init?.method).toBe('POST');
      capturedBody = JSON.parse(init?.body as string);
      return jsonResponse({ data: { kind: 'result', result: { ok: 1 } } });
    });
    const client = createApiClient(config(fetchImpl as unknown as typeof fetch));
    await client.runTool({ tool: 'echo', kwargs: { x: 1 } });
    expect(capturedUrl).toContain('/api/run-tool');
    expect(capturedBody).toEqual({ tool_name: 'echo', arguments: { x: 1 } });
  });

  it('defaults the wire arguments to {} when kwargs is omitted', async () => {
    let capturedBody: unknown;
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      capturedBody = JSON.parse(init?.body as string);
      return jsonResponse({ data: { kind: 'result', result: { ok: 1 } } });
    });
    const client = createApiClient(config(fetchImpl as unknown as typeof fetch));
    await client.runTool({ tool: 'echo' });
    expect(capturedBody).toEqual({ tool_name: 'echo', arguments: {} });
  });

  it('carries the subject in the wire body when given, and omits it otherwise', async () => {
    let capturedBody: Record<string, unknown> = {};
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      capturedBody = JSON.parse(init?.body as string) as Record<string, unknown>;
      return jsonResponse({ data: { kind: 'result', result: { ok: 1 } } });
    });
    const client = createApiClient(config(fetchImpl as unknown as typeof fetch));

    await client.runTool({
      tool: 'echo',
      subject: { target_kind: 'agent', target_name: 'assistant', kind: 'person', key: 'a-42' },
    });
    expect(capturedBody).toEqual({
      tool_name: 'echo',
      arguments: {},
      subject: { target_kind: 'agent', target_name: 'assistant', kind: 'person', key: 'a-42' },
    });

    await client.runTool({ tool: 'echo' });
    expect(capturedBody).not.toHaveProperty('subject');
  });

  it('validates the oauth/complete discriminated union', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: {
          kind: 'success',
          connection_id: 'c',
          return_url: '/x',
          fanout: { mode: 'local-only', note: 'only this worker reloaded' },
        },
      }),
    );
    const client = createApiClient(config(fetchImpl));
    const out = await client.completeOAuth('state', 'code');
    expect(out.kind).toBe('success');
  });

  it('lists hooks and applies default kwargs, without a topic query', async () => {
    let capturedUrl = '';
    const fetchImpl = vi.fn(async (url: string) => {
      capturedUrl = url;
      return jsonResponse({
        data: {
          items: [
            {
              name: 'h',
              topic: 't',
              target_kind: 'tool',
              target_name: 'notify',
              owner: 'alice',
              runs_as: 'svc-notify',
              runs_as_fingerprint: 'fp-notify',
            },
          ],
          total: 1,
          trigger_auth: { t: 'public' },
          topic_verifiers: {},
        },
      });
    });
    const client = createApiClient(config(fetchImpl as unknown as typeof fetch));
    const out = await client.listHooks();
    expect(capturedUrl).toContain('/api/hooks');
    expect(capturedUrl).not.toContain('topic=');
    // Optional fields default. The door is a top-level map.
    expect(out.items[0]).toMatchObject({
      name: 'h',
      tool_kwargs: {},
      condition: null,
      start_expr: null,
      runs_as: 'svc-notify',
    });
    expect(out.trigger_auth).toEqual({ t: 'public' });
  });

  it('encodes the topic filter as a query param', async () => {
    let capturedUrl = '';
    const fetchImpl = vi.fn(async (url: string) => {
      capturedUrl = url;
      return jsonResponse({ data: { items: [], total: 0, trigger_auth: {}, topic_verifiers: {} } });
    });
    const client = createApiClient(config(fetchImpl as unknown as typeof fetch));
    await client.listHooks('events');
    expect(capturedUrl).toContain('topic=events');
  });

  it('registers a hook via POST with the params as the body', async () => {
    let capturedBody: unknown;
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.method).toBe('POST');
      capturedBody = JSON.parse(init?.body as string);
      return jsonResponse({ data: { registered: true, name: 'h' } });
    });
    const client = createApiClient(config(fetchImpl as unknown as typeof fetch));
    const out = await client.registerHook({
      name: 'h',
      topic: 't',
      target_kind: 'tool',
      target_name: 'notify',
      runs_as: 'svc-notify',
      tool_kwargs: { to: '#ops' },
      subject: null,
      condition: null,
      start_expr: null,
      state_binding: null,
    });
    expect(out).toEqual({ registered: true, name: 'h' });
    expect(capturedBody).toMatchObject({
      name: 'h',
      target_kind: 'tool',
      target_name: 'notify',
      runs_as: 'svc-notify',
    });
  });

  it('unregisters a hook via DELETE on the name-scoped path', async () => {
    let capturedUrl = '';
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      expect(init?.method).toBe('DELETE');
      return jsonResponse({ data: { removed: true, name: 'a b' } });
    });
    const client = createApiClient(config(fetchImpl as unknown as typeof fetch));
    const out = await client.unregisterHook('a b');
    expect(capturedUrl).toContain('/api/hooks/a%20b');
    expect(out).toEqual({ removed: true, name: 'a b' });
  });

  it('opens the interactions stream with the SSE accept + auth headers', async () => {
    let capturedUrl = '';
    let captured: Record<string, string> = {};
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      captured = (init?.headers ?? {}) as Record<string, string>;
      return sseResponse('event: interaction.add\ndata: {"interaction_id":"x"}\n\n');
    });
    const client = createApiClient(config(fetchImpl as unknown as typeof fetch));
    await client.streamInteractions();
    expect(capturedUrl).toContain('/api/interactions/stream');
    expect(captured.accept).toBe('text/event-stream');
    expect(captured['x-api-key']).toBe('k');
  });

  it('gives every stream open a DISTINCT url so concurrent opens are never coalesced', async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(url);
      return sseResponse('event: interaction.add\ndata: {"interaction_id":"x"}\n\n');
    });
    const client = createApiClient(config(fetchImpl as unknown as typeof fetch));
    // Two concurrent opens (the always-mounted badge + the inbox page) must not
    // share a URL: engines coalesce identical concurrent fetches onto one endless
    // SSE connection, blocking the second forever.
    await Promise.all([client.streamInteractions(), client.streamInteractions()]);
    expect(urls).toHaveLength(2);
    expect(urls[0]).not.toBe(urls[1]);
    for (const url of urls) expect(url).toContain('/api/interactions/stream?');
  });

  it('omits the auth header on the stream when unauthenticated', async () => {
    let captured: Record<string, string> = {};
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      captured = (init?.headers ?? {}) as Record<string, string>;
      return sseResponse('event: interaction.add\ndata: {"interaction_id":"x"}\n\n');
    });
    const client = createApiClient(config(fetchImpl as unknown as typeof fetch, null));
    await client.streamInteractions();
    expect(captured['x-api-key']).toBeUndefined();
  });

  it('throws ApiUnauthorizedError and calls onUnauthorized when the stream opens with 401', async () => {
    const onUnauthorized = vi.fn();
    const fetchImpl = vi.fn(async () => textResponse('', 401));
    const client = createApiClient({ ...config(fetchImpl), onUnauthorized });
    await expect(client.streamInteractions()).rejects.toBeInstanceOf(ApiUnauthorizedError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('throws ApiError when the stream opens with a non-ok status', async () => {
    const fetchImpl = vi.fn(async () => textResponse('nope', 500));
    const client = createApiClient(config(fetchImpl));
    await expect(client.streamInteractions()).rejects.toBeInstanceOf(ApiError);
  });

  it('surfaces the 501 error envelope (message + code) verbatim on a non-ok stream open', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        {
          error: 'the interactions store is not configured: set INTERACTIONS_REDIS_URL',
          code: 'interactions-not-configured',
        },
        501,
      ),
    );
    const client = createApiClient(config(fetchImpl));
    const err = await client.streamInteractions().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe(
      'the interactions store is not configured: set INTERACTIONS_REDIS_URL',
    );
    expect((err as ApiError).status).toBe(501);
    expect((err as ApiError).code).toBe('interactions-not-configured');
  });

  it('falls back to the status text when a non-ok stream open has a non-JSON body', async () => {
    const fetchImpl = vi.fn(async () => textResponse('nope', 502));
    const client = createApiClient(config(fetchImpl));
    const err = await client.streamInteractions().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(502);
    expect((err as ApiError).code).toBeUndefined();
  });

  it('returns an iterator of parsed events for a 200 SSE body', async () => {
    const fetchImpl = vi.fn(async () =>
      sseResponse(
        'id: 1-0\nevent: interaction.answered\ndata: {"interaction_id":"q1","group_id":"g1"}\n\n' +
          'id: 2-0\nevent: interaction.answered\ndata: {}\n\n',
      ),
    );
    const client = createApiClient(config(fetchImpl));
    const frames = await client.streamInteractions();
    const collected = [];
    for await (const frame of frames) collected.push(frame);
    expect(collected).toEqual([
      {
        known: true,
        id: '1-0',
        event: { event: 'interaction.answered', data: { interaction_id: 'q1', group_id: 'g1' } },
      },
      {
        known: false,
        id: '2-0',
        raw: { event: 'interaction.answered', data: '{}', id: '2-0' },
      },
    ]);
  });
});

describe('baseUrl prefixing', () => {
  it('prefixes every request path with a non-root baseUrl', async () => {
    let capturedUrl = '';
    const fetchImpl = vi.fn(async (url: string) => {
      capturedUrl = url;
      return jsonResponse({ data: ['echo'] });
    });
    const client = createApiClient({
      getToken: () => 'k',
      baseUrl: 'https://api.example.test',
      fetch: fetchImpl as unknown as typeof fetch,
    });
    await client.listTools();
    expect(capturedUrl).toBe('https://api.example.test/api/tools');
  });

  it('prefixes a query-bearing request under a non-root baseUrl', async () => {
    let capturedUrl = '';
    const fetchImpl = vi.fn(async (url: string) => {
      capturedUrl = url;
      return jsonResponse({ data: { items: [], total: 0, trigger_auth: {}, topic_verifiers: {} } });
    });
    const client = createApiClient({
      getToken: () => 'k',
      baseUrl: 'https://api.example.test',
      fetch: fetchImpl as unknown as typeof fetch,
    });
    await client.listHooks('events');
    expect(capturedUrl).toBe('https://api.example.test/api/hooks?topic=events');
  });
});

describe('network errors propagate loudly', () => {
  it('propagates a fetch rejection from a unary method (never swallowed or mislabeled)', async () => {
    const fetchImpl = vi.fn(() => Promise.reject(new TypeError('fetch failed')));
    const client = createApiClient(config(fetchImpl));
    // http.ts does not wrap a transport-layer failure — the typed rejection
    // propagates verbatim so the caller sees the real network error.
    await expect(client.listTools()).rejects.toBeInstanceOf(TypeError);
    await expect(client.listTools()).rejects.toThrow('fetch failed');
  });

  it('propagates a fetch rejection from opening the interactions stream', async () => {
    const fetchImpl = vi.fn(() => Promise.reject(new TypeError('fetch failed')));
    const client = createApiClient(config(fetchImpl));
    await expect(client.streamInteractions()).rejects.toThrow('fetch failed');
  });
});

describe('stream cancellation (AbortSignal)', () => {
  it('terminates streamInteractions with an AbortError when the signal aborts mid-stream', async () => {
    const controller = new AbortController();
    // One frame is buffered, then the body stays open (the pull never settles) so
    // the only way the iterator ends is the loop's abort guard.
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              c.enqueue(new TextEncoder().encode('data: {"interaction_id":"x"}\n\n'));
            },
            pull() {
              return new Promise<void>(() => {
                /* never settles; only the caller's abort ends the stream */
              });
            },
          }),
          { status: 200, headers: { 'content-type': 'text/event-stream' } },
        ),
    );
    const client = createApiClient(config(fetchImpl));
    const frames = await client.streamInteractions(controller.signal);
    const iter = frames[Symbol.asyncIterator]();
    const first = await iter.next();
    expect(first.value).toEqual({
      known: false,
      raw: { event: 'message', data: '{"interaction_id":"x"}' },
    });
    controller.abort();
    // A cancelled stream must raise a typed AbortError, never end silently.
    await expect(iter.next()).rejects.toMatchObject({ name: 'AbortError' });
  });
});

// A representative endpoint asserting ApiError surfaces for a drifted response.
describe('contract drift', () => {
  it('surfaces a drifted connectors response as ApiSchemaError', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ data: [{ id: 'x' }] })); // missing required fields
    const client = createApiClient(config(fetchImpl));
    await expect(client.listConnectors()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('surfaces a drifted hook list (missing total) as ApiSchemaError', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ data: { items: [] } }));
    const client = createApiClient(config(fetchImpl));
    await expect(client.listHooks()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('encodePathPart (one part of a path parameter)', () => {
  it('keeps an empty part and percent-encodes the rest', () => {
    expect(encodePathPart('')).toBe('');
    expect(encodePathPart('a b')).toBe('a%20b');
  });

  it('throws on a `.` or `..` part', () => {
    expect(() => encodePathPart('.')).toThrow("must not be '.' or '..'");
    expect(() => encodePathPart('..')).toThrow("must not be '.' or '..'");
  });
});

describe('encodeSegment (single-segment id guard)', () => {
  it('rejects an empty, dot, dot-dot, or absolute id LOUDLY', () => {
    const rule = /path segment must not be/;
    expect(() => encodeSegment('')).toThrow(rule);
    expect(() => encodeSegment('.')).toThrow(rule);
    expect(() => encodeSegment('..')).toThrow(rule);
    expect(() => encodeSegment('/etc/passwd')).toThrow(rule);
  });

  it('percent-encodes a legit id, keeping any interior slash inside one segment', () => {
    expect(encodeSegment('paris weather')).toBe('paris%20weather');
    // `encodeURIComponent` escapes an interior `/`, so the value stays a single
    // segment rather than splitting into a nested path.
    expect(encodeSegment('a/b')).toBe('a%2Fb');
    expect(encodeSegment('plain')).toBe('plain');
  });

  it('encodes a numeric id to its digits (a version can never be unsafe)', () => {
    expect(encodeSegment(2)).toBe('2');
    expect(encodeSegment(0)).toBe('0');
  });
});

describe('apiStream', () => {
  const sse = () =>
    new Response('id: 4\nevent: a\ndata: 1\n\nevent: b\ndata: 2\n\n', {
      headers: { 'content-type': 'text/event-stream' },
    });

  it('yields the frames of an open sent with the auth header and no cursor', async () => {
    const { fetchImpl, requests } = recordingFetch(sse);
    const frames = [];
    for await (const frame of await apiStream(config(fetchImpl), '/api/x')) frames.push(frame);
    expect(frames).toEqual([
      { id: '4', event: 'a', data: '1' },
      { event: 'b', data: '2' },
    ]);
    const { headers } = only(requests);
    expect(headers.get('accept')).toBe('text/event-stream');
    expect(headers.get('x-api-key')).toBe('k');
    expect(headers.get('content-type')).toBeNull();
    expect(headers.get('last-event-id')).toBeNull();
  });

  it('sends the cursor as Last-Event-ID, and a distinct URL on every open', async () => {
    const { fetchImpl, requests } = recordingFetch(sse);
    await apiStream(config(fetchImpl), '/api/x', { lastEventId: '4' });
    await apiStream(config(fetchImpl), '/api/x', { lastEventId: '4' });
    expect(requests.map((request) => request.headers.get('last-event-id'))).toEqual(['4', '4']);
    expect(new Set(requests.map((request) => request.url)).size).toBe(2);
  });

  it.each(REFUSALS)('throws a $status open as $name', async ({ status, name, body, fields }) => {
    const { fetchImpl } = recordingFetch(() => jsonResponse(body, status));
    await expect(apiStream(config(fetchImpl), '/api/x')).rejects.toMatchObject({ name, ...fields });
  });

  it('carries the delay a refused open names', async () => {
    const { fetchImpl } = recordingFetch(
      () =>
        new Response(JSON.stringify({ error: 'reloading' }), {
          status: 503,
          headers: { 'Retry-After': '2' },
        }),
    );
    await expect(apiStream(config(fetchImpl), '/api/x')).rejects.toMatchObject({
      status: 503,
      retryAfterSeconds: 2,
    });
  });

  it('rejects with what the fetch raised', async () => {
    const raised = new TypeError('network down');
    const fetchImpl = vi.fn(() => Promise.reject(raised));
    await expect(apiStream(config(fetchImpl), '/api/x')).rejects.toBe(raised);
  });
});
