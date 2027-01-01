/**
 * Transport-level tests for the conversation-monitor read methods: URL/method
 * building (including the `thread_id` carried as a QUERY value, encoded once),
 * the paging + order query string, the `{ data }` envelope unwrap, the
 * owner-vs-caller record projections, and a LOUD `ApiSchemaError` on a drifting
 * response. A fake `fetch` records each request and returns a canned body.
 */
import { describe, expect, it, vi } from 'vitest';

import { type ApiConfig, ApiSchemaError } from '../index';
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
  body: unknown;
}

function urlString(url: RequestInfo | URL): string {
  if (typeof url === 'string') return url;
  if (url instanceof URL) return url.href;
  return url.url;
}

function harness(responder: () => Response) {
  const captured: Captured[] = [];
  const fetchImpl = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    const rawBody = typeof init?.body === 'string' ? init.body : undefined;
    captured.push({
      url: urlString(url),
      method: init?.method ?? 'GET',
      body: rawBody === undefined ? undefined : JSON.parse(rawBody),
    });
    return Promise.resolve(responder());
  });
  const config: ApiConfig = { getToken: () => 'k', fetch: fetchImpl };
  return { client: createApiClient(config), captured };
}

const route = {
  route_name: 'chat',
  door: 'channel:whatsapp',
  owner: 'alice',
  target_kind: 'agent',
  target_name: 'assistant',
  start_expr: null,
  reply_expr: null,
  runs_as: 'svc-chat',
  our_identity: '+15550000000',
  callback_url: null,
  runs_as_fingerprint: 'fp-1',
};

const thread = {
  thread_id: 'svc-chat/+15551234567',
  client_address: '+15551234567',
  last_activity_at: 1_800_000_000.5,
  message_count: 3,
  last_delivery_status: 'delivered',
};

/** The CALLER-scoped projection: the allow-listed fields and nothing more. */
const callerRecord = {
  message_id: 'm1',
  route_name: 'chat',
  door: 'channel',
  thread_id: 'svc-chat/+15551234567',
  client_address: '+15551234567',
  caller_principal: null,
  inbound_text: 'where is my request',
  inbound_attachments: null,
  answer_status: 'answered',
  answer: 'It completes tomorrow.',
  successor_id: null,
  origin: 'client',
  delivery_status: 'delivered',
  created_at: 1_800_000_000,
  updated_at: 1_800_000_001,
};

/** The OWNER projection: the whole record, delivery bookkeeping included. */
const ownerRecord = {
  ...callerRecord,
  channel: 'whatsapp',
  our_identity: '+15550000000',
  provider_message_id: 'wamid.1',
  callback_url: null,
  error: null,
  sends: [{ part: 0, chars: 19, provider_message_ids: ['wamid.2'] }],
  attempts: 1,
};

describe('conversation routes transport', () => {
  it('listConversationRoutes() GETs /api/conversations and unwraps the rows', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { items: [route], total: 1 } }),
    );
    const out = await client.listConversationRoutes();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/conversations');
    expect(out.total).toBe(1);
    expect(out.items[0]?.route_name).toBe('chat');
    expect(out.items[0]?.door).toBe('channel:whatsapp');
  });

  it("carries the connection a route names and the owner's refusal, null on a row without one", async () => {
    const connection = {
      connection_id: 'conn-1',
      account_identity: '+15550000000',
      refusal: 'The connection is revoked.',
    };
    const connected = { ...route, connection_id: 'conn-1', connection };
    const { client } = harness(() =>
      jsonResponse({ data: { items: [connected, route], total: 2 } }),
    );
    const out = await client.listConversationRoutes();
    expect(out.items[0]?.connection).toEqual(connection);
    expect(out.items[1]?.connection).toBeNull();
    expect(out.items[1]?.connection_id).toBeNull();
  });

  it('accepts an api-door row (callback_url set, no channel identity)', async () => {
    const apiRow = {
      ...route,
      door: 'api:conversations-messages',
      our_identity: null,
      callback_url: 'https://sink.example/answers',
    };
    const { client } = harness(() => jsonResponse({ data: { items: [apiRow], total: 1 } }));
    const out = await client.listConversationRoutes();
    expect(out.items[0]?.callback_url).toBe('https://sink.example/answers');
    expect(out.items[0]?.our_identity).toBeNull();
  });

  it('throws ApiSchemaError LOUDLY on an unknown door value', async () => {
    const { client } = harness(() =>
      jsonResponse({ data: { items: [{ ...route, door: 'carrier-pigeon' }], total: 1 } }),
    );
    await expect(client.listConversationRoutes()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('defaults the row fields a stub payload omits (initial_mode, override, reply texts)', async () => {
    const { client } = harness(() => jsonResponse({ data: { items: [route], total: 1 } }));
    const out = await client.listConversationRoutes();
    expect(out.items[0]?.initial_mode).toBe('agent');
    expect(out.items[0]?.turns_per_hour_override).toBeNull();
    expect(out.items[0]?.reply_texts).toBeNull();
  });

  it('reads a fixed reply as its texts per language, and refuses one that is a bare text', async () => {
    const texts = { ...route, reply_texts: { error: { en: 'Sorry.', de: 'Entschuldigung.' } } };
    const { client } = harness(() => jsonResponse({ data: { items: [texts], total: 1 } }));
    const out = await client.listConversationRoutes();
    expect(out.items[0]?.reply_texts?.error).toEqual({ en: 'Sorry.', de: 'Entschuldigung.' });
    expect(out.items[0]?.reply_texts?.slow_down).toBeUndefined();

    const bare = { ...route, reply_texts: { error: 'Sorry.' } };
    const refusing = harness(() => jsonResponse({ data: { items: [bare], total: 1 } }));
    await expect(refusing.client.listConversationRoutes()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('reads a route that words any reply by its code, plural forms among them', async () => {
    const reply_texts = {
      session_ended: { de: 'Die Sitzung ist beendet.' },
      field_min_length: { en: { one: 'At least {min} character', other: 'At least {min}' } },
    };
    const { client } = harness(() =>
      jsonResponse({ data: { items: [{ ...route, reply_texts }], total: 1 } }),
    );
    const out = await client.listConversationRoutes();
    expect(out.items[0]?.reply_texts).toEqual(reply_texts);
  });

  it("reads the replies a door admits, the platform's and its channel's", async () => {
    const data = {
      platform: [
        {
          code: 'pairing_code',
          description: 'The person is given a pairing code.',
          default: 'Your pairing code is {pairing_code}.',
          tokens: ['pairing_code', 'expires_at'],
          required_tokens: ['pairing_code'],
          plural_token: null,
        },
      ],
      channel: [
        {
          code: 'attachments_limit',
          description: 'More files are attached than one message takes.',
          default: { one: 'Up to {max} file.', other: 'Up to {max} files.' },
          tokens: ['max'],
          required_tokens: [],
          plural_token: 'max',
        },
      ],
    };
    const { client, captured } = harness(() => jsonResponse({ data }));
    expect(await client.listConversationReplyCodes('channel:web')).toEqual(data);
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/conversation-reply-codes?door=channel%3Aweb');

    await client.listConversationReplyCodes(undefined);
    expect(captured[1]?.url).toBe('/api/conversation-reply-codes');
  });

  it('defaults the overlap policy a stub omits, and parses a supplied one', async () => {
    const custom = { ...route, overlap: { running: 'cancel', deliver: 'all', settle_seconds: 5 } };
    const { client } = harness(() => jsonResponse({ data: { items: [route, custom], total: 2 } }));
    const out = await client.listConversationRoutes();
    expect(out.items[0]?.overlap).toEqual({
      running: 'continue',
      deliver: 'one',
      settle_seconds: 0,
    });
    expect(out.items[1]?.overlap).toEqual({ running: 'cancel', deliver: 'all', settle_seconds: 5 });
  });
});

describe('conversation route write transport', () => {
  const written = {
    created: true,
    route_name: 'account',
    route: {
      ...route,
      route_name: 'account',
      door: 'api:conversations-messages',
      our_identity: null,
      callback_url: 'https://sink.example/answers',
      target_kind: 'tool',
      target_name: 'lookup_account',
    },
    callback_secret: 'sekret-token',
  };

  it('createOrReplaceConversationRoute() POSTs the create body to the name path', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: written }));
    const out = await client.createOrReplaceConversationRoute({
      route_name: 'account',
      door: 'api:conversations-messages',
      target_kind: 'tool',
      target_name: 'lookup_account',
      start_expr: null,
      reply_expr: null,
      initial_mode: 'agent',
      runs_as: 'svc-account',
      our_identity: null,
      callback_url: 'https://sink.example/answers',
      turns_per_hour_override: null,
      reply_texts: null,
    });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/conversations/account');
    expect(captured[0]?.body).toMatchObject({
      route_name: 'account',
      door: 'api:conversations-messages',
      target_kind: 'tool',
      callback_url: 'https://sink.example/answers',
    });
    expect(out.created).toBe(true);
    // The api-door secret rides the reply once — the caller must capture it here.
    expect(out.callback_secret).toBe('sekret-token');
  });

  it('forwards the overlap policy in the create body', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: written }));
    await client.createOrReplaceConversationRoute({
      route_name: 'account',
      door: 'channel:whatsapp',
      target_kind: 'agent',
      target_name: 'assistant',
      start_expr: null,
      reply_expr: null,
      initial_mode: 'agent',
      runs_as: 'svc',
      our_identity: '+1',
      callback_url: null,
      turns_per_hour_override: null,
      reply_texts: null,
      overlap: { running: 'cancel', deliver: 'all', settle_seconds: 5 },
    });
    expect(captured[0]?.body).toMatchObject({
      overlap: { running: 'cancel', deliver: 'all', settle_seconds: 5 },
    });
  });

  it('percent-encodes a route name with unsafe path characters', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { ...written, route_name: 'a b/c' } }),
    );
    await client.createOrReplaceConversationRoute({
      route_name: 'a b/c',
      door: 'channel:whatsapp',
      target_kind: 'agent',
      target_name: 'assistant',
      start_expr: null,
      reply_expr: null,
      initial_mode: 'agent',
      runs_as: 'svc',
      our_identity: '+1',
      callback_url: null,
      turns_per_hour_override: null,
      reply_texts: null,
    });
    expect(captured[0]?.url).toBe('/api/conversations/a%20b%2Fc');
  });

  it('deleteConversationRoute() DELETEs the name path and unwraps the reply', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { removed: true, route_name: 'account' } }),
    );
    const out = await client.deleteConversationRoute('account');
    expect(captured[0]?.method).toBe('DELETE');
    expect(captured[0]?.url).toBe('/api/conversations/account');
    expect(out.removed).toBe(true);
  });

  it('throws ApiSchemaError LOUDLY on a drifting write reply', async () => {
    const { client } = harness(() =>
      jsonResponse({ data: { created: 'yes', route_name: 'account' } }),
    );
    await expect(
      client.createOrReplaceConversationRoute({
        route_name: 'account',
        door: 'channel:whatsapp',
        target_kind: 'agent',
        target_name: 'assistant',
        start_expr: null,
        reply_expr: null,
        initial_mode: 'agent',
        runs_as: 'svc',
        our_identity: '+1',
        callback_url: null,
        turns_per_hour_override: null,
        reply_texts: null,
      }),
    ).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('conversation threads transport', () => {
  it('GETs the route threads door with the paging window', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          items: [thread],
          total: 1,
          page_size: 25,
          next_cursor: null,
          examined: 1,
          truncated: false,
        },
      }),
    );
    const out = await client.listConversationThreads('chat', undefined, 25);
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/conversations/chat/threads?page_size=25');
    expect(out.items[0]?.thread_id).toBe('svc-chat/+15551234567');
    expect(out.next_cursor).toBeNull();
    expect(out.examined).toBe(1);
    expect(out.truncated).toBe(false);
  });

  it('carries the status + address filters as query params', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          items: [thread],
          total: 1,
          page_size: 25,
          next_cursor: null,
          examined: 1,
          truncated: false,
        },
      }),
    );
    await client.listConversationThreads('chat', undefined, 25, {
      status: 'failed',
      address: '+1555',
    });
    expect(captured[0]?.url).toBe(
      '/api/conversations/chat/threads?page_size=25&status=failed&address=%2B1555',
    );
  });

  it('omits an unset filter (no empty query param)', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          items: [],
          total: 0,
          page_size: 25,
          next_cursor: null,
          examined: 0,
          truncated: false,
        },
      }),
    );
    await client.listConversationThreads('chat', undefined, 25, { address: 'ana' });
    expect(captured[0]?.url).toBe('/api/conversations/chat/threads?page_size=25&address=ana');
  });

  it('surfaces the truncated flag when the door capped the listing', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: {
          items: [thread],
          total: 1,
          page_size: 25,
          next_cursor: null,
          examined: 1,
          truncated: true,
        },
      }),
    );
    expect((await client.listConversationThreads('chat', undefined, 25)).truncated).toBe(true);
  });

  it('adds force=true for the forced close of a busy session', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { removed: 1, route_name: 'chat', states_erased: 1, thread_id: 't' } }),
    );
    await client.deleteConversationThread('chat', 't', { force: true });
    expect(captured[0]?.url).toBe('/api/conversations/chat/thread?thread_id=t&force=true');
  });

  it('encodes a route name that is not URL-safe', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          items: [],
          total: 0,
          page_size: 25,
          next_cursor: null,
          examined: 0,
          truncated: false,
        },
      }),
    );
    await client.listConversationThreads('a b/c', undefined, 25);
    expect(captured[0]?.url).toBe('/api/conversations/a%20b%2Fc/threads?page_size=25');
  });

  it('carries next_cursor through for a long route', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: {
          items: [thread],
          total: 90,
          page_size: 25,
          next_cursor: 'c1',
          examined: 1,
          truncated: false,
        },
      }),
    );
    expect((await client.listConversationThreads('chat', undefined, 25)).next_cursor).toBe('c1');
  });

  it('throws ApiSchemaError LOUDLY on a drifting thread row (missing message_count)', async () => {
    const { message_count: _dropped, ...broken } = thread;
    const { client } = harness(() =>
      jsonResponse({
        data: {
          items: [broken],
          total: 1,
          page_size: 25,
          next_cursor: null,
          examined: 1,
          truncated: false,
        },
      }),
    );
    await expect(client.listConversationThreads('chat', undefined, 25)).rejects.toBeInstanceOf(
      ApiSchemaError,
    );
  });

  it('throws ApiSchemaError LOUDLY when the truncated flag is absent (no silent default)', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: { items: [thread], total: 1, page_size: 25, next_cursor: null, examined: 1 },
      }),
    );
    await expect(client.listConversationThreads('chat', undefined, 25)).rejects.toBeInstanceOf(
      ApiSchemaError,
    );
  });
});

/** A transcript page body, echoing the order the door was asked for. */
function transcriptPage(
  items: unknown[],
  order: 'asc' | 'desc' = 'asc',
  nextCursor: string | null = null,
) {
  return {
    data: {
      items,
      total: items.length,
      page_size: 50,
      next_cursor: nextCursor,
      examined: items.length,
      truncated: false,
      order,
      person_id: null,
      person_addresses: null,
    },
  };
}

/** The default read the tests below make: the first page of the live-tail direction. */
const transcriptQuery = {
  routeName: 'chat',
  threadId: 'svc-chat/+15551234567',
  pageSize: 50,
  order: 'desc',
} as const;

describe('thread transcript transport', () => {
  it('GETs the transcript door with the thread id as a QUERY value', async () => {
    const { client, captured } = harness(() => jsonResponse(transcriptPage([ownerRecord], 'desc')));
    await client.readConversationTranscript(transcriptQuery);
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe(
      '/api/conversations/chat/transcript?thread_id=svc-chat%2F%2B15551234567&page_size=50&order=desc',
    );
  });

  it('encodes the thread id ONCE, leaving an already-encoded principal intact', async () => {
    const { client, captured } = harness(() => jsonResponse(transcriptPage([callerRecord])));
    await client.readConversationTranscript({
      ...transcriptQuery,
      // The api door's address: the principal is already percent-encoded inside
      // the id, so its `%40` must reach the server as `%2540` and no further.
      threadId: 'bridge:chat:user%40example.com/u1',
      order: 'asc',
    });
    expect(captured[0]?.url).toBe(
      '/api/conversations/chat/transcript?thread_id=bridge%3Achat%3Auser%2540example.com%2Fu1&page_size=50&order=asc',
    );
  });

  it('encodes a route name that is not URL-safe', async () => {
    const { client, captured } = harness(() => jsonResponse(transcriptPage([])));
    await client.readConversationTranscript({ ...transcriptQuery, routeName: 'a b/c' });
    expect(captured[0]?.url).toContain('/api/conversations/a%20b%2Fc/transcript?');
  });

  it('carries the text filter `q` when one is given, and omits it otherwise', async () => {
    const { client, captured } = harness(() => jsonResponse(transcriptPage([callerRecord])));
    await client.readConversationTranscript({ ...transcriptQuery, order: 'asc', q: 'widget' });
    expect(captured[0]?.url).toBe(
      '/api/conversations/chat/transcript?thread_id=svc-chat%2F%2B15551234567&page_size=50&order=asc&q=widget',
    );
    await client.readConversationTranscript(transcriptQuery);
    expect(captured[1]?.url).not.toContain('q=');
  });

  it('surfaces the truncated flag when the door capped the page', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: {
          items: [callerRecord],
          total: 1,
          page_size: 50,
          next_cursor: null,
          examined: 1,
          truncated: true,
          order: 'desc',
          person_id: null,
          person_addresses: null,
        },
      }),
    );
    expect((await client.readConversationTranscript(transcriptQuery)).truncated).toBe(true);
  });

  it("carries a linked person's addresses beside the person", async () => {
    const address = {
      door: 'channel:whatsapp',
      our_identity: '+15550000000',
      address: '+15551234567',
      routes: ['chat'],
      linked_at: '2026-07-04T00:00:00Z',
    };
    const { data } = transcriptPage([callerRecord], 'desc');
    const { client } = harness(() =>
      jsonResponse({ data: { ...data, person_id: 'p-1', person_addresses: [address] } }),
    );
    const out = await client.readConversationTranscript(transcriptQuery);
    expect(out.person_id).toBe('p-1');
    expect(out.person_addresses).toEqual([address]);
  });

  it('carries the order and next_cursor back for a paged thread', async () => {
    const { client } = harness(() => jsonResponse(transcriptPage([ownerRecord], 'desc', 'c1')));
    const out = await client.readConversationTranscript(transcriptQuery);
    expect(out.order).toBe('desc');
    expect(out.next_cursor).toBe('c1');
  });

  it('unwraps the OWNER projection with its delivery bookkeeping', async () => {
    const { client } = harness(() => jsonResponse(transcriptPage([ownerRecord], 'desc')));
    const out = await client.readConversationTranscript(transcriptQuery);
    expect(out.items[0]?.attempts).toBe(1);
    expect(out.items[0]?.sends).toEqual([
      { part: 0, chars: 19, provider_message_ids: ['wamid.2'] },
    ]);
    expect(out.items[0]?.inbound_text).toBe('where is my request');
  });

  it('accepts the CALLER projection, whose owner-only fields are absent (read as null)', async () => {
    const { client } = harness(() => jsonResponse(transcriptPage([callerRecord], 'desc')));
    const out = await client.readConversationTranscript(transcriptQuery);
    expect(out.items[0]?.attempts).toBeNull();
    expect(out.items[0]?.error).toBeNull();
    expect(out.items[0]?.answer).toBe('It completes tomorrow.');
  });

  it('accepts an outcome-less record (accepted / shed carries no answer)', async () => {
    const pending = {
      ...callerRecord,
      answer_status: null,
      answer: null,
      delivery_status: 'accepted',
    };
    const { client } = harness(() => jsonResponse(transcriptPage([pending], 'desc')));
    const out = await client.readConversationTranscript(transcriptQuery);
    expect(out.items[0]?.answer_status).toBeNull();
    expect(out.items[0]?.delivery_status).toBe('accepted');
  });

  it('carries a superseded record and the successor it points at', async () => {
    const superseded = {
      ...callerRecord,
      answer_status: 'superseded',
      answer: null,
      delivery_status: 'superseded',
      successor_id: 'm-9',
    };
    const { client } = harness(() => jsonResponse(transcriptPage([superseded], 'desc')));
    const out = await client.readConversationTranscript(transcriptQuery);
    expect(out.items[0]?.delivery_status).toBe('superseded');
    expect(out.items[0]?.successor_id).toBe('m-9');
  });

  it('reads a record without a successor_id as no successor', async () => {
    const { successor_id: _drop, ...withoutSuccessor } = callerRecord;
    const { client } = harness(() => jsonResponse(transcriptPage([withoutSuccessor], 'desc')));
    const out = await client.readConversationTranscript(transcriptQuery);
    expect(out.items[0]?.successor_id).toBeNull();
  });

  it('throws ApiSchemaError LOUDLY on a record carrying no inbound text', async () => {
    // Every record answers a message and both projections publish it, so a null
    // there is drift — never a state the monitor has to render.
    const { client } = harness(() =>
      jsonResponse(transcriptPage([{ ...callerRecord, inbound_text: null }], 'desc')),
    );
    await expect(client.readConversationTranscript(transcriptQuery)).rejects.toBeInstanceOf(
      ApiSchemaError,
    );
  });

  it('throws ApiSchemaError LOUDLY on an unknown delivery status', async () => {
    const { client } = harness(() =>
      jsonResponse(transcriptPage([{ ...callerRecord, delivery_status: 'teleported' }], 'desc')),
    );
    await expect(client.readConversationTranscript(transcriptQuery)).rejects.toBeInstanceOf(
      ApiSchemaError,
    );
  });

  it('throws ApiSchemaError LOUDLY when the echoed order is not one the door serves', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: {
          items: [callerRecord],
          total: 1,
          page_size: 50,
          next_cursor: null,
          examined: 1,
          truncated: false,
          order: 'sideways',
          person_id: null,
          person_addresses: null,
        },
      }),
    );
    await expect(client.readConversationTranscript(transcriptQuery)).rejects.toBeInstanceOf(
      ApiSchemaError,
    );
  });

  it('carries client and operator origins through', async () => {
    const operatorRecord = {
      ...callerRecord,
      message_id: 'm2',
      origin: 'operator',
      inbound_text: '',
      answer: 'On it — checking now.',
    };
    const { client } = harness(() =>
      jsonResponse(transcriptPage([callerRecord, operatorRecord], 'desc')),
    );
    const out = await client.readConversationTranscript(transcriptQuery);
    expect(out.items[0]?.origin).toBe('client');
    expect(out.items[1]?.origin).toBe('operator');
  });
});

describe('route message search transport', () => {
  function searchPage(items: unknown[], nextCursor: string | null = null, truncated = false) {
    return {
      data: {
        items,
        total: items.length,
        page_size: 25,
        next_cursor: nextCursor,
        examined: items.length,
        truncated,
      },
    };
  }

  it('GETs the search door with the needle + paging window', async () => {
    const { client, captured } = harness(() => jsonResponse(searchPage([ownerRecord])));
    const out = await client.searchConversationMessages({
      routeName: 'chat',
      q: 'widget',
      pageSize: 25,
    });
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/conversations/chat/messages/search?q=widget&page_size=25');
    expect(out.items[0]?.message_id).toBe('m1');
  });

  it('encodes a route name that is not URL-safe', async () => {
    const { client, captured } = harness(() => jsonResponse(searchPage([])));
    await client.searchConversationMessages({ routeName: 'a b/c', q: 'x', pageSize: 25 });
    expect(captured[0]?.url).toBe('/api/conversations/a%20b%2Fc/messages/search?q=x&page_size=25');
  });

  it('carries next_cursor and the truncated flag back', async () => {
    const { client } = harness(() => jsonResponse(searchPage([ownerRecord], 'c1', true)));
    const out = await client.searchConversationMessages({
      routeName: 'chat',
      q: 'widget',
      pageSize: 25,
    });
    expect(out.next_cursor).toBe('c1');
    expect(out.truncated).toBe(true);
  });

  it('throws ApiSchemaError LOUDLY when the truncated flag is absent', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: { items: [ownerRecord], total: 1, page_size: 25, next_cursor: null, examined: 1 },
      }),
    );
    await expect(
      client.searchConversationMessages({ routeName: 'chat', q: 'x', pageSize: 25 }),
    ).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('thread mode transport', () => {
  it('GETs the mode door with the thread id as a QUERY value', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: { thread_id: 'svc-chat/+15551234567', mode: 'agent', source: 'route' },
      }),
    );
    const out = await client.getConversationThreadMode('chat', 'svc-chat/+15551234567');
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe(
      '/api/conversations/chat/thread/mode?thread_id=svc-chat%2F%2B15551234567',
    );
    expect(out).toEqual({ thread_id: 'svc-chat/+15551234567', mode: 'agent', source: 'route' });
  });

  it('PUTs the mode with the thread id in the BODY and parses the confirmed state', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: { thread_id: 'svc-chat/+15551234567', mode: 'manual', source: 'thread' },
      }),
    );
    const out = await client.setConversationThreadMode('chat', 'svc-chat/+15551234567', 'manual');
    expect(captured[0]?.method).toBe('PUT');
    expect(captured[0]?.url).toBe('/api/conversations/chat/thread/mode');
    expect(captured[0]?.body).toEqual({ thread_id: 'svc-chat/+15551234567', mode: 'manual' });
    expect(out).toEqual({ thread_id: 'svc-chat/+15551234567', mode: 'manual', source: 'thread' });
  });

  it('throws ApiSchemaError LOUDLY on an unknown mode value', async () => {
    const { client } = harness(() =>
      jsonResponse({ data: { thread_id: 'svc-chat/+15551234567', mode: 'both', source: 'route' } }),
    );
    await expect(
      client.getConversationThreadMode('chat', 'svc-chat/+15551234567'),
    ).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('thread message send transport', () => {
  it('POSTs the messages door with the thread id + text in the BODY', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { message_id: 'm9', thread_id: 'svc-chat/+15551234567' } }),
    );
    const out = await client.sendConversationThreadMessage('chat', {
      thread_id: 'svc-chat/+15551234567',
      text: 'On it.',
    });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/conversations/chat/thread/messages');
    expect(captured[0]?.body).toEqual({ thread_id: 'svc-chat/+15551234567', text: 'On it.' });
    expect(out).toEqual({ message_id: 'm9', thread_id: 'svc-chat/+15551234567' });
  });

  it('carries an optional address override into the body', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { message_id: 'm9', thread_id: 'svc-chat/+15551234567' } }),
    );
    await client.sendConversationThreadMessage('chat', {
      thread_id: 'svc-chat/+15551234567',
      text: 'On it.',
      address: '+15550000000',
    });
    expect(captured[0]?.body).toEqual({
      thread_id: 'svc-chat/+15551234567',
      text: 'On it.',
      address: '+15550000000',
    });
  });

  it('encodes a route name that is not URL-safe', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { message_id: 'm9', thread_id: 't' } }),
    );
    await client.sendConversationThreadMessage('a b/c', { thread_id: 't', text: 'hi' });
    expect(captured[0]?.url).toBe('/api/conversations/a%20b%2Fc/thread/messages');
  });

  it('throws ApiSchemaError LOUDLY on a receipt missing its message id', async () => {
    const { client } = harness(() => jsonResponse({ data: { thread_id: 't' } }));
    await expect(
      client.sendConversationThreadMessage('chat', { thread_id: 't', text: 'hi' }),
    ).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('message reaction transport', () => {
  it('POSTs the reaction door of the route and message with the emoji in the BODY', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: { reacted: true } }));
    const out = await client.reactToConversationMessage('chat', 'm1', { emoji: '👍' });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/conversations/chat/messages/m1/reaction');
    expect(captured[0]?.body).toEqual({ emoji: '👍' });
    expect(out).toEqual({ reacted: true });
  });

  it('encodes a route name and a message id that are not URL-safe', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: { reacted: true } }));
    await client.reactToConversationMessage('a b/c', 'm/1?', { emoji: 'thumbsup' });
    expect(captured[0]?.url).toBe('/api/conversations/a%20b%2Fc/messages/m%2F1%3F/reaction');
  });

  it("throws the server's words on a refusal", async () => {
    const { client } = harness(() =>
      jsonResponse({ error: 'the channel takes no reactions' }, 501),
    );
    await expect(
      client.reactToConversationMessage('chat', 'm1', { emoji: '👍' }),
    ).rejects.toMatchObject({ message: 'the channel takes no reactions', status: 501 });
  });

  it('throws ApiSchemaError LOUDLY on a reply missing its verdict', async () => {
    const { client } = harness(() => jsonResponse({ data: {} }));
    await expect(
      client.reactToConversationMessage('chat', 'm1', { emoji: '👍' }),
    ).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('conversation config transport', () => {
  const config = {
    target_kind: 'agent',
    target_name: 'assistant',
    multichannel: true,
    greeting_template: 'Welcome — your code is {pairing_code}.',
  };

  it('listConversationConfigs() GETs the configs door and unwraps the rows', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { items: [config], total: 1 } }),
    );
    const out = await client.listConversationConfigs();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/conversation-configs');
    expect(out.total).toBe(1);
    expect(out.items[0]?.target_name).toBe('assistant');
    expect(out.items[0]?.multichannel).toBe(true);
  });

  it('defaults the fields a stub config omits (multichannel off, no greeting)', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: { items: [{ target_kind: 'tool', target_name: 'lookup' }], total: 1 },
      }),
    );
    const out = await client.listConversationConfigs();
    expect(out.items[0]?.multichannel).toBe(false);
    expect(out.items[0]?.greeting_template).toBeNull();
  });

  it('getConversationConfig() GETs the keyed door and encodes both key segments', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: config }));
    const out = await client.getConversationConfig('agent', 'my assistant/v2');
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/conversation-configs/agent/my%20assistant%2Fv2');
    expect(out.target_name).toBe('assistant');
  });

  it('setConversationConfig() PUTs the body to the keyed door', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: { created: true, target_kind: 'agent', target_name: 'assistant', config },
      }),
    );
    const out = await client.setConversationConfig({
      target_kind: 'agent',
      target_name: 'assistant',
      multichannel: true,
      greeting_template: 'Welcome — your code is {pairing_code}.',
    });
    expect(captured[0]?.method).toBe('PUT');
    expect(captured[0]?.url).toBe('/api/conversation-configs/agent/assistant');
    expect(captured[0]?.body).toMatchObject({ target_kind: 'agent', multichannel: true });
    expect(out.created).toBe(true);
    expect(out.config.greeting_template).toBe('Welcome — your code is {pairing_code}.');
  });

  it('carries a null greeting (no greeting) through the body', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          created: false,
          target_kind: 'tool',
          target_name: 'lookup',
          config: {
            target_kind: 'tool',
            target_name: 'lookup',
            multichannel: false,
            greeting_template: null,
          },
        },
      }),
    );
    const out = await client.setConversationConfig({
      target_kind: 'tool',
      target_name: 'lookup',
      multichannel: false,
      greeting_template: null,
    });
    expect(captured[0]?.body).toMatchObject({ greeting_template: null });
    expect(out.config.greeting_template).toBeNull();
  });

  it('deleteConversationConfig() DELETEs the keyed door and unwraps the reply', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { removed: true, target_kind: 'agent', target_name: 'assistant' } }),
    );
    const out = await client.deleteConversationConfig('agent', 'assistant');
    expect(captured[0]?.method).toBe('DELETE');
    expect(captured[0]?.url).toBe('/api/conversation-configs/agent/assistant');
    expect(out.removed).toBe(true);
  });

  it('throws ApiSchemaError LOUDLY on an unknown target kind', async () => {
    const { client } = harness(() =>
      jsonResponse({ data: { items: [{ ...config, target_kind: 'daemon' }], total: 1 } }),
    );
    await expect(client.listConversationConfigs()).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it('throws ApiSchemaError LOUDLY on a config missing its target name', async () => {
    const { target_name: _dropped, ...broken } = config;
    const { client } = harness(() => jsonResponse({ data: { items: [broken], total: 1 } }));
    await expect(client.listConversationConfigs()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('failed conversation deliveries transport', () => {
  it('GETs the failed-deliveries door and unwraps the whole records of an owned route', async () => {
    const failedRecord = { ...ownerRecord, delivery_status: 'failed', error: 'connreset' };
    const { client, captured } = harness(() =>
      jsonResponse({ data: { items: [failedRecord], total: 1 } }),
    );
    const out = await client.listFailedConversationMessages();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/conversations/messages/failed');
    expect(out.total).toBe(1);
    expect(out.items[0]?.delivery_status).toBe('failed');
    expect(out.items[0]?.error).toBe('connreset');
  });

  it('throws ApiSchemaError LOUDLY on an unknown delivery status in a failed record', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: { items: [{ ...ownerRecord, delivery_status: 'teleported' }], total: 1 },
      }),
    );
    await expect(client.listFailedConversationMessages()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('conversation thread delete transport', () => {
  it('DELETEs the thread door with the thread id as a QUERY value, encoded once', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          removed: 3,
          route_name: 'chat',
          states_erased: 1,
          thread_id: 'svc-chat/+15551234567',
        },
      }),
    );
    const out = await client.deleteConversationThread('chat', 'svc-chat/+15551234567');
    expect(captured[0]?.method).toBe('DELETE');
    expect(captured[0]?.url).toBe(
      '/api/conversations/chat/thread?thread_id=svc-chat%2F%2B15551234567',
    );
    expect(out.removed).toBe(3);
  });

  it('encodes an already-encoded principal in the thread id exactly once', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          removed: 0,
          route_name: 'chat',
          states_erased: 0,
          thread_id: 'bridge:chat:user%40example.com/u1',
        },
      }),
    );
    await client.deleteConversationThread('chat', 'bridge:chat:user%40example.com/u1');
    expect(captured[0]?.url).toBe(
      '/api/conversations/chat/thread?thread_id=bridge%3Achat%3Auser%2540example.com%2Fu1',
    );
  });

  it('sends no force for a delete that says force false', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { removed: 1, route_name: 'chat', states_erased: 1, thread_id: 't' } }),
    );
    await client.deleteConversationThread('chat', 't', { force: false });
    expect(captured[0]?.url).toBe('/api/conversations/chat/thread?thread_id=t');
  });

  it('encodes a route name that is not URL-safe', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { removed: 0, route_name: 'a b/c', states_erased: 0, thread_id: 't' } }),
    );
    await client.deleteConversationThread('a b/c', 't');
    expect(captured[0]?.url).toBe('/api/conversations/a%20b%2Fc/thread?thread_id=t');
  });

  it('throws ApiSchemaError LOUDLY when removed is not a count', async () => {
    const { client } = harness(() =>
      jsonResponse({ data: { removed: true, route_name: 'chat', thread_id: 't' } }),
    );
    await expect(client.deleteConversationThread('chat', 't')).rejects.toBeInstanceOf(
      ApiSchemaError,
    );
  });
});

describe('conversation person delete transport', () => {
  it('DELETEs the person door with the id on the PATH and unwraps the reply', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          person_id: 'p-123',
          removed: 4,
          erased: true,
          states_erased: 2,
          absorbed_person_ids: ['p-456'],
        },
      }),
    );
    const out = await client.deleteConversationPerson('p-123');
    expect(captured[0]?.method).toBe('DELETE');
    expect(captured[0]?.url).toBe('/api/conversations/persons/p-123');
    expect(out.erased).toBe(true);
    expect(out.removed).toBe(4);
    expect(out.absorbed_person_ids).toEqual(['p-456']);
  });

  it('answers erased=false on an already-gone person (a retry, never a 404)', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: {
          person_id: 'p-123',
          removed: 0,
          erased: false,
          states_erased: 0,
          absorbed_person_ids: [],
        },
      }),
    );
    const out = await client.deleteConversationPerson('p-123');
    expect(out.erased).toBe(false);
  });

  it('throws ApiSchemaError LOUDLY when erased is missing', async () => {
    const { client } = harness(() => jsonResponse({ data: { person_id: 'p-123', removed: 0 } }));
    await expect(client.deleteConversationPerson('p-123')).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('conversation route sharing transport', () => {
  it('shareRoute POSTs whom the record is shared with', async () => {
    const answer = { name: 'line 1', visibility: 'shared', shared_with: ['p-1'] };
    const { client, captured } = harness(() => jsonResponse({ data: answer }));
    expect(await client.shareRoute('line 1', { with: ['p-1'] })).toEqual(answer);
    expect(captured[0]).toMatchObject({
      url: '/api/conversations/line%201/share',
      method: 'POST',
      body: { with: ['p-1'] },
    });
  });

  it('unshareRoute POSTs no body', async () => {
    const answer = { name: 'line 1', visibility: 'private', shared_with: null };
    const { client, captured } = harness(() => jsonResponse({ data: answer }));
    expect(await client.unshareRoute('line 1')).toEqual(answer);
    expect(captured[0]).toMatchObject({
      url: '/api/conversations/line%201/unshare',
      method: 'POST',
      body: undefined,
    });
  });

  it('throws ApiSchemaError LOUDLY on a sharing answer with no visibility', async () => {
    const { client } = harness(() => jsonResponse({ data: { name: 'line 1', shared_with: '*' } }));
    await expect(client.shareRoute('line 1', { with: '*' })).rejects.toBeInstanceOf(ApiSchemaError);
    await expect(client.unshareRoute('line 1')).rejects.toBeInstanceOf(ApiSchemaError);
  });
});
