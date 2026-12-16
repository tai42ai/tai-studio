/**
 * A conversation route's Session target: the form's picker over the caller's open sessions
 * and the server's refusal under it, the row's reading of its session (its agent and
 * version, Closed, not yours with Needs your session), a thread delete the
 * session's close refuses, offered as "Close with force", and one refused while a message is
 * still being taken in, offered a Retry alone. The reads and writes each case
 * asserts are served through `page.route`; the session acts as one principal.
 */
import { expect, type Page } from '@playwright/test';

import { needs, test } from '../needs';
import { loginViaUi, openRouteDialog, seedCredential } from './helpers';
import { actingAsSession, serveWrite, stubRead, stubSession } from './session-stubs';

needs();

const OWNER = 'p-e2e';

/** One of the caller's sessions, open until 2999. */
function session(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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
    owner: OWNER,
    removal_at: null,
    sandbox_session_id: null,
    started_builds: [],
    state: 'idle',
    ...overrides,
  };
}

/** One of the caller's routes on a channel door, targeting `target_name` of `target_kind`. */
function route(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    route_name: 'line-1',
    door: 'channel:whatsapp',
    owner: OWNER,
    our_identity: '+10000000000',
    target_kind: 'session',
    target_name: 'ses-e2e',
    runs_as: 'p-e2e-key',
    runs_as_fingerprint: 'fp-e2e',
    ...overrides,
  };
}

async function stubRoutes(page: Page, routes: readonly unknown[]): Promise<void> {
  await stubRead(page, '/api/conversations', { data: { items: routes, total: routes.length } });
}

const rowOf = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name });

test('the Session target lists the open sessions and shows the server’s refusal of one under it', async ({
  page,
}) => {
  await stubSession(page, actingAsSession(OWNER));
  await stubRead(page, '/api/channels', {
    data: { channels: [{ name: 'chat-line', identity_hint: 'The address visitors message.' }] },
  });
  await stubRead(page, '/api/sessions', {
    data: { items: [session(), session({ id: 'ses-ended', state: 'closed' })], total: 2 },
  });
  const refusal = 'session ses-e2e is not yours';
  await serveWrite(page, 'POST', (path) => path === '/api/conversations/e2e-session-route', {
    status: 400,
    error: refusal,
    field: 'target_name',
  });
  await loginViaUi(page);
  const dialog = await openRouteDialog(page);

  await dialog.getByRole('textbox', { name: 'Route name' }).fill('e2e-session-route');
  await dialog.getByRole('combobox', { name: 'Target kind', exact: true }).click();
  await page.getByRole('option', { name: 'Session', exact: true }).click();
  await expect(
    dialog.getByText(
      'Every message on this route reaches this session; each reply goes back to whoever sent the message.',
    ),
  ).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Session', exact: true }).click();
  await expect(page.getByRole('option', { name: /^assistant v2 · closed/ })).toHaveCount(0);
  await page.getByRole('option', { name: /^assistant v2 · idle · opened / }).click();
  await dialog.getByRole('combobox', { name: 'Channel', exact: true }).click();
  await page.getByRole('option', { name: 'chat-line', exact: true }).click();
  await dialog.getByLabel('Our identity').fill('+10000000000');
  await dialog.getByRole('button', { name: 'Create route' }).click();

  await expect(dialog.getByText(refusal)).toBeVisible();
  await expect(
    dialog.getByRole('combobox', { name: 'Session', exact: true }),
  ).toHaveAccessibleDescription(new RegExp(refusal));
});

test('a route row reads its session by agent and version, Closed once ended, and one the caller does not hold — removed or another’s — as not yours', async ({
  page,
}) => {
  await stubSession(page, actingAsSession(OWNER));
  await stubRead(page, '/api/sessions', {
    data: {
      items: [session(), session({ id: 'ses-closed', agent_version: 1, state: 'closed' })],
      total: 2,
    },
  });
  await stubRoutes(page, [
    route({ route_name: 'live-line' }),
    route({ route_name: 'closed-line', target_name: 'ses-closed' }),
    route({ route_name: 'removed-line', target_name: 'ses-removed' }),
    route({
      route_name: 'handed-line',
      target_name: 'ses-previous-owner',
      transferred_at: '2026-12-01T09:00:00Z',
      transferred_by: 'p-admin',
    }),
  ]);
  await seedCredential(page);
  await page.goto('/conversations');

  await expect(rowOf(page, 'live-line').getByText('Session · assistant v2')).toBeVisible();
  const closed = rowOf(page, 'closed-line');
  await expect(closed.getByText('Session · assistant v1')).toBeVisible();
  await expect(closed.getByText('Closed', { exact: true })).toBeVisible();
  for (const name of ['removed-line', 'handed-line']) {
    const row = rowOf(page, name);
    await expect(row.getByText('Session · not yours')).toBeVisible();
    await expect(row.getByText('Needs your session')).toBeVisible();
    await expect(row.getByText('Closed', { exact: true })).toHaveCount(0);
  }
});

test('a route row shows a failed sessions read above the routes, with its Retry', async ({
  page,
}) => {
  await stubSession(page, actingAsSession(OWNER));
  await stubRead(page, '/api/sessions', { status: 503, error: 'sessions are unavailable' });
  await stubRoutes(page, [route()]);
  await seedCredential(page);
  await page.goto('/conversations');

  const alert = page.getByRole('alert').filter({ hasText: 'sessions are unavailable' });
  await expect(alert).toContainText('Your sessions could not be read');
  await expect(alert.getByRole('button', { name: 'Retry' })).toBeVisible();
});

const THREAD = 'line-1/+15550000001';

/**
 * Serve line-1's one thread, and its delete: a delete without `force` answered `refusal`'s
 * `409`, a forced one deleting it; the ids of the forced deletes are returned. Then open the
 * thread list and reset the thread.
 */
async function resetRefusedThread(
  page: Page,
  refusal: Record<string, unknown>,
): Promise<readonly string[]> {
  await stubSession(page, actingAsSession(OWNER));
  await stubRead(page, '/api/sessions', { data: { items: [session()], total: 1 } });
  await stubRoutes(page, [route()]);
  await stubRead(page, '/api/conversations/line-1/threads', {
    data: {
      items: [
        {
          thread_id: THREAD,
          client_address: '+15550000001',
          last_activity_at: 1_800_000_000,
          message_count: 2,
          last_delivery_status: 'delivered',
        },
      ],
      total: 1,
      page_size: 50,
      next_cursor: null,
      truncated: false,
      unreadable: 0,
    },
  });
  const forced: string[] = [];
  await page.route(
    (url) => url.pathname === '/api/conversations/line-1/thread',
    async (call) => {
      if (call.request().method() !== 'DELETE') {
        await call.fallback();
        return;
      }
      const url = new URL(call.request().url());
      if (url.searchParams.get('force') !== 'true') {
        await call.fulfill({ status: 409, json: refusal });
        return;
      }
      forced.push(url.searchParams.get('thread_id') ?? '');
      await call.fulfill({
        json: { data: { removed: 1, route_name: 'line-1', thread_id: THREAD, states_erased: 0 } },
      });
    },
  );
  await seedCredential(page);
  await page.goto('/conversations?route=line-1');

  await page.getByRole('checkbox', { name: `Select thread ${THREAD}` }).check();
  await page.getByRole('button', { name: 'Reset selected (1)' }).click();
  await page.getByRole('button', { name: 'Reset 1 thread' }).click();
  return forced;
}

test('a thread reset the session’s close refuses offers Close with force, its line verbatim, which deletes with force', async ({
  page,
}) => {
  const busy = 'a turn is running; close with force to stop it';
  const forced = await resetRefusedThread(page, { error: busy, code: 'close_refused' });

  const result = page.getByTestId('conversation-bulk-reset-result');
  await expect(result).toContainText(`Thread ${THREAD}: ${busy}`);
  await result.getByRole('button', { name: `Close thread ${THREAD} with force` }).click();
  const confirm = page.getByRole('dialog', { name: 'Delete thread' });
  await expect(confirm.getByText(busy, { exact: true })).toBeVisible();
  await confirm.getByRole('button', { name: 'Close with force' }).click();

  await expect(result).toContainText('1 thread reset.');
  expect(forced).toEqual([THREAD]);
});

test('a thread reset refused while a message is taken in offers a Retry and no forced close', async ({
  page,
}) => {
  const inFlight = `conversation thread '${THREAD}' has a turn in flight; retry once it drains`;
  await resetRefusedThread(page, { error: inFlight });

  const result = page.getByTestId('conversation-bulk-reset-result');
  await expect(result).toContainText(`Thread ${THREAD}: ${inFlight}`);
  await expect(result.getByRole('button', { name: 'Retry' })).toBeVisible();
  await expect(result.getByRole('button', { name: /with force/ })).toHaveCount(0);
});
