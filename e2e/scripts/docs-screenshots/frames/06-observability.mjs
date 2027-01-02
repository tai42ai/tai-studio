/**
 * The Dashboard screen: the docs-demo monitoring backend's seeded traces, and the runs-index rows
 * its seed writes for them and for a member's preset runs.
 *
 * - dashboard — the observability Dashboard (`GET /api/observability/metrics`): the seeded
 *   docs-demo monitoring backend gives it a real trend chart AND a by-model breakdown.
 * - dashboard-by-model-unavailable — the same Dashboard with the by-model card in its degraded
 *   state, via a forced `byModelAvailable:false` payload the live backend never returns.
 * - runs — the Dashboard's Runs tab over the runs index, its dates set to the day before the
 *   capture: the owner's own rows read whole, each opening its trace, beside a member's runs of
 *   the demo presets, read as facts only.
 * - runs-error — the same Runs tab over a failed run (forced: every seeded run succeeds), its
 *   Outcome cell's Error disclosure open on the failure's text, the table scrolled sideways to
 *   the text's end.
 * - trace-llm-parts — the newest seeded trace's model-call span: its input and output messages in
 *   the parts view (the user prompt, the assistant text and the "finish: stop" footer).
 * - trace-references-recorded / -resolved — the newest seeded trace's `summarise` step, whose
 *   input holds one reference to the model call's answer: the value as recorded (the reference
 *   with its span id and pointer in the tree), then resolved through the real resolved route.
 * - trace-reference-missing — the same trace's `follow_up` step, whose reference names a record
 *   the backend does not hold: the resolved route answers 502 and the missing-value panel
 *   renders.
 */
/** @import { Page } from '@playwright/test' */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { WAIT_TIMEOUT } from '../shared/capture-target.mjs';
import { FRAMED_SESSION_OWNER } from '../shared/framed-session.mjs';
import { stubGet } from '../shared/route-stubs.mjs';

// A forced dashboard-metrics payload for the by-model UNAVAILABLE state: the live
// demo backend returns real model activity, so `byModelAvailable` is never `false`
// there. Full shape (decoded by the hand-written `dashboardMetrics` schema) with an
// empty breakdown flagged unavailable; the summary and trend series stay truthful.
const BY_MODEL_UNAVAILABLE_METRICS = {
  summary: {
    totalRuns: 2,
    totalCost: 0.0123,
    totalTokens: 512,
    averageLatencyMs: 240,
    avgCostPerRun: 0.006,
    avgTokensPerRun: 256,
    timeToFirstTokenMs: null,
  },
  timeSeries: [
    {
      bucket: '2026-08-01T00:00:00.000Z',
      runs: 2,
      cost: 0.0123,
      avgLatencyMs: 240,
      totalTokens: 512,
    },
  ],
  byModel: [],
  byModelAvailable: false,
  granularity: 'day',
};

/** The failed run of the `runs-error` frame, beside a run that succeeded (forced). */
const FAILED_RUN_ID = 'run-docs-failed';

const RUNS_WITH_ERROR = {
  items: [
    {
      runId: FAILED_RUN_ID,
      traceId: null,
      kind: 'model-call',
      door: 'api:tools',
      tool: 'model_call',
      preset: 'status_summary',
      version: 1,
      outcome: 'error',
      error:
        'The model provider refused the call: the image at https://example.com/status-chart.png could not be read (HTTP 404).',
      principal: FRAMED_SESSION_OWNER,
      key: null,
      session: null,
      turn: null,
      startedAt: '2026-12-03T14:20:00Z',
      endedAt: '2026-12-03T14:20:03Z',
      costUsd: 0.0031,
      inputTokens: 412,
      outputTokens: 0,
      interactionId: null,
      resumedInteractions: null,
      attempts: null,
      calls: null,
      connections: null,
    },
    {
      runId: 'run-docs-done',
      traceId: null,
      kind: 'model-call',
      door: 'api:tools',
      tool: 'model_call',
      preset: 'status_summary',
      version: 1,
      outcome: 'success',
      error: null,
      principal: FRAMED_SESSION_OWNER,
      key: null,
      session: null,
      turn: null,
      startedAt: '2026-12-03T14:05:00Z',
      endedAt: '2026-12-03T14:05:04Z',
      costUsd: 0.0089,
      inputTokens: 1204,
      outputTokens: 96,
      interactionId: null,
      resumedInteractions: null,
      attempts: null,
      calls: null,
      connections: null,
    },
  ],
  next_cursor: null,
};

// The newest seeded docs-demo trace: its model call records its prompt and answer in the
// GenAI parts shape, its `summarise` step references that answer, and its `follow_up` step
// references a record no trace holds.
const SEEDED_TRACE_ID = 'docs-demo-024';

const SEEDED_TRACE_PATH = `/observability?tab=runs&trace=${SEEDED_TRACE_ID}`;

/** The Runs tab over the whole UTC day before the capture, where the newest seeded rows start. */
function dayBeforePath() {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const dayBefore = new Date(today);
  dayBefore.setUTCDate(today.getUTCDate() - 1);
  return `/observability?tab=runs&from=${dayBefore.toISOString()}&to=${today.toISOString()}`;
}

/**
 * The waterfall row of the seeded trace's span `suffix`.
 *
 * @param {string} suffix
 */
const seededSpanRow = (suffix) =>
  `[data-testid="waterfall-row"][data-span-id="${SEEDED_TRACE_ID}-${suffix}"]`;

// The newest seeded trace's prompt, the model call's input message.
const SEEDED_PROMPT = 'Summarise the incident timeline for the service outage.';

// The pointer of the `summarise` step's reference into the model call's answer.
const SEEDED_REFERENCE_POINTER = '/0/parts/0/content';

/**
 * Select the seeded trace's span `suffix` and wait until its detail pane shows every one of `texts`.
 *
 * @param {Page} page
 * @param {string} suffix
 * @param {...string} texts
 */
async function openSeededSpan(page, suffix, ...texts) {
  await page.locator(seededSpanRow(suffix)).click();
  for (const text of texts) {
    await page
      .getByTestId('span-detail')
      .getByText(text)
      .first()
      .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
  }
}

/**
 * Choose the span detail's "Resolved" view and wait until it shows `text`.
 *
 * @param {Page} page
 * @param {string} text
 */
async function showResolved(page, text) {
  const detail = page.getByTestId('span-detail');
  await detail.getByRole('radio', { name: 'Resolved' }).click();
  await detail.getByText(text).first().waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
}

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    name: 'dashboard',
    path: '/observability',
    // The trend AreaChart renders only with a non-empty time series (real seeded
    // data), so its aria-label is proof the Dashboard is populated, not zeroed.
    wait: '[aria-label^="Runs over time"]',
    // Also require the by-model breakdown (a non-empty `byModel` result) so the
    // shot always carries both the trend and the "Cost by model" bars.
    action: async (page) => {
      await page
        .locator('[aria-label="Cost by model"]')
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    name: 'dashboard-by-model-unavailable',
    path: '/observability',
    // The by-model card's degraded state: the notice text is the populated signal,
    // proving the card resolved to the unavailable branch rather than empty bars.
    wait: 'text=Per-model breakdown is unavailable for this range.',
    // Force the metrics fetch to a payload the live backend never returns, so the
    // unavailable branch renders deterministically (same override the e2e spec uses).
    // Matched on the pathname: the request carries a range query string.
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/observability/metrics',
        (route) => route.fulfill({ json: { data: BY_MODEL_UNAVAILABLE_METRICS } }),
      );
    },
    // The card sits below the fold; centre the notice so the shot shows it.
    action: async (page) => {
      await page
        .getByText('Per-model breakdown is unavailable for this range.')
        .evaluate((el) => el.scrollIntoView({ block: 'center' }));
    },
  },
  {
    // The runs the seeding and the earlier frames make are of the capture's own day, as many
    // as they are, and would fill the page above the seeded rows: the address's dates leave
    // them out, so the seeded rows stand under the page's head, the last one facts only.
    name: 'runs',
    path: dayBeforePath(),
    wait: `[data-trace-id="${SEEDED_TRACE_ID}"]`,
    action: async (page) => {
      await page
        .getByTestId('run-row-facts')
        .first()
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // The Runs tab over a failed run beside one that succeeded (forced: every seeded run
    // succeeds), the failed row's Error disclosure open on the failure's text. The table is
    // wider than its card, so it is scrolled sideways until the text is whole.
    name: 'runs-error',
    path: '/observability?tab=runs',
    wait: `[data-run-id="${FAILED_RUN_ID}"]`,
    setup: (page) => stubGet(page, '/api/runs', RUNS_WITH_ERROR),
    action: async (page) => {
      const row = page.locator(`[data-run-id="${FAILED_RUN_ID}"]`);
      await row.locator('summary', { hasText: 'Error' }).click();
      const text = row.getByText('could not be read (HTTP 404)', { exact: false });
      await text.waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await text.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
      await page.mouse.move(0, 0);
    },
  },
  {
    name: 'trace-llm-parts',
    path: SEEDED_TRACE_PATH,
    wait: seededSpanRow('gen'),
    action: async (page) => {
      await openSeededSpan(page, 'gen', SEEDED_PROMPT, 'finish: stop');
    },
  },
  {
    name: 'trace-references-recorded',
    path: SEEDED_TRACE_PATH,
    wait: seededSpanRow('summarise'),
    action: async (page) => {
      await openSeededSpan(
        page,
        'summarise',
        'Recorded with 1 reference to other steps.',
        SEEDED_REFERENCE_POINTER,
      );
    },
  },
  {
    name: 'trace-references-resolved',
    path: SEEDED_TRACE_PATH,
    wait: seededSpanRow('summarise'),
    action: async (page) => {
      await openSeededSpan(page, 'summarise', 'Recorded with 1 reference to other steps.');
      await showResolved(page, 'Full value assembled from 1 reference.');
    },
  },
  {
    name: 'trace-reference-missing',
    path: SEEDED_TRACE_PATH,
    wait: seededSpanRow('follow-up'),
    action: async (page) => {
      await openSeededSpan(page, 'follow-up', 'Recorded with 1 reference to other steps.');
      await showResolved(page, 'A referenced value is missing from the monitoring backend');
    },
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
