/**
 * The state-binding docs frames, captured against the LIVE boot skeleton. Twin of the
 * states-shots pipeline: it seeds one state, one state-template document carrying
 * template jq (two `input` programs, one declaring params, and an `update`), attaches
 * it, then captures the new screens in BOTH themes at 1440×900 —
 *
 *   - the state-template screen's Template tab (its Read policy section for a `free`
 *     and for a `programs` template) and its Jq tab (read-only document view),
 *   - the states master list,
 *   - a platform door screen (the preset create dialog) with the State binding section
 *     expanded, in four editor states: empty, a state attached (subject + attach-on-use
 *     hint), an update's adapter mapping, and an input injection whose program declares
 *     params (the required params jq),
 *   - a stored preset's New version dialog whose binding carries a params jq its program
 *     no longer declares (the template was replaced after the save), showing the field's
 *     error.
 *
 * The PNGs land in `STATE_BINDING_SHOTS_DIR` (default: the gitignored `test-results/`),
 * so a reviewer can point it at any directory for out-of-tree evidence. Each frame
 * runs its `action` (if any) THEN waits on a POPULATED signal, and refuses to ship an
 * error card. Fixtures use a domain-agnostic accumulator vocabulary (counters/tally/
 * bump), never a business scenario.
 *
 * These screens read the state-template + door `state_binding` surfaces: the spec is
 * born-red until the composed backend serves them, then green.
 */
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  request as apiRequest,
  test,
} from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { BASE_URL } from '../playwright.config';
import { API_KEY, gone, ok, seedCredential } from './helpers';

const VIEWPORT = { width: 1440, height: 900 } as const;

const OUT_DIR =
  process.env.STATE_BINDING_SHOTS_DIR ??
  fileURLToPath(new URL('../test-results/state-binding-shots', import.meta.url));

const STATE = 'counters';
const TEMPLATE = 'tally';
const SUBJECT_EXPR = '.subject_id';
const BASE_TOOL = 'studio_demo_echo';

/** A second state whose `programs` template is replaced under a stored preset binding. */
const WINDOW_STATE = 'windowed-tallies';
const WINDOW_TEMPLATE = 'tally-window';
const WINDOW_PRESET = 'tally-window-since';
const ERROR_CARD = '[role="alert"]:has-text("Something went wrong")';

/** Seed a state + a state-template carrying template jq, and attach it. Idempotent. */
async function seedBindingFixture(api: APIRequestContext): Promise<void> {
  await ok(
    await api.put(`/api/states/${STATE}`, {
      data: {
        declaration: {
          name: STATE,
          description: 'One document per subject — a running tally.',
          schema: {
            type: 'object',
            properties: { label: { type: 'string', title: 'Label' } },
          },
          subject_kinds: ['item'],
          default_subject_kind: 'item',
        },
      },
    }),
    'declare state',
  );

  await ok(
    await api.put(`/api/state-templates/${TEMPLATE}?replace=true`, {
      data: {
        document: {
          kind: 'state-template',
          name: TEMPLATE,
          description: 'A running tally.',
          schema: { type: 'object', properties: { total: { type: 'number', title: 'Total' } } },
          parameters: {},
          regimes: [{ path: ['total'], regime: 'single' }],
          template_jq: {
            current: {
              description: 'The running total.',
              purpose: 'input',
              params: [],
              jq: { content: '.total' },
            },
            since: {
              description: 'The total added since a starting point.',
              purpose: 'input',
              params: ['start'],
              jq: { content: '.total - $params.start' },
            },
            bump: {
              description: 'Add to the total.',
              purpose: 'update',
              params: ['total'],
              reads: [],
              writes: [['total']],
              jq: {
                content: '[{ op: "set", path: ["total"], value: (.total + $input.total) }]',
              },
            },
          },
        },
      },
    }),
    'upload template document',
  );

  await gone(
    await api.delete(`/api/states/${STATE}/attachments/${TEMPLATE}`),
    'detach the template',
  );
  await ok(
    await api.put(`/api/states/${STATE}/attachments/${TEMPLATE}`, {
      data: { path: [], parameters: {}, declarations: {} },
    }),
    'attach template',
  );
}

/** The `tally-window` document; its `since` program declares `params` (none when empty). */
function windowTemplate(params: readonly string[]): unknown {
  return {
    kind: 'state-template',
    name: WINDOW_TEMPLATE,
    description: 'A running tally read only through its programs.',
    schema: { type: 'object', properties: { total: { type: 'number', title: 'Total' } } },
    parameters: {},
    regimes: [{ path: ['total'], regime: 'single' }],
    reads: 'programs',
    template_jq: {
      since: {
        description: 'The total added since a starting point.',
        purpose: 'input',
        params,
        jq: { content: params.length > 0 ? '.total - $params.start' : '.total' },
      },
    },
  };
}

/**
 * Seed a stored preset binding whose injection carries a params jq its program no
 * longer declares: save the binding while `since` declares `start`, then replace the
 * template so `since` declares none. Idempotent.
 */
async function seedStaleParamsFixture(api: APIRequestContext): Promise<void> {
  await gone(await api.delete(`/api/presets/${WINDOW_PRESET}`), 'remove the window preset');
  await gone(
    await api.delete(`/api/states/${WINDOW_STATE}/attachments/${WINDOW_TEMPLATE}`),
    'detach the window template',
  );
  await ok(
    await api.put(`/api/states/${WINDOW_STATE}`, {
      data: {
        declaration: {
          name: WINDOW_STATE,
          description: 'One document per subject — a tally over a window.',
          schema: {
            type: 'object',
            properties: { label: { type: 'string', title: 'Label' } },
          },
          subject_kinds: ['item'],
          default_subject_kind: 'item',
        },
      },
    }),
    'declare the window state',
  );
  await ok(
    await api.put(`/api/state-templates/${WINDOW_TEMPLATE}?replace=true`, {
      data: { document: windowTemplate(['start']) },
    }),
    'upload the window template declaring params',
  );
  await ok(
    await api.put(`/api/states/${WINDOW_STATE}/attachments/${WINDOW_TEMPLATE}`, {
      data: { path: [], parameters: {}, declarations: {} },
    }),
    'attach the window template',
  );
  await ok(
    await api.post('/api/presets', {
      data: {
        name: WINDOW_PRESET,
        base_tool: BASE_TOOL,
        description: 'Echoes a tally window.',
        fixed_kwargs: {},
        state_binding: {
          states: [
            {
              state: WINDOW_STATE,
              templates: [WINDOW_TEMPLATE],
              subject_expr: { content: SUBJECT_EXPR },
              scope_expr: null,
              input_injections: [
                {
                  template_jq: 'since',
                  jq: null,
                  params: { content: '{ start: .start }' },
                  into: 'since',
                },
              ],
              updates: [],
            },
          ],
        },
      },
    }),
    'create the window preset',
  );
  await ok(
    await api.put(`/api/state-templates/${WINDOW_TEMPLATE}?replace=true`, {
      data: { document: windowTemplate([]) },
    }),
    'replace the window template declaring no params',
  );
}

const declared = needs(
  'kind:states',
  'kind:studio_plugins:reference_plugin',
  'kind:versioning',
  'mutable',
);

test.describe('', { tag: declared }, () => {
  test.beforeAll(async () => {
    await mkdir(OUT_DIR, { recursive: true });
    const api = await apiRequest.newContext({
      baseURL: BASE_URL,
      extraHTTPHeaders: { 'x-api-key': API_KEY, 'content-type': 'application/json' },
    });
    try {
      await seedBindingFixture(api);
      await seedStaleParamsFixture(api);
    } finally {
      await api.dispose();
    }
  });

  /** Remove the window fixtures, so later specs pick from the states and documents they seed. */
  test.afterAll(async () => {
    const api = await apiRequest.newContext({
      baseURL: BASE_URL,
      extraHTTPHeaders: { 'x-api-key': API_KEY, 'content-type': 'application/json' },
    });
    try {
      await gone(await api.delete(`/api/presets/${WINDOW_PRESET}`), 'remove the window preset');
      await gone(
        await api.delete(`/api/states/${WINDOW_STATE}/attachments/${WINDOW_TEMPLATE}`),
        'detach the window template',
      );
      await gone(await api.delete(`/api/states/${WINDOW_STATE}`), 'remove the window state');
      await gone(
        await api.delete(`/api/state-templates/${WINDOW_TEMPLATE}`),
        'remove the window template document',
      );
    } finally {
      await api.dispose();
    }
  });

  interface Frame {
    readonly name: string;
    readonly path: string;
    readonly ready: (page: Page) => Locator;
    readonly action?: (page: Page) => Promise<void>;
  }

  /** Open the preset create dialog and expand the State binding section. */
  async function openPresetBinding(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Create preset' }).click();
    await page.getByRole('button', { name: 'Bind state (optional)' }).click();
  }

  /** Set the subject through the app-injected jq editor so the frame shows a valid binding. */
  async function fillSubject(page: Page, expr: string): Promise<void> {
    await page.getByTestId('binding-jq-subject').getByRole('textbox').first().fill(expr);
  }

  /** Attach `counters` with `tally` and a subject on the open preset create dialog. */
  async function attachCounters(page: Page): Promise<void> {
    await openPresetBinding(page);
    await page.getByRole('button', { name: 'Attach a state' }).click();
    await page.getByRole('combobox', { name: 'State' }).click();
    await page.getByRole('option', { name: STATE, exact: true }).click();
    await page.getByRole('checkbox', { name: TEMPLATE, exact: true }).click();
    await fillSubject(page, SUBJECT_EXPR);
  }

  const FRAMES: readonly Frame[] = [
    {
      name: 'states-list',
      path: '/states',
      ready: (page) => page.getByTestId('state-row-counters'),
    },
    {
      name: 'state-template-template-tab',
      path: `/states?template=${TEMPLATE}`,
      action: async (page) => {
        await page.getByText('Write policies').waitFor({ state: 'visible' });
      },
      ready: (page) => page.getByTestId('template-reads').getByText('free', { exact: true }),
    },
    {
      name: 'state-template-jq-tab',
      path: `/states?template=${TEMPLATE}`,
      action: async (page) => {
        await page.getByRole('tab', { name: 'Jq' }).click();
        await page.getByText('bump').first().waitFor({ state: 'visible' });
        // The jq viewer is a native <details>/<summary> disclosure (keyboard-operable,
        // exposes expanded state) named by aria-label — open it and wait for the
        // expanded `details[open]` state so the frame captures the revealed jq.
        await page.getByLabel('Show jq for bump').click();
        await page
          .locator('details[open]:has(summary[aria-label="Show jq for bump"])')
          .waitFor({ state: 'visible' });
      },
      ready: (page) => page.getByRole('tab', { name: 'Jq' }),
    },
    {
      name: 'door-binding-empty',
      path: '/presets',
      action: openPresetBinding,
      ready: (page) => page.getByText('No state bound'),
    },
    {
      name: 'door-binding-attached',
      path: '/presets',
      action: attachCounters,
      ready: (page) => page.getByTestId('binding-jq-subject'),
    },
    {
      name: 'door-binding-adapter',
      path: '/presets',
      action: async (page) => {
        await attachCounters(page);
        await page.getByRole('button', { name: 'Add update' }).click();
      },
      ready: (page) => page.getByTestId('adapter-row-total'),
    },
    {
      name: 'door-binding-injection-params',
      path: '/presets',
      action: async (page) => {
        await attachCounters(page);
        await page.getByRole('button', { name: 'Add input' }).click();
        const row = page.getByTestId('injection-row-0');
        await row.getByRole('combobox').first().click();
        await page.getByRole('option', { name: /^since/ }).click();
        await row.getByRole('textbox', { name: 'Into field 1' }).fill('since');
        await row.scrollIntoViewIfNeeded();
      },
      ready: (page) =>
        page.getByTestId('injection-row-0').getByText('with keys: start', { exact: false }),
    },
    {
      name: 'door-binding-stale-params',
      path: `/presets?preset=${WINDOW_PRESET}`,
      action: async (page) => {
        await page.getByRole('button', { name: 'New version' }).click();
        const row = page.getByRole('dialog').getByTestId('injection-row-0');
        await row.waitFor({ state: 'visible' });
        await row.scrollIntoViewIfNeeded();
      },
      ready: (page) =>
        page
          .getByTestId('injection-row-0')
          .getByText('This template jq declares no params. Clear this params jq to save.'),
    },
    {
      name: 'state-template-read-policy-programs',
      path: `/states?template=${WINDOW_TEMPLATE}`,
      action: async (page) => {
        const reads = page.getByTestId('template-reads');
        await reads.waitFor({ state: 'visible' });
        await reads.scrollIntoViewIfNeeded();
      },
      ready: (page) => page.getByTestId('template-reads').getByText('programs', { exact: true }),
    },
  ];

  for (const theme of ['light', 'dark'] as const) {
    test.describe(`State-binding docs frames (${theme})`, () => {
      test.use({ colorScheme: theme, viewport: VIEWPORT });

      for (const frame of FRAMES) {
        test(frame.name, async ({ page }) => {
          await seedCredential(page);
          await page.goto(frame.path, { waitUntil: 'domcontentloaded' });
          if (frame.action) await frame.action(page);
          await frame.ready(page).waitFor({ state: 'visible' });

          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await expect(page.locator(ERROR_CARD)).toHaveCount(0);

          await page.waitForTimeout(500);
          await page.screenshot({ path: `${OUT_DIR}/${frame.name}-${theme}.png` });
        });
      }
    });
  }
});
