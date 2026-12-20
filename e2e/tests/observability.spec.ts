/**
 * Observability, against the LIVE boot skeleton, whose monitoring backend is the
 * seeded neutral demo backend the boot loads.
 *
 * Two kinds of leg:
 * - seeded — the seeded traces' runs-index rows (the boot writes them as the owner's runs)
 *   list on the Runs tab and open their traces through the real list and trace routes; a
 *   span's Resolved toggle goes through the real resolved route: the newest seeded trace's
 *   `summarise` step resolves to the seeded answer and its `follow_up` step references a
 *   record the backend does not hold (the 502 panel). These need the seeded backend this
 *   suite boots, so a target run leaves them out.
 * - forced — the runs index and the monitoring reads are fulfilled via `page.route` with
 *   fixed payloads, for what the boot does not hold: a trace whose first ERROR span is
 *   auto-selected, the waterfall and its span filter, the summary bar, the by-model card's
 *   unavailable state, and by-model captions wider than a phone's screen.
 */
import { expect, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential } from './helpers';
import {
  METRICS,
  METRICS_PATH,
  OWN_RUN,
  RUNS_PATH,
  stubObservability,
  TRACE_ID,
  TRACES_PATH,
} from './runs-stubs';

test.describe('', { tag: needs() }, () => {
  test('opening a run drills into the two-pane trace with the first ERROR span auto-selected', async ({
    page,
  }) => {
    await stubObservability(page);
    await page.goto('/observability?tab=runs');

    await page.getByTestId(`run-row-${OWN_RUN.runId}`).click();
    await page.waitForURL(new RegExp(`trace=${TRACE_ID}`));

    // Summary bar totals: overall status error (an error span exists), span count 3.
    const summary = page.getByTestId('trace-summary');
    await expect(summary).toBeVisible();
    await expect(summary).toContainText('error');
    // Assert the span-count on its OWN "Spans" stat cell, not any digit in the bar
    // (the cost total also contains a '3'), so the count assertion is real.
    const spansStat = summary
      .locator('div')
      .filter({ has: page.getByText('Spans', { exact: true }) })
      .last();
    await expect(spansStat.getByText('3', { exact: true })).toBeVisible();

    // Auto-selection lands on the earliest ERROR span — NOT the first root — so the
    // right-hand detail pane opens on `failing-tool`, and its waterfall row is current.
    await expect(page.getByTestId('span-detail')).toContainText('failing-tool');
    await expect(page.locator('[data-testid="waterfall-row"][data-span-id="err"]')).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(
      page.locator('[data-testid="waterfall-row"][data-span-id="root"]'),
    ).not.toHaveAttribute('aria-current', 'true');

    // The waterfall renders a bar per span, and the jump-to-error affordance is offered.
    await expect(page.getByTestId('waterfall-row')).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'Error' })).toBeVisible();

    // The span filter narrows the tree to matching spans only.
    await page.getByRole('textbox', { name: 'Filter spans' }).fill('generation');
    await expect(page.locator('[data-testid="waterfall-row"][data-span-id="gen"]')).toBeVisible();
    await expect(page.locator('[data-testid="waterfall-row"][data-span-id="err"]')).toHaveCount(0);
  });

  test('the by-model card shows the unavailable notice, not empty bars, when byModelAvailable is false', async ({
    page,
  }) => {
    await seedCredential(page);
    await page.route(
      (url) => url.pathname === METRICS_PATH,
      async (route) => {
        await route.fulfill({
          json: { data: { ...METRICS, byModel: [], byModelAvailable: false } },
        });
      },
    );
    await page.goto('/observability');

    await expect(
      page.getByText('Per-model breakdown is unavailable for this range.'),
    ).toBeVisible();
    // The unavailable notice replaces the bar list — no by-model bars are rendered.
    await expect(page.getByLabel('Cost by model')).toHaveCount(0);
  });

  /**
   * By-model rows whose captions are longer than a phone's content box: a large cost, a
   * ten-digit token count and a six-digit call count, under a model name longer than any
   * label column.
   */
  const WIDE_BY_MODEL = [
    {
      model: 'provider/an-exceptionally-long-model-identifier-with-a-dated-preview-suffix',
      calls: 123_456,
      cost: 98_765.43,
      totalTokens: 9_876_543_210,
      avgLatencyMs: 240,
    },
    { model: 'gpt-x', calls: 2, cost: 0.0123, totalTokens: 512, avgLatencyMs: 240 },
  ];

  for (const width of [320, 390] as const) {
    test.describe(`the by-model card at ${String(width)} px`, () => {
      test.use({ viewport: { width, height: 900 } });

      test('keeps every row, caption included, inside the card without scrolling sideways', async ({
        page,
      }) => {
        await seedCredential(page);
        await page.route(
          (url) => url.pathname === METRICS_PATH,
          async (route) => {
            await route.fulfill({ json: { data: { ...METRICS, byModel: WIDE_BY_MODEL } } });
          },
        );
        await page.goto('/observability');

        const list = page.getByRole('list', { name: 'Cost by model' });
        await expect(list.getByRole('listitem')).toHaveCount(WIDE_BY_MODEL.length);

        const escapes = await list.evaluate((root) => {
          const bound = root.getBoundingClientRect().right;
          return [...root.querySelectorAll('[role="listitem"] *')]
            .map((el) => ({ text: el.textContent, right: el.getBoundingClientRect().right }))
            .filter((box) => box.right > bound + 0.5)
            .map((box) => `${box.text} ends at ${String(box.right)} past ${String(bound)}`);
        });
        expect(escapes, 'a by-model row runs past its list').toEqual([]);

        const overflow = await page.evaluate(() => {
          const root = document.documentElement;
          return root.scrollWidth - root.clientWidth;
        });
        expect(
          overflow,
          `the dashboard overflows horizontally at ${String(width)} px`,
        ).toBeLessThanOrEqual(0);
      });
    });
  }

  /** The newest seeded trace: its `model` step records the generated message by reference to
   * the generation's recorded message, its `summarise` step references the generation's
   * answer, and its `follow_up` step references a record the backend does not hold. */
  const SEEDED_TRACE_ID = 'docs-demo-024';
  const MODEL_STEP_SPAN_ID = `${SEEDED_TRACE_ID}-model`;
  const SUMMARISE_SPAN_ID = `${SEEDED_TRACE_ID}-summarise`;
  const FOLLOW_UP_SPAN_ID = `${SEEDED_TRACE_ID}-follow-up`;
  const ROOT_SPAN_ID = `${SEEDED_TRACE_ID}-root`;
  /** The generation the `summarise` reference names. */
  const GENERATION_SPAN_ID = `${SEEDED_TRACE_ID}-gen`;
  /** The record id the `follow_up` reference names, which the backend does not hold. */
  const MISSING_OBSERVATION_ID = 'docs-demo-not-recorded';
  /** The generation answer the `summarise` reference points at, as the seed records it. */
  const SEEDED_ANSWER =
    'The outage began at 09:12 when the cache tier stopped answering; service recovered at 09:40.';
  function resolvedPath(spanId: string): string {
    return `${TRACES_PATH}/${SEEDED_TRACE_ID}/spans/${spanId}/resolved`;
  }

  const declared = needs('setting:monitoring-seed');

  test.describe('over the seeded monitoring backend', { tag: declared }, () => {
    test("the newest seeded run lists as the owner's own row and opens its trace", async ({
      page,
    }) => {
      await seedCredential(page);
      const listRead = page.waitForResponse(
        (response) => new URL(response.url()).pathname === RUNS_PATH,
      );
      await page.goto('/observability?tab=runs');
      expect((await listRead).status()).toBe(200);

      // The newest row naming the trace: a kept database holds an earlier day's seed beside it.
      const row = page.locator(`[data-trace-id="${SEEDED_TRACE_ID}"]`).first();
      await expect(row).toBeVisible();
      await expect(row).toContainText('model_call');
      await expect(row).toContainText('Model call');
      await expect(row).toContainText('api:tools');

      const traceRead = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === `${TRACES_PATH}/${SEEDED_TRACE_ID}/trace`,
      );
      await row.click();
      expect((await traceRead).status()).toBe(200);
      await expect(page.getByTestId('trace-summary')).toBeVisible();
      await expect(
        page.locator(`[data-testid="waterfall-row"][data-span-id="${ROOT_SPAN_ID}"]`),
      ).toBeVisible();
    });

    test('a recorded reference opens resolved through the real resolved route', async ({
      page,
    }) => {
      await seedCredential(page);
      await page.goto(`/observability?tab=runs&trace=${SEEDED_TRACE_ID}`);

      await page
        .locator(`[data-testid="waterfall-row"][data-span-id="${SUMMARISE_SPAN_ID}"]`)
        .click();
      const detail = page.getByTestId('span-detail');
      await expect(detail).toContainText('summarise');
      await expect(detail).toContainText('Recorded with 1 reference to other steps.');
      await expect(detail.getByRole('radio', { name: 'As recorded' })).toBeChecked();

      const resolvedRead = page.waitForResponse(
        (response) => new URL(response.url()).pathname === resolvedPath(SUMMARISE_SPAN_ID),
      );
      await detail.getByRole('radio', { name: 'Resolved' }).click();
      const response = await resolvedRead;
      expect(response.status()).toBe(200);
      expect(new URL(response.url()).searchParams.get('field')).toBe('input');
      await expect(detail).toContainText('Full value assembled from 1 reference.');
      await expect(detail.getByTestId('resolved-tree')).toContainText(SEEDED_ANSWER);
    });

    test('a reference step selected after other steps opens As recorded, its reference shown in full', async ({
      page,
    }) => {
      await seedCredential(page);
      await page.goto(`/observability?tab=runs&trace=${SEEDED_TRACE_ID}`);
      const detail = page.getByTestId('span-detail');
      const row = (spanId: string) =>
        page.locator(`[data-testid="waterfall-row"][data-span-id="${spanId}"]`);

      // A step without references first, then the reference step.
      await row(ROOT_SPAN_ID).click();
      await expect(detail).toContainText('model_call');
      await expect(detail).not.toContainText('Recorded with');
      await row(SUMMARISE_SPAN_ID).click();
      await expect(detail).toContainText('Recorded with 1 reference to other steps.');
      await expect(detail.getByRole('radio', { name: 'As recorded' })).toBeChecked();
      // As recorded, the reference object shows its key, the span id and the pointer.
      await expect(detail).toContainText('$tai42_ref');
      await expect(detail).toContainText(GENERATION_SPAN_ID);
      await expect(detail).toContainText('/0/parts/0/content');

      // Resolved on one step does not carry to the next: no read is sent for it.
      const summariseResolved = page.waitForResponse(
        (response) => new URL(response.url()).pathname === resolvedPath(SUMMARISE_SPAN_ID),
      );
      await detail.getByRole('radio', { name: 'Resolved' }).click();
      expect((await summariseResolved).status()).toBe(200);
      await expect(detail).toContainText('Full value assembled from 1 reference.');
      let followUpReads = 0;
      page.on('request', (request) => {
        if (new URL(request.url()).pathname === resolvedPath(FOLLOW_UP_SPAN_ID)) followUpReads += 1;
      });
      await row(FOLLOW_UP_SPAN_ID).click();
      await expect(detail).toContainText('follow_up');
      await expect(detail.getByRole('radio', { name: 'As recorded' })).toBeChecked();
      await expect(detail).toContainText(MISSING_OBSERVATION_ID);
      expect(followUpReads).toBe(0);
    });

    test('a model step shows each reference it records deep in its output As recorded', async ({
      page,
    }) => {
      await seedCredential(page);
      await page.goto(`/observability?tab=runs&trace=${SEEDED_TRACE_ID}`);

      await page
        .locator(`[data-testid="waterfall-row"][data-span-id="${MODEL_STEP_SPAN_ID}"]`)
        .click();
      const detail = page.getByTestId('span-detail');
      await expect(detail).toContainText('Recorded with 5 references to other steps.');
      await expect(detail.getByRole('radio', { name: 'As recorded' })).toBeChecked();
      // Each reference sits six levels into the step's output (the update's message
      // fields); the tree opens to it, showing the span id and the pointer it names.
      await expect(detail.getByText('$tai42_ref:')).toHaveCount(5);
      await expect(detail.getByText(`"${GENERATION_SPAN_ID}"`)).toHaveCount(5);
      for (const member of [
        'additional_kwargs',
        'response_metadata',
        'tool_calls',
        'invalid_tool_calls',
        'usage_metadata',
      ]) {
        await expect(detail).toContainText(`/tai42.message/${member}`);
      }
    });

    test('a reference to a record the backend does not hold answers the missing-value panel', async ({
      page,
    }) => {
      await seedCredential(page);
      await page.goto(`/observability?tab=runs&trace=${SEEDED_TRACE_ID}`);

      await page
        .locator(`[data-testid="waterfall-row"][data-span-id="${FOLLOW_UP_SPAN_ID}"]`)
        .click();
      const detail = page.getByTestId('span-detail');
      await expect(detail).toContainText('follow_up');
      await expect(detail).toContainText('Recorded with 1 reference to other steps.');

      const resolvedRead = page.waitForResponse(
        (response) => new URL(response.url()).pathname === resolvedPath(FOLLOW_UP_SPAN_ID),
      );
      await detail.getByRole('radio', { name: 'Resolved' }).click();
      expect((await resolvedRead).status()).toBe(502);
      const panel = detail.getByRole('alert');
      await expect(panel).toContainText(
        'A referenced value is missing from the monitoring backend:',
      );

      // "Show as recorded" returns to the value as it was recorded.
      await panel.getByRole('button', { name: 'Show as recorded' }).click();
      await expect(detail.getByRole('alert')).toHaveCount(0);
      await expect(detail.getByRole('radio', { name: 'As recorded' })).toBeChecked();
    });
  });
});
