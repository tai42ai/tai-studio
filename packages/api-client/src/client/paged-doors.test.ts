/**
 * The page window every cursor-paged door is asked for: its `cursor` and its `page_size`, in the
 * query or, for the states content search, in the JSON body. A server ignores a window key it does
 * not know and answers its default page, so each door's whole request is compared. A fake `fetch`
 * records each request and returns an empty page.
 */
import { describe, expect, it, vi } from 'vitest';

import { type ApiClient, createApiClient } from './index';

const subject = { target_kind: 'agent', target_name: 'assistant', kind: 'person', key: 'p-1' };
const page = { cursor: 'c1', page_size: 7 };
const sentQuery = { cursor: 'c1', page_size: '7' };

const emptyPage = { items: [], next_cursor: null };
const emptyWindow = { ...emptyPage, total: 0, page_size: 7, truncated: false };
const emptyConversationPage = { ...emptyWindow, examined: 0, unreadable: 0 };

interface PagedDoor {
  readonly door: string;
  readonly read: (client: ApiClient) => Promise<unknown>;
  readonly query: Readonly<Record<string, string>>;
  readonly body?: unknown;
  /** The empty page the door answers. */
  readonly answer: unknown;
}

const PAGED_DOORS: readonly PagedDoor[] = [
  {
    door: 'GET /api/conversations/chat/threads',
    read: (client) => client.listConversationThreads('chat', 'c1', 7),
    query: sentQuery,
    answer: emptyConversationPage,
  },
  {
    door: 'GET /api/conversations/chat/transcript',
    read: (client) =>
      client.readConversationTranscript({
        routeName: 'chat',
        threadId: 'svc-chat/+15551234567',
        cursor: 'c1',
        pageSize: 7,
        order: 'desc',
      }),
    query: { ...sentQuery, thread_id: 'svc-chat/+15551234567', order: 'desc' },
    answer: { ...emptyConversationPage, order: 'desc', person_id: null, person_addresses: null },
  },
  {
    door: 'GET /api/conversations/chat/messages/search',
    read: (client) =>
      client.searchConversationMessages({
        routeName: 'chat',
        q: 'widget',
        cursor: 'c1',
        pageSize: 7,
      }),
    query: { ...sentQuery, q: 'widget' },
    answer: emptyConversationPage,
  },
  {
    door: 'GET /api/interactions',
    read: (client) => client.listInteractions('c1', 7),
    query: sentQuery,
    answer: emptyWindow,
  },
  {
    door: 'GET /api/runs',
    read: (client) => client.listRuns({ cursor: 'c1', page_size: 7 }),
    query: sentQuery,
    answer: emptyPage,
  },
  {
    door: 'GET /api/states/profile/subjects',
    read: (client) => client.listStateSubjects('profile', page),
    query: sentQuery,
    answer: { subjects: [], next_cursor: null },
  },
  {
    door: 'POST /api/states/profile/records/search',
    read: (client) =>
      client.searchStateRecords('profile', {
        filters: { tone: 'warm' },
        cursor: 'c1',
        page_size: 7,
      }),
    query: {},
    body: { filters: { tone: 'warm' }, ...page },
    answer: { matches: [], next_cursor: null },
  },
  {
    door: 'GET /api/states/profile/records/check',
    read: (client) => client.checkStateRecords('profile', page),
    query: sentQuery,
    answer: { ...emptyPage, checked: 0 },
  },
  {
    door: 'GET /api/states/profile/records/agent/assistant/person/p-1/writes',
    read: (client) => client.listStateWrites('profile', subject, page),
    query: sentQuery,
    answer: emptyPage,
  },
  {
    door: 'GET /api/state-pending-saves',
    read: (client) => client.listPendingSaves(page),
    query: sentQuery,
    answer: { ...emptyPage, outstanding: 0, failed: 0, awaiting_outcome: 0, parked: 0 },
  },
];

describe('the page window of every cursor-paged door', () => {
  it.each(PAGED_DOORS)(
    '$door takes cursor and page_size',
    async ({ door, read, query, body, answer }) => {
      const fetchImpl = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ data: answer })));
      await read(createApiClient({ getToken: () => 'k', fetch: fetchImpl }));

      const [sent, init] = fetchImpl.mock.calls[0] ?? [];
      const url = new URL(sent as string, 'http://localhost');
      expect(`${init?.method ?? 'GET'} ${url.pathname}`).toBe(door);
      expect(Object.fromEntries(url.searchParams)).toEqual(query);
      expect(typeof init?.body === 'string' ? JSON.parse(init.body) : undefined).toEqual(body);
    },
  );
});
