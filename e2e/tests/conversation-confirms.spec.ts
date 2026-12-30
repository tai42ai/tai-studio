/**
 * The Conversations page's three confirms — one thread's delete, the bulk reset of one and of
 * several threads, a person's erase — each reading its one line, the same on an agent-, a
 * session- and a tool-targeted route and where the routes list has failed, with "Close with
 * force" in none of them before any answer. The reads each case asserts are served through
 * `page.route`; the session acts as one principal; no confirm is confirmed.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential } from './helpers';
import { callerRoute, stubRoutes } from './record-target-stubs';
import { actingAsSession, stubRead, stubSession } from './session-stubs';

const OWNER = 'p-e2e';
const ROUTE = 'line-1';
const THREADS = ['line-1/+15550000001', 'line-1/+15550000002'] as const;
const PERSON = 'per-e2e';

const DELETE_LINE =
  'Delete this thread? This forgets its transcript on every route it spans. Where a route targets an agent, the thread’s current session there is closed. Other sessions are not touched, and any other memory of the conversation may stay. It cannot be undone.';

const ERASE_LINE =
  'Erase this person entirely? This is a GDPR right-to-erasure action. It forgets the person’s aggregated conversation, deletes their person record, and removes every channel address linked to them — across every route they have ever written under. Where a route targets an agent, the current session of each of the person’s threads there is closed. Other sessions and threads someone else also wrote in are not touched and keep what the person wrote, and any other memory of the conversations may stay. It cannot be undone.';

/** The bulk reset confirm's one line for `count` selected threads. */
function resetLine(count: number): string {
  return `Reset ${String(count)} selected thread${count === 1 ? '' : 's'}? This forgets each thread’s transcript on every route it spans. Where a route targets an agent, each thread’s current session there is closed. Other sessions are not touched, and any other memory of the conversations may stay. It cannot be undone.`;
}

/** The routes list as the page reads it: line-1 on one target kind, or a failed read. */
const ROUTES_READS: readonly (readonly [string, (page: Page) => Promise<void>])[] = [
  [
    'an agent-targeted route',
    (page) =>
      stubRoutes(page, [
        callerRoute(OWNER, { route_name: ROUTE, target_kind: 'agent', target_name: 'assistant' }),
      ]),
  ],
  [
    'a session-targeted route',
    (page) => stubRoutes(page, [callerRoute(OWNER, { route_name: ROUTE })]),
  ],
  [
    'a tool-targeted route',
    (page) =>
      stubRoutes(page, [
        callerRoute(OWNER, { route_name: ROUTE, target_kind: 'tool', target_name: 'relay' }),
      ]),
  ],
  [
    'a failed routes list',
    (page) =>
      stubRead(page, '/api/conversations', {
        status: 503,
        error: 'the route store is unavailable',
      }),
  ],
];

/** Serve line-1's two threads, the first's reply mode and its transcript naming a person. */
async function stubThreads(page: Page): Promise<void> {
  await stubRead(page, `/api/conversations/${ROUTE}/threads`, {
    data: {
      items: THREADS.map((thread_id, index) => ({
        thread_id,
        client_address: thread_id.slice(ROUTE.length + 1),
        last_activity_at: 1_800_000_000 + index,
        message_count: 2,
        last_delivery_status: 'delivered',
      })),
      total: THREADS.length,
      examined: THREADS.length,
      page_size: 50,
      next_cursor: null,
      truncated: false,
      unreadable: 0,
    },
  });
  await stubRead(page, `/api/conversations/${ROUTE}/thread/mode`, {
    data: { mode: 'agent', source: 'route', thread_id: THREADS[0] },
  });
  await stubRead(page, `/api/conversations/${ROUTE}/transcript`, {
    data: {
      items: [],
      total: 0,
      examined: 0,
      page_size: 100,
      next_cursor: null,
      truncated: false,
      order: 'desc',
      person_id: PERSON,
      person_addresses: [
        {
          door: 'channel:whatsapp',
          address: '+15550000001',
          our_identity: '+10000000000',
          linked_at: '2026-12-01T09:00:00Z',
          routes: [ROUTE],
        },
      ],
    },
  });
}

/** The open confirm, after its line is read: no "Close with force" in it, then cancelled. */
async function readAndCancel(page: Page, title: string, line: string): Promise<void> {
  const confirm: Locator = page.getByRole('dialog', { name: title });
  await expect(confirm.getByText(line)).toBeVisible();
  await expect(confirm.getByRole('button', { name: 'Close with force' })).toHaveCount(0);
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirm).toBeHidden();
}

test.describe('', { tag: needs() }, () => {
  for (const [label, readRoutes] of ROUTES_READS) {
    test.describe(`the confirms’ one line on ${label}`, () => {
      test.beforeEach(async ({ page }) => {
        await stubSession(page, actingAsSession(OWNER));
        await readRoutes(page);
        await stubThreads(page);
        await seedCredential(page);
        await page.goto(
          `/conversations?route=${encodeURIComponent(ROUTE)}&thread=${encodeURIComponent(THREADS[0])}`,
        );
      });

      test('one thread’s delete reads its one line', async ({ page }) => {
        await page.getByRole('button', { name: `Delete thread ${THREADS[0]}` }).click();
        await readAndCancel(page, 'Delete thread', DELETE_LINE);
      });

      test('a person’s erase reads its one line, with no Close with force', async ({ page }) => {
        await page.getByRole('button', { name: `Erase person ${PERSON}` }).click();
        await readAndCancel(page, 'Erase person', ERASE_LINE);
      });

      test('the bulk reset of one thread and of several reads its one line', async ({ page }) => {
        for (const count of [1, 2]) {
          await page
            .getByRole('checkbox', { name: `Select thread ${THREADS[count - 1] ?? ''}` })
            .check();
          await page.getByRole('button', { name: `Reset selected (${String(count)})` }).click();
          await readAndCancel(page, 'Reset selected threads', resetLine(count));
        }
      });
    });
  }
});
