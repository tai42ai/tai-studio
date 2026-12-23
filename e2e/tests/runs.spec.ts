/**
 * The Dashboard's Runs tab over the runs index, against the LIVE boot skeleton.
 *
 * Two kinds of leg:
 * - live — the trace view's `404` for a trace the caller does not read, printed as the
 *   server words it.
 * - forced — the index, its export, the presets and the trace are fulfilled via `page.route`
 *   with fixed payloads, for what the boot does not hold: the tab's scope (the caller's own
 *   row whole, another principal's as its facts, no drill-in on a facts row), the window and
 *   each filter as the index reads them, the reads a page costs, the empty page's text, the
 *   two exports and the server's `413` text, and the View link's way to a trace and back.
 */
import { readFile } from 'node:fs/promises';

import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential } from './helpers';
import {
  OWN_RUN,
  PRESET,
  recordRunsReads,
  RUNS_EXPORT_PATH,
  RUNS_PATH,
  stubObservability,
  TRACE_ID,
  TRACES_PATH,
} from './runs-stubs';

const DAY_MS = 86_400_000;

test.describe('', { tag: needs() }, () => {
  test('a range preset writes the relative window to the URL and reads the index from an instant', async ({
    page,
  }) => {
    await stubObservability(page);
    const reads = recordRunsReads(page);
    await page.goto('/observability?tab=runs');

    const picker = page.getByRole('group', { name: 'Run time range' });
    await expect(picker).toBeVisible();
    await page.getByRole('button', { name: 'Last 7 days' }).click();

    // The preset commits its token to the URL (source of truth) and the status line reads back.
    await expect(page).toHaveURL(/[?&]from=7d(&|$)/);
    await expect(picker.getByRole('button', { name: 'Last 7 days' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(picker.getByRole('status')).toContainText('Last 7 days');
    // The index reads instants only: the token reaches it as the instant seven days back.
    await expect
      .poll(() =>
        reads.some((read) => {
          const from = Date.parse(read.searchParams.get('from') ?? '');
          return Math.abs(Date.now() - 7 * DAY_MS - from) < DAY_MS / 24;
        }),
      )
      .toBe(true);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`the tab's scope (${scheme})`, () => {
      test.use({ colorScheme: scheme });

      test("shows the caller's own row whole and another principal's as its facts, with no drill-in on it", async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await stubObservability(page);
        await page.goto('/observability?tab=runs');

        const own = page.getByTestId(`run-row-${OWN_RUN.runId}`);
        await expect(own).toBeVisible();
        for (const text of ['alice', 'key-owned', 'summarize', 'api:tools', 'Success']) {
          await expect(own).toContainText(text);
        }
        const facts = page.getByTestId('run-row-facts');
        await expect(facts).toContainText('shared-digest');
        await expect(facts).toContainText('Error');
        await expect(facts).not.toContainText('alice');
        await expect(facts).not.toHaveAttribute('tabindex');

        await facts.click();
        await expect(page).not.toHaveURL(/trace=/);

        const results = await new AxeBuilder({ page }).include('table').analyze();
        expect(results.violations).toEqual([]);
      });
    });
  }

  for (const { name, query } of [
    { name: 'the default window', query: '' },
    { name: 'an outcome filter', query: '&outcome=aborted' },
  ]) {
    test(`an empty page under ${name} says no run matches the filters`, async ({ page }) => {
      await stubObservability(page);
      await page.route(
        (url) => url.pathname === RUNS_PATH,
        async (route) => {
          await route.fulfill({ json: { data: { items: [], next_cursor: null } } });
        },
      );
      await page.goto(`/observability?tab=runs${query}`);

      await expect(page.getByText('No runs match the current filters.')).toBeVisible();
    });
  }

  /** Each filter of the bar: how a person sets it, and the parameter it reaches the index by. */
  const FILTERS: readonly {
    readonly name: string;
    readonly value: string;
    readonly set: (page: Page) => Promise<void>;
  }[] = [
    {
      name: 'principal',
      value: 'alice',
      set: (page) => page.getByRole('textbox', { name: 'Principal', exact: true }).fill('alice'),
    },
    {
      name: 'preset',
      value: PRESET,
      set: async (page) => {
        await page.getByRole('combobox', { name: 'Preset', exact: true }).click();
        await page.getByRole('option', { name: PRESET, exact: true }).click();
      },
    },
    {
      name: 'session',
      value: 'ses-e2e',
      set: (page) => page.getByRole('textbox', { name: 'Session', exact: true }).fill('ses-e2e'),
    },
    {
      name: 'outcome',
      value: 'parked',
      set: async (page) => {
        await page.getByRole('combobox', { name: 'Outcome', exact: true }).click();
        await page.getByRole('option', { name: 'Parked', exact: true }).click();
      },
    },
  ];

  for (const { name, value, set } of FILTERS) {
    test(`the ${name} filter reaches the index once applied, and Clear filters drops it`, async ({
      page,
    }) => {
      await stubObservability(page);
      const reads = recordRunsReads(page);
      await page.goto('/observability?tab=runs');
      await expect(page.getByTestId(`run-row-${OWN_RUN.runId}`)).toBeVisible();

      await set(page);
      expect(reads.map((read) => read.searchParams.get(name))).toEqual([null]);
      await page.getByRole('button', { name: 'Apply', exact: true }).click();

      await expect(page).toHaveURL((url) => url.searchParams.get(name) === value);
      await expect
        .poll(() => reads.map((read) => read.searchParams.get(name)))
        .toEqual([null, value]);

      await page.getByRole('button', { name: 'Clear filters' }).click();
      await expect(page).toHaveURL((url) => !url.searchParams.has(name));
    });
  }

  test('each page shown costs one read, after the cursor of the page before it', async ({
    page,
  }) => {
    await stubObservability(page);
    const pages = [
      { cursor: null, run: 'page-one', next: 'cursor-1' },
      { cursor: 'cursor-1', run: 'page-two', next: 'cursor-2' },
      { cursor: 'cursor-2', run: 'page-three', next: null },
    ];
    await page.route(
      (url) => url.pathname === RUNS_PATH,
      async (route) => {
        const cursor = new URL(route.request().url()).searchParams.get('cursor');
        const served = pages.find((each) => each.cursor === cursor);
        if (served === undefined) throw new Error(`no page after the cursor ${String(cursor)}`);
        const items = [{ ...OWN_RUN, runId: served.run }];
        await route.fulfill({ json: { data: { items, next_cursor: served.next } } });
      },
    );
    const reads = recordRunsReads(page);
    await page.goto('/observability?tab=runs');

    const more = page.getByRole('button', { name: 'Load more' });
    for (const [index, { run, next }] of pages.entries()) {
      await expect(page.getByTestId(`run-row-${run}`)).toBeVisible();
      expect(reads.map((read) => read.searchParams.get('cursor'))).toEqual(
        pages.slice(0, index + 1).map(({ cursor }) => cursor),
      );
      if (next !== null) await more.click();
    }

    await expect(more).toHaveCount(0);
    // Every page is read under the window the first one resolved.
    expect(new Set(reads.map((read) => read.searchParams.get('from'))).size).toBe(1);
  });

  test("Export downloads the same filters and a refused export shows the server's 413 text", async ({
    page,
  }) => {
    const text = 'the export exceeds TAI_RUNS_EXPORT_MAX_ROWS (10000); narrow the filters';
    await stubObservability(page);
    const exports: URL[] = [];
    await page.route(
      (url) => url.pathname === RUNS_EXPORT_PATH,
      async (route) => {
        exports.push(new URL(route.request().url()));
        await route.fulfill({ status: 413, json: { error: text } });
      },
    );
    await page.goto('/observability?tab=runs&from=2026-07-01T00:00:00.000Z&outcome=error');
    await expect(page.getByTestId(`run-row-${OWN_RUN.runId}`)).toBeVisible();

    await page.getByRole('button', { name: 'Export CSV' }).click();

    await expect(page.getByText(text)).toBeVisible();
    expect(exports).toHaveLength(1);
    const [read] = exports;
    expect(read?.searchParams.get('from')).toBe('2026-07-01T00:00:00.000Z');
    expect(read?.searchParams.get('outcome')).toBe('error');
    expect(read?.searchParams.get('format')).toBe('csv');
  });

  test('Export JSON downloads the rows of the same filters as runs.json', async ({ page }) => {
    const rows = [OWN_RUN];
    await stubObservability(page);
    const exports: URL[] = [];
    await page.route(
      (url) => url.pathname === RUNS_EXPORT_PATH,
      async (route) => {
        exports.push(new URL(route.request().url()));
        await route.fulfill({ json: rows });
      },
    );
    await page.goto('/observability?tab=runs&outcome=success');
    await expect(page.getByTestId(`run-row-${OWN_RUN.runId}`)).toBeVisible();

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export JSON' }).click();

    const file = await download;
    expect(file.suggestedFilename()).toBe('runs.json');
    expect(JSON.parse(await readFile(await file.path(), 'utf8'))).toEqual(rows);
    expect(
      exports.map(({ searchParams }) => [searchParams.get('format'), searchParams.get('outcome')]),
    ).toEqual([['json', 'success']]);
  });

  test("a row's View link opens its trace from the keyboard, and Back to runs keeps the filters and the focus", async ({
    page,
  }) => {
    await stubObservability(page);
    await page.goto('/observability?tab=runs&outcome=success');

    const own = page.getByTestId(`run-row-${OWN_RUN.runId}`);
    await own.getByRole('link', { name: 'View', exact: true }).press('Enter');

    await expect(page).toHaveURL((url) => url.searchParams.get('trace') === TRACE_ID);
    await expect(page.getByTestId('trace-summary')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Trace', exact: true })).toBeFocused();

    await page.getByRole('button', { name: 'Back to runs' }).press('Enter');
    await expect(own.getByRole('link', { name: 'View', exact: true })).toBeFocused();
    await expect(page).toHaveURL(
      ({ searchParams }) => !searchParams.has('trace') && searchParams.get('outcome') === 'success',
    );
  });

  test("the trace view prints the server's 404 for a trace the caller does not read", async ({
    page,
  }) => {
    await seedCredential(page);
    const traceId = 'not-a-trace-of-yours';
    const read = page.waitForResponse(
      (response) => new URL(response.url()).pathname === `${TRACES_PATH}/${traceId}/trace`,
    );
    await page.goto(`/observability?tab=runs&trace=${traceId}`);

    expect((await read).status()).toBe(404);
    await expect(page.getByText('Trace not available')).toBeVisible();
    await expect(page.getByText(`trace ${traceId} is not yours or does not exist`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  });
});
