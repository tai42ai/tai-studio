/**
 * Interactions inbox, against the LIVE boot skeleton with the paged pending door
 * and the SSE stream stubbed via `page.route` (the boot skeleton seeds no pending
 * questions). The pending set is served by `GET /api/interactions`; the stream is
 * tail-only and carries no live delta here, so the set is stable.
 *
 * Legs: the floating badge counts the door's pending total and links to the inbox;
 * questions sharing a `group_id` fold into one grouped section; a free-text answer
 * cannot be submitted empty (a one-shot answer, so an empty submit is blocked).
 */
import { expect, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { API_KEY, seedCredential } from './helpers';

/** Two pending text questions in one group — the paged base the inbox seeds from. */
const PENDING_PAGE = {
  data: {
    items: [
      {
        interaction_id: 'i1',
        group_id: 'grp-1',
        question: 'Approve step one?',
        answer_format: 'text',
        created_at: '2026-08-01T00:00:00.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        format_payload: {},
        sensitive: false,
      },
      {
        interaction_id: 'i2',
        group_id: 'grp-1',
        question: 'Approve step two?',
        answer_format: 'text',
        created_at: '2026-08-01T00:00:01.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        format_payload: {},
        sensitive: false,
      },
    ],
    total: 2,
    page_size: 50,
    next_cursor: null,
    truncated: false,
  },
};

/** One pending confirm carrying `wording.answer.decline` and one pending text carrying
 * `wording.answer.submit` — the caller's negative and submit words off the one catalogue. */
const WORDING_PAGE = {
  data: {
    items: [
      {
        interaction_id: 'cf-1',
        group_id: 'cf-1',
        sensitive: false,
        question: 'Ready to proceed?',
        answer_format: 'confirm',
        created_at: '2026-08-01T00:00:00.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        format_payload: { wording: { answer: { confirm: 'Approve', decline: 'Not now' } } },
      },
      {
        interaction_id: 'tx-1',
        group_id: 'tx-1',
        sensitive: false,
        question: 'Any extra notes?',
        answer_format: 'text',
        created_at: '2026-08-01T00:00:01.000Z',
        timeout_at: '2026-08-09T00:00:00.000Z',
        format_payload: { wording: { answer: { submit: 'Send answer' } } },
      },
    ],
    total: 2,
    page_size: 50,
    next_cursor: null,
    truncated: false,
  },
};

/** A tail-only stream: an open SSE body with no backlog and no delta frames. */
const STREAM_BODY = [':keepalive', '', ''].join('\n');

async function stubInbox(page: Page, pending: unknown = PENDING_PAGE): Promise<void> {
  await seedCredential(page);
  await page.route(
    (url) => url.pathname === '/api/interactions',
    async (route) => {
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(pending),
      });
    },
  );
  await page.route(
    (url) => url.pathname === '/api/interactions/stream',
    async (route) => {
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
        body: STREAM_BODY,
      });
    },
  );
}

test.describe('', { tag: needs() }, () => {
  test('the floating badge counts pending questions and navigates to the inbox', async ({
    page,
  }) => {
    await stubInbox(page);
    // The badge is shell-mounted, so it is visible from any authed page.
    await page.goto('/observability');

    const badge = page.getByTestId('interactions-badge');
    await expect(badge).toBeVisible();
    const link = badge.getByRole('link', { name: '2 pending questions' });
    await expect(link).toBeVisible();

    await link.click();
    await page.waitForURL('**/interactions');
    await expect(page.getByRole('heading', { name: 'Interactions' })).toBeVisible();
  });

  test('questions sharing a group fold into one grouped section; an empty free-text answer is blocked', async ({
    page,
  }) => {
    await stubInbox(page);
    await page.goto('/interactions');

    // The two same-group questions render inside one grouped section, not scattered.
    const group = page
      .getByTestId('interaction-group')
      .filter({ has: page.getByText('Related questions') });
    await expect(group).toBeVisible();
    await expect(group).toContainText('Approve step one?');
    await expect(group).toContainText('Approve step two?');

    // A one-shot text answer cannot be sent empty: Submit is disabled until non-whitespace.
    const firstCard = group.getByTestId('interaction-card').first();
    const submit = firstCard.getByRole('button', { name: 'Submit' });
    await expect(submit).toBeDisabled();
    await firstCard.getByLabel('Your answer').fill('looks good');
    await expect(submit).toBeEnabled();
  });

  test("a confirm draws the caller's decline word and a text draws the caller's submit word", async ({
    page,
  }) => {
    await stubInbox(page, WORDING_PAGE);
    await page.goto('/interactions');
    await expect(page.getByRole('heading', { name: 'Interactions' })).toBeVisible();

    // The confirm's negative button reads `wording.answer.decline` in place of "No"; its
    // affirmative reads `wording.answer.confirm` in place of "Yes".
    const confirmCard = page
      .getByTestId('interaction-card')
      .filter({ hasText: 'Ready to proceed?' });
    await expect(confirmCard.getByRole('button', { name: 'Approve' })).toBeVisible();
    await expect(confirmCard.getByRole('button', { name: 'Not now' })).toBeVisible();
    await expect(confirmCard.getByRole('button', { name: 'No', exact: true })).toHaveCount(0);

    // The text's submit button reads `wording.answer.submit` in place of "Submit".
    const textCard = page.getByTestId('interaction-card').filter({ hasText: 'Any extra notes?' });
    await expect(textCard.getByRole('button', { name: 'Send answer' })).toBeVisible();
    await expect(textCard.getByRole('button', { name: 'Submit' })).toHaveCount(0);
  });

  const declared = needs('kind:studio_plugins:reference_plugin', 'mutable', 'setting:empty-inbox');

  test.describe('', { tag: declared }, () => {
    test('a parked caller ask is filtered from the human inbox and never bumps the badge', async ({
      page,
    }) => {
      await seedCredential(page);

      // Park a CALLER ask through the run-tool door. A `to="caller"` async ask needs a
      // resuming driver bound, so it is driven through the `parking_ask` fixture — which
      // binds its resume continuation and asks the caller, indexed under the run's subject.
      // The server files it as a caller interaction, which the inbox pending door filters
      // out and the badge never counts — an inbox holds human questions only.
      const question = `Caller-only ask ${String(Date.now())}`;
      const key = `t-${String(Date.now())}`;
      const parked = await page.request.post('/api/run-tool', {
        headers: { 'x-api-key': API_KEY, 'content-type': 'application/json' },
        data: {
          tool_name: 'parking_ask',
          arguments: { prompt: question },
          subject: { target_kind: 'tool', target_name: 'parking_ask', kind: 'thread', key },
        },
      });
      expect(parked.status()).toBe(200);

      await page.goto('/interactions');
      await expect(page.getByRole('heading', { name: 'Interactions' })).toBeVisible();

      // The inbox has loaded and is empty: the caller ask never surfaces in it...
      await expect(page.getByText('No pending questions', { exact: true })).toBeVisible();
      await expect(page.getByText(question)).toHaveCount(0);
      // ...and the pending-questions badge is not raised for it (the boot skeleton seeds no
      // human questions, so a healthy badge with nothing human-pending renders nothing).
      await expect(page.getByTestId('interactions-badge')).toHaveCount(0);
    });
  });
});
