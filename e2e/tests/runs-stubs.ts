/**
 * The runs index's rows and the monitoring reads the observability suites serve through
 * `page.route`: the caller's own rows whole, another principal's as its facts, the trace an
 * own row opens and the dashboard's metrics.
 */
import { expect, type Page } from '@playwright/test';

import { presetRecord, seedCredential } from './helpers';
import { stubRead } from './session-stubs';

export const RUNS_PATH = '/api/runs';
export const RUNS_EXPORT_PATH = '/api/runs/export';
export const TRACES_PATH = '/api/observability/runs';
export const METRICS_PATH = '/api/observability/metrics';
export const TRACE_ID = 'trace-with-error';

/** The caller's own run, read whole, with a trace to open. */
export const OWN_RUN = {
  runId: 'Zq3vK8mP2xL9wT4nR7bY1c',
  kind: 'tool',
  door: 'api:tools',
  principal: 'alice',
  key: 'key-owned',
  tool: 'summarize',
  preset: null,
  version: null,
  outcome: 'success',
  error: null,
  startedAt: '2026-08-01T00:00:00.000Z',
  endedAt: '2026-08-01T00:00:00.240Z',
  costUsd: 0.0123,
  inputTokens: 400,
  outputTokens: 112,
  traceId: TRACE_ID,
  session: null,
  turn: null,
  interactionId: null,
  attempts: [{ attempt: 1, outcome: 'success' }],
  calls: [],
  connections: [],
  resumedInteractions: null,
};

/** The caller's own failed turn of a session, with one nested call and no trace. */
export const TURN_RUN = {
  ...OWN_RUN,
  runId: 'Hd5sQ1jN8kV3mB6zC0fW7x',
  kind: 'turn',
  door: 'api:sessions',
  tool: null,
  outcome: 'error',
  error: `turn refused: the model's quota is spent\nrequest ${'0123456789abcdef'.repeat(8)}`,
  startedAt: '2026-07-31T23:59:00.000Z',
  endedAt: '2026-07-31T23:59:09.000Z',
  traceId: null,
  session: 'ses-e2e',
  turn: 4,
  calls: [
    {
      call_id: 'call-1',
      name: 'search',
      arguments_digest: 'digest-1',
      ok: true,
      result: null,
      attempts: [{ attempt: 1, outcome: 'success' }],
      cost_usd: 0.002,
      connection: { connection_id: 'connection-1', shared: true },
    },
  ],
  connections: [{ connection_id: 'connection-1', shared: true }],
};

/** The preset the stubs list, and {@link FACTS_RUN} ran. */
export const PRESET = 'shared-digest';

/** Another principal's run of a preset the caller reads: its facts alone. */
export const FACTS_RUN = {
  kind: 'tool',
  door: 'mcp',
  preset: PRESET,
  outcome: 'error',
  costUsd: null,
  inputTokens: null,
  outputTokens: null,
  startedAt: '2026-08-01T00:01:00.000Z',
  endedAt: '2026-08-01T00:01:00.050Z',
};

const RUNS_PAGE = { items: [FACTS_RUN, OWN_RUN, TURN_RUN], next_cursor: null };

/** A three-span trace whose ERROR span is NOT the first root — proves first-error select. */
const TRACE = {
  traceId: TRACE_ID,
  timestamp: '2026-08-01T00:00:00.000Z',
  tags: ['prod'],
  totalCost: 0.0123,
  input: 'hello',
  output: 'world',
  metadata: null,
  spans: [
    {
      id: 'root',
      parentId: null,
      traceId: TRACE_ID,
      name: 'run-root',
      kind: 'CHAIN',
      level: null,
      statusMessage: null,
      start: '2026-08-01T00:00:00.000Z',
      end: '2026-08-01T00:00:00.100Z',
      model: null,
      inputTokens: null,
      outputTokens: null,
      totalTokens: null,
      metadata: null,
      input: 'hello',
      output: 'world',
    },
    {
      id: 'gen',
      parentId: 'root',
      traceId: TRACE_ID,
      name: 'generation-step',
      kind: 'LLM',
      level: null,
      statusMessage: null,
      start: '2026-08-01T00:00:00.010Z',
      end: '2026-08-01T00:00:00.040Z',
      model: 'gpt-x',
      inputTokens: 5,
      outputTokens: 7,
      totalTokens: null,
      metadata: null,
      input: [{ role: 'user', parts: [{ type: 'text', content: 'p' }] }],
      output: [
        { role: 'assistant', parts: [{ type: 'text', content: 'c' }], finish_reason: 'stop' },
      ],
    },
    {
      id: 'err',
      parentId: 'root',
      traceId: TRACE_ID,
      name: 'failing-tool',
      kind: 'TOOL',
      level: 'ERROR',
      statusMessage: 'boom',
      start: '2026-08-01T00:00:00.050Z',
      end: '2026-08-01T00:00:00.060Z',
      model: null,
      inputTokens: null,
      outputTokens: null,
      totalTokens: null,
      metadata: null,
      input: { query: 'q' },
      output: null,
    },
  ],
};

export const METRICS = {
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
  byModel: [{ model: 'gpt-x', calls: 2, cost: 0.0123, totalTokens: 512, avgLatencyMs: 240 }],
  byModelAvailable: true,
  granularity: 'day',
};

/** Serve the runs index, the presets its filter lists and the monitoring reads before the SPA boots. */
export async function stubObservability(page: Page): Promise<void> {
  await seedCredential(page);
  await stubRead(page, METRICS_PATH, { data: METRICS });
  await stubRead(page, RUNS_PATH, { data: RUNS_PAGE });
  await stubRead(page, '/api/presets', { data: [presetRecord(PRESET, 'alice')] });
  await stubRead(page, `${TRACES_PATH}/${TRACE_ID}/trace`, { data: TRACE });
}

/** Collect every runs-index read the page sends. */
export function recordRunsReads(page: Page): URL[] {
  const reads: URL[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === RUNS_PATH) reads.push(url);
  });
  return reads;
}

/** Open the Runs tab on the served rows, the error and the nested calls of the caller's turn disclosed. */
export async function openRunsTab(page: Page): Promise<void> {
  await stubObservability(page);
  await page.goto('/observability?tab=runs');
  const turn = page.getByTestId(`run-row-${TURN_RUN.runId}`);
  await turn.locator('summary', { hasText: 'Error' }).click();
  await expect(turn.getByText(TURN_RUN.error)).toBeVisible();
  await turn.getByText('1 call', { exact: true }).click();
  await expect(page.getByRole('cell', { name: 'search', exact: true })).toBeVisible();
}
