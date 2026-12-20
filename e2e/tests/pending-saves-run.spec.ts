/**
 * The Pending saves card's run id, against the LIVE boot skeleton with the pending-saves door
 * (`GET /api/state-pending-saves`) and the runs index (`GET /api/runs`) fulfilled via
 * `page.route` with one run id: the card's Run cell and the Runs tab's row show that id
 * cut and titled the same way.
 */
import { expect, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential } from './helpers';

const RUN_ID = 'Zq3vK8mP2xL9wT4nR7bY1c';
const RUN_ID_SHOWN = 'Zq3vK8mP2xL9…';

const SAVE = {
  id: '41',
  status: 'failed',
  landed_status: null,
  run_id: RUN_ID,
  states: ['notes'],
  subjects: [
    {
      state: 'notes',
      subject: { target_kind: 'tool', target_name: 'studio_demo_echo', kind: 'thread', key: 't-1' },
    },
  ],
  calls: [],
  attempts: 1,
  last_error: 'ValueValidationError: record invalid under the state schema',
  failed_phase: 'records',
  created_at: '2026-08-01T00:00:00.000Z',
  failed_at: '2026-08-01T00:00:00.000Z',
};

const RUN = {
  runId: RUN_ID,
  kind: 'tool',
  door: 'api:tools',
  principal: 'studio-e2e',
  key: null,
  tool: 'studio_demo_echo',
  preset: null,
  version: null,
  outcome: 'success',
  error: null,
  startedAt: '2026-08-01T00:00:00.000Z',
  endedAt: '2026-08-01T00:00:00.100Z',
  costUsd: null,
  inputTokens: null,
  outputTokens: null,
  traceId: null,
  session: null,
  turn: null,
  interactionId: null,
  attempts: null,
  calls: null,
  connections: null,
  resumedInteractions: null,
};

async function serve(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/state-pending-saves',
    async (route) => {
      await route.fulfill({
        json: {
          data: {
            items: [SAVE],
            next_cursor: null,
            outstanding: 1,
            failed: 1,
            awaiting_outcome: 0,
            parked: 0,
          },
        },
      });
    },
  );
  await page.route(
    (url) => url.pathname === '/api/runs',
    async (route) => {
      await route.fulfill({ json: { data: { items: [RUN], next_cursor: null } } });
    },
  );
}

test.describe('', { tag: needs('kind:states') }, () => {
  test("a pending save's run id reads as the Runs tab's row shows the same id", async ({
    page,
  }) => {
    await seedCredential(page);
    await serve(page);

    await page.goto('/states');
    const card = page.locator('#state-pending-saves');
    const savedBy = card.getByRole('cell', { name: RUN_ID_SHOWN, exact: true });
    await expect(savedBy).toBeVisible();
    await expect(savedBy).toHaveAttribute('title', RUN_ID);

    await page.goto('/observability?tab=runs');
    const listed = page
      .getByTestId(`run-row-${RUN_ID}`)
      .getByRole('cell', { name: RUN_ID_SHOWN, exact: true });
    await expect(listed).toBeVisible();
    await expect(listed).toHaveAttribute('title', RUN_ID);
  });
});
