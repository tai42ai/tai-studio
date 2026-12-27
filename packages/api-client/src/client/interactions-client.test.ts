/**
 * Transport-level tests for the interactions client methods:
 * `listInteractions` — URL + page-window query params (`cursor`/`page_size`) and the
 * `{ data }` envelope unwrap; `answerInteraction` — URL (+ id encoding), HTTP
 * method, each request body, the envelope unwrap, and the two loud failure
 * mappings the answer door emits: a 409 (already answered elsewhere →
 * `ApiConflictError`) and a 404 (the interaction expired → `ApiError`); and
 * `cancelInteraction` — the bodyless POST to the cancel door (+ id encoding), the
 * envelope unwrap, and the same 409 (already answered → `ApiConflictError`) / 404
 * (unknown → `ApiError`) mappings; and `streamInteractions` — a refused resume cursor's
 * typed error, and the cursor sent as a header. A fake `fetch` records each request.
 */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiConflictError, ApiError, ApiSchemaError } from '../index';
import { createApiClient } from './index';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface Captured {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

function urlString(url: RequestInfo | URL): string {
  if (typeof url === 'string') return url;
  if (url instanceof URL) return url.href;
  return url.url;
}

function harness(responder: () => Response) {
  const captured: Captured[] = [];
  const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    captured.push({
      url: urlString(url),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    return responder();
  });
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  return { client: createApiClient(config), captured };
}

describe('interactions client transport', () => {
  it('listInteractions GETs the page after a cursor and unwraps the envelope', async () => {
    const window = {
      items: [],
      total: 0,
      page_size: 50,
      next_cursor: null,
      truncated: false,
      unreadable: [],
    };
    const { client, captured } = harness(() => jsonResponse({ data: window }));
    const out = await client.listInteractions('c1', 50);
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/interactions?cursor=c1&page_size=50');
    expect(out).toEqual(window);
  });

  it('listInteractions sends no cursor for the first page', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: { items: [], total: 0, page_size: 50, next_cursor: null, truncated: false },
      }),
    );
    await client.listInteractions(undefined, 50);
    expect(captured[0]?.url).toBe('/api/interactions?page_size=50');
  });

  it('answerInteraction POSTs { answer } to the id-encoded answer route', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { interaction_id: 'q 1', status: 'answered' } }),
    );
    const out = await client.answerInteraction('q 1', { answer: { choice: 'yes' } });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/interactions/q%201/answer');
    expect(captured[0]?.body).toEqual({ answer: { choice: 'yes' } });
    expect(out).toEqual({ interaction_id: 'q 1', status: 'answered' });
  });

  it('answerInteraction POSTs a typed reply as { answer_text }', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { interaction_id: 'q1', status: 'answered' } }),
    );
    await client.answerInteraction('q1', { answer_text: 'the second one' });
    expect(captured[0]?.body).toEqual({ answer_text: 'the second one' });
  });

  it('reactInteraction POSTs { event, values } to the id-encoded react route and returns the reply update', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          interaction_id: 'q 1',
          update: { values: { seats: 3 }, display: { total: '$30' } },
        },
      }),
    );
    const out = await client.reactInteraction(
      'q 1',
      { kind: 'field_changed', field: 'plan' },
      { plan: 'pro' },
    );
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/interactions/q%201/react');
    expect(captured[0]?.body).toEqual({
      event: { kind: 'field_changed', field: 'plan' },
      values: { plan: 'pro' },
    });
    // The update parses with the empty defaults for the parts the reaction did not return.
    expect(out).toEqual({
      values: { seats: 3 },
      options: {},
      errors: {},
      display: { total: '$30' },
    });
  });

  it('reactInteraction accepts a text, number, true/false or null display slot value', async () => {
    const display = { a: 'twelve', b: 12.5, c: false, d: null };
    const { client } = harness(() =>
      jsonResponse({ data: { interaction_id: 'q', update: { display } } }),
    );
    const out = await client.reactInteraction('q', { kind: 'submitted' }, {});
    expect(out.display).toEqual(display);
  });

  it.each([[{ amount: 12 }], [[12, 13]]])(
    'reactInteraction throws ApiSchemaError LOUDLY on a %j display slot value',
    async (value) => {
      const { client } = harness(() =>
        jsonResponse({ data: { interaction_id: 'q', update: { display: { total: value } } } }),
      );
      await expect(client.reactInteraction('q', { kind: 'submitted' }, {})).rejects.toBeInstanceOf(
        ApiSchemaError,
      );
    },
  );

  it('reactInteraction rejects an unsafe interaction id before any request', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: {} }));
    expect(() => client.reactInteraction('..', { kind: 'submitted' }, {})).toThrow();
    expect(captured).toHaveLength(0);
  });

  it('maps a 409 (already answered elsewhere) to ApiConflictError with the server message', async () => {
    const { client } = harness(() => jsonResponse({ error: 'interaction already answered' }, 409));
    const err = await client.answerInteraction('q1', { answer: 'yes' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiConflictError);
    expect((err as ApiConflictError).message).toBe('interaction already answered');
  });

  it('maps a 404 (interaction expired / unknown) to a LOUD ApiError', async () => {
    const { client } = harness(() => jsonResponse({ error: "interaction 'q1' not found" }, 404));
    await expect(client.answerInteraction('q1', { answer: 'yes' })).rejects.toBeInstanceOf(
      ApiError,
    );
  });

  // A `.`/`..`/absolute/empty interaction id would be collapsed by the browser URL
  // parser and silently retarget the request, so the id→path encoder rejects it at
  // the client boundary before any request leaves.
  it('rejects an unsafe interaction id before any request, still encodes a legit one', async () => {
    const rule = /path segment must not be/;
    const { client, captured } = harness(() =>
      jsonResponse({ data: { interaction_id: 'q 1', status: 'answered' } }),
    );
    expect(() => client.answerInteraction('..', { answer: 'yes' })).toThrow(rule);
    expect(() => client.answerInteraction('.', { answer: 'yes' })).toThrow(rule);
    expect(() => client.answerInteraction('', { answer: 'yes' })).toThrow(rule);
    expect(captured).toHaveLength(0);
    await client.answerInteraction('q 1', { answer: { choice: 'yes' } });
    expect(captured[0]?.url).toBe('/api/interactions/q%201/answer');
  });

  it.each([400, 409])(
    'streamInteractions throws a refused cursor (%i) with its status, code and message',
    async (status) => {
      const { client } = harness(() =>
        jsonResponse({ error: 'the cursor is refused', code: 'interactions-resume' }, status),
      );
      const err = await client.streamInteractions(undefined, '1-0').catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect(err).toMatchObject({
        status,
        code: 'interactions-resume',
        message: 'the cursor is refused',
      });
      expect(err).toHaveProperty('body', {
        error: 'the cursor is refused',
        code: 'interactions-resume',
      });
    },
  );

  it('streamInteractions sends the cursor as the Last-Event-ID header alone, none on a first open', async () => {
    const { client, captured } = harness(() => new Response(''));
    await client.streamInteractions(undefined, '1-0');
    await client.streamInteractions();
    expect(captured.map((sent) => sent.headers.get('last-event-id'))).toEqual(['1-0', null]);
    for (const { url } of captured) expect(url).toMatch(/^\/api\/interactions\/stream\?_=\w+$/);
  });

  it('cancelInteraction POSTs bodyless to the id-encoded cancel route and unwraps the envelope', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { interaction_id: 'q 1', status: 'cancelled' } }),
    );
    const out = await client.cancelInteraction('q 1');
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/interactions/q%201/cancel');
    // Cancel withdraws a pending ask; it carries no request body.
    expect(captured[0]?.body).toBeUndefined();
    expect(out).toEqual({ interaction_id: 'q 1', status: 'cancelled' });
  });

  it('cancelInteraction maps a 409 (already answered, no longer cancellable) to ApiConflictError', async () => {
    const { client } = harness(() => jsonResponse({ error: 'interaction already answered' }, 409));
    const err = await client.cancelInteraction('q1').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiConflictError);
    expect((err as ApiConflictError).message).toBe('interaction already answered');
  });

  it('cancelInteraction maps a 404 (unknown / already gone) to a LOUD ApiError', async () => {
    const { client } = harness(() => jsonResponse({ error: "interaction 'q1' not found" }, 404));
    await expect(client.cancelInteraction('q1')).rejects.toBeInstanceOf(ApiError);
  });

  it('cancelInteraction rejects an unsafe interaction id before any request', async () => {
    const rule = /path segment must not be/;
    const { client, captured } = harness(() =>
      jsonResponse({ data: { interaction_id: 'q1', status: 'cancelled' } }),
    );
    expect(() => client.cancelInteraction('..')).toThrow(rule);
    expect(() => client.cancelInteraction('.')).toThrow(rule);
    expect(() => client.cancelInteraction('')).toThrow(rule);
    expect(captured).toHaveLength(0);
  });
});
