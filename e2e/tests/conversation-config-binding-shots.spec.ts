/**
 * The conversation-config dialog's state-binding frames, captured against the LIVE boot
 * skeleton in BOTH themes at 1440×900. It seeds one state and one state-template document
 * and attaches it, then captures, per target kind —
 *
 *   - `conversation-config-binding-<kind>-collapsed` — the create dialog with the target
 *     picked and the State binding section collapsed;
 *   - `conversation-config-binding-<kind>-expanded` — the State binding section open on an
 *     attached state.
 *
 * The TOOL target is a reference-plugin tool: its config is stored with a binding through
 * the live upsert door, and the expanded frame is the edit dialog on that stored config.
 * The lean boot registers no agent, and the upsert door refuses a config for an agent it
 * does not register, so the AGENT target's list is served through `page.route` and its
 * expanded frame is the create dialog with a state attached from the live states catalog.
 *
 * The PNGs land in `CONFIG_BINDING_SHOTS_DIR` (default: the gitignored `test-results/`), so
 * a reviewer can point it at any directory for out-of-tree evidence. Each frame runs its
 * `action` THEN waits on a POPULATED signal, and refuses to ship an error card. Fixtures use
 * a domain-agnostic accumulator vocabulary (counters/tally/bump) and an assistant/echo
 * target vocabulary.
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

import { BASE_URL, STUDIO_USER_ID } from '../playwright.config';
import { API_KEY, gone, ok, seedCredential } from './helpers';

const VIEWPORT = { width: 1440, height: 900 } as const;

const OUT_DIR =
  process.env.CONFIG_BINDING_SHOTS_DIR ??
  fileURLToPath(new URL('../test-results/conversation-config-binding-shots', import.meta.url));

const STATE = 'counters';
const TEMPLATE = 'tally';
const ERROR_CARD = '[role="alert"]:has-text("Something went wrong")';

/** The two targets: a reference-plugin tool and a served agent. */
const TARGETS = {
  tool: { kind: 'tool', name: 'studio_demo_echo', label: 'Tool' },
  agent: { kind: 'agent', name: 'assistant', label: 'Agent' },
} as const;

/** The subject the stored tool config's binding reads. */
const TOOL_SUBJECT_EXPR = '.thread_id';

/** The subject typed into the agent target's binding. */
const AGENT_SUBJECT_EXPR = '.subject_id';

type TargetKey = keyof typeof TARGETS;

/** Seed the state, its attached template, and the tool target's bound config. Idempotent. */
async function seedBindingFixture(api: APIRequestContext): Promise<void> {
  await ok(
    await api.put(`/api/states/${STATE}`, {
      data: {
        declaration: {
          name: STATE,
          description: 'One document per subject — a running tally.',
          schema: { type: 'object', properties: { label: { type: 'string', title: 'Label' } } },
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
  // The stored config refers to the attachment, so it leaves before the template is re-attached.
  const tool = TARGETS.tool;
  await gone(
    await api.delete(`/api/conversation-configs/${tool.kind}/${tool.name}`),
    'remove the tool config',
  );
  await gone(await api.delete(`/api/states/${STATE}/attachments/${TEMPLATE}`), 'detach template');
  await ok(
    await api.put(`/api/states/${STATE}/attachments/${TEMPLATE}`, {
      data: { path: [], parameters: {}, declarations: {} },
    }),
    'attach template',
  );

  await ok(
    await api.put(`/api/conversation-configs/${tool.kind}/${tool.name}`, {
      data: {
        target_kind: tool.kind,
        target_name: tool.name,
        state_binding: {
          states: [
            {
              state: STATE,
              templates: [TEMPLATE],
              subject_expr: { content: TOOL_SUBJECT_EXPR },
              scope_expr: null,
              input_injections: [{ into: 'total', template_jq: 'current', jq: null }],
              updates: [],
            },
          ],
        },
      },
    }),
    'store the tool config',
  );
}

const declared = needs(
  'kind:states',
  'kind:studio_plugins:reference_plugin',
  'mutable',
  'setting:conversations',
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
    } finally {
      await api.dispose();
    }
  });

  // The stored config holds the template attachment, so it leaves with the scene.
  test.afterAll(async () => {
    const api = await apiRequest.newContext({
      baseURL: BASE_URL,
      extraHTTPHeaders: { 'x-api-key': API_KEY, 'content-type': 'application/json' },
    });
    try {
      const tool = TARGETS.tool;
      await gone(
        await api.delete(`/api/conversation-configs/${tool.kind}/${tool.name}`),
        'remove the tool config',
      );
    } finally {
      await api.dispose();
    }
  });

  /** Serve the agent list the Agent picker reads (the lean boot registers no agent). */
  async function serveAgentList(page: Page): Promise<void> {
    await page.route(
      (url) => url.pathname === '/api/agents',
      async (route) => {
        if (route.request().method() !== 'GET') {
          await route.fallback();
          return;
        }
        await route.fulfill({
          json: {
            data: {
              items: [
                {
                  name: TARGETS.agent.name,
                  kind: 'echo',
                  version: 1,
                  owner: STUDIO_USER_ID,
                  visibility: 'private',
                  shared_with: null,
                  enabled: true,
                },
              ],
              total: 1,
            },
          },
        });
      },
    );
  }

  /** Open the Per-target configs tab of the Conversations page. */
  async function openConfigsTab(page: Page): Promise<void> {
    await page.getByRole('tab', { name: 'Per-target configs' }).click();
  }

  /** Open the create dialog and pick the target, leaving the binding section collapsed. */
  async function createWithTarget(page: Page, key: TargetKey): Promise<void> {
    const target = TARGETS[key];
    await openConfigsTab(page);
    await page.getByRole('button', { name: 'Create config' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Target kind', exact: true }).click();
    await page.getByRole('option', { name: target.label, exact: true }).click();
    await dialog.getByRole('combobox', { name: target.label, exact: true }).click();
    await page.getByRole('option', { name: target.name }).first().click();
  }

  /**
   * Wait for the state's attachments read to land, then hold that the seeded attachment
   * (the template is already on the state) shows no attach-on-save hint.
   */
  async function attachedTemplateHasNoHint(dialog: Locator): Promise<void> {
    await expect(dialog.getByText('Reading the templates attached to this state…')).toHaveCount(0);
    await expect(dialog.getByRole('checkbox', { name: TEMPLATE })).toBeChecked();
    await expect(
      dialog.getByText('This template will be attached to the state when you save.'),
    ).toHaveCount(0);
  }

  /** Open the edit dialog on the stored tool config, whose binding opens the section. */
  async function editStoredTool(page: Page): Promise<void> {
    const tool = TARGETS.tool;
    await openConfigsTab(page);
    await page.getByRole('button', { name: `Edit config ${tool.kind}:${tool.name}` }).click();
    const dialog = page.getByRole('dialog');
    await dialog
      .getByRole('button', { name: `Remove state ${STATE}` })
      .waitFor({ state: 'visible' });
    await attachedTemplateHasNoHint(dialog);
  }

  /** Pick the agent on the create dialog, open the section and attach the state. */
  async function attachOnAgent(page: Page): Promise<void> {
    await createWithTarget(page, 'agent');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Bind state (optional)' }).click();
    await dialog.getByRole('button', { name: 'Attach a state' }).click();
    await dialog.getByRole('combobox', { name: 'State' }).click();
    await page.getByRole('option', { name: STATE }).click();
    await dialog.getByRole('checkbox', { name: TEMPLATE }).click();
    await dialog
      .getByTestId('binding-jq-subject')
      .getByRole('textbox')
      .first()
      .fill(AGENT_SUBJECT_EXPR);
    await attachedTemplateHasNoHint(dialog);
  }

  interface Frame {
    readonly name: string;
    readonly action: (page: Page) => Promise<void>;
    readonly ready: (page: Page) => Locator;
  }

  const collapsedSection = (page: Page): Locator =>
    page
      .getByRole('dialog')
      .locator('button[aria-expanded="false"]', { hasText: 'Bind state (optional)' });

  const subjectField = (page: Page): Locator =>
    page.getByRole('dialog').getByTestId('binding-jq-subject');

  const FRAMES: readonly Frame[] = [
    {
      name: 'conversation-config-binding-tool-collapsed',
      action: (page) => createWithTarget(page, 'tool'),
      ready: collapsedSection,
    },
    {
      name: 'conversation-config-binding-tool-expanded',
      action: editStoredTool,
      ready: subjectField,
    },
    {
      name: 'conversation-config-binding-agent-collapsed',
      action: (page) => createWithTarget(page, 'agent'),
      ready: collapsedSection,
    },
    {
      name: 'conversation-config-binding-agent-expanded',
      action: attachOnAgent,
      ready: subjectField,
    },
  ];

  for (const theme of ['light', 'dark'] as const) {
    test.describe(`Conversation-config binding frames (${theme})`, () => {
      test.use({ colorScheme: theme, viewport: VIEWPORT });

      for (const frame of FRAMES) {
        test(frame.name, async ({ page }) => {
          await seedCredential(page);
          await serveAgentList(page);
          await page.goto('/conversations', { waitUntil: 'domcontentloaded' });
          await frame.action(page);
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
