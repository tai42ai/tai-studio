/**
 * The States frames, captured against the LIVE boot skeleton. This is the e2e-suite
 * twin of the docs-screenshot pipeline's States frames
 * (`e2e/scripts/docs-screenshots/frames/`): it seeds the platform state store through the
 * real HTTP API, then captures each frame in BOTH themes at 1440×900. Every frame waits on a
 * POPULATED signal (a seeded row, a tab's own control, the record's audit) and refuses to ship
 * an error card it does not name as its own subject, so a broken screen fails the test rather
 * than producing a misleading shot.
 *
 * The PNGs land in `STATES_SHOTS_DIR` (default: the gitignored `test-results/`), so a
 * reviewer can point it at any directory for out-of-tree evidence without the shots
 * ever being committed.
 */
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { type APIRequestContext, expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { withBootApi } from './boot-api';
import { gone, ok, seedCredential } from './helpers';
import { actingAsSession, stubSession } from './session-stubs';

/** The docs frames pin this viewport; the states surface is a 1440-wide master/detail. */
const VIEWPORT = { width: 1440, height: 900 } as const;

/** Where the PNGs are written. An absolute out-of-tree path is passed through the
 * env; the default keeps CI artifacts inside the gitignored `test-results/` tree. */
const OUT_DIR =
  process.env.STATES_SHOTS_DIR ??
  fileURLToPath(new URL('../test-results/states-shots', import.meta.url));

/** The seeded state and its template — the same names the docs demo uses. */
const STATE = 'notes';
const TEMPLATE = 'preferences';
/** A template attached nowhere: the root refuses it, as it overlaps the attached template's path. */
const LOOSE_TEMPLATE = 'item-list';
const TARGET_KIND = 'tool';
const TARGET_NAME = 'studio_demo_echo';
const REC_BASE = `/api/states/${STATE}/records/${TARGET_KIND}/${TARGET_NAME}`;
const CONSUMER_HOOK = 'notes-updater';

/** The template document the seed installs; its one field is what the narrowed one drops. */
const TEMPLATE_DOCUMENT = {
  kind: 'state-template',
  name: TEMPLATE,
  description: 'Per-subject display preferences.',
  schema: { type: 'object', properties: { locale: { type: 'string', title: 'Locale' } } },
  parameters: {},
  regimes: [],
};

const LOOSE_TEMPLATE_DOCUMENT = {
  ...TEMPLATE_DOCUMENT,
  name: LOOSE_TEMPLATE,
  description: 'A list of items.',
  schema: { type: 'object', properties: { items: { type: 'array', items: {} } } },
  parameters: { limit: { schema: { type: 'integer', title: 'Limit' }, default: 20 } },
};

/** The loud shared error card. Its presence means the capture is broken. */
const ERROR_CARD = '[role="alert"]:has-text("Something went wrong")';

async function removeConsumerHook(api: APIRequestContext): Promise<void> {
  await gone(await api.delete(`/api/hooks/${CONSUMER_HOOK}`), 'remove the consumer hook');
}

/**
 * Seed the platform state store: one declared state, one template document attached to it and
 * one attached nowhere, two subject records (one written whole, one grown by a `set_by_key`
 * delta so its Writes audit carries an `api:states`-origin row), and one consumer hook whose
 * binding names the state. Idempotent against a persisted backend — the declaration/record PUTs
 * upsert, the template PUT carries `replace=true`, the delta carries a fresh `op_id` so it
 * re-applies after the record PUT resets it, and the attachment + hook are re-created after a
 * delete that tolerates only a 404. Each step's response is asserted, so a broken seed fails here.
 */
async function seedStateStore(api: APIRequestContext): Promise<void> {
  await ok(
    await api.put(`/api/states/${STATE}`, {
      data: {
        declaration: {
          name: STATE,
          description: 'Per-subject notes — a keyed list of items, one document per subject.',
          schema: {
            type: 'object',
            properties: {
              items: {
                type: 'array',
                title: 'Items',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', title: 'Id' },
                    text: { type: 'string', title: 'Text' },
                  },
                  required: ['id'],
                },
              },
            },
          },
          subject_kinds: ['thread', 'person'],
          default_subject_kind: 'thread',
        },
      },
    }),
    'declare state',
  );

  for (const document of [TEMPLATE_DOCUMENT, LOOSE_TEMPLATE_DOCUMENT]) {
    await ok(
      await api.put(`/api/state-templates/${document.name}?replace=true`, { data: { document } }),
      `upload template document ${document.name}`,
    );
  }

  await gone(
    // The records an earlier seed wrote make the detach a narrowing, so it carries a program.
    await api.delete(`/api/states/${STATE}/attachments/${TEMPLATE}`, {
      data: { migration: { program: 'del(.prefs)' } },
    }),
    'detach the template',
  );
  await ok(
    await api.put(`/api/states/${STATE}/attachments/${TEMPLATE}`, {
      data: { path: ['prefs'], parameters: {}, declarations: {} },
    }),
    'attach template',
  );

  await ok(
    await api.put(`${REC_BASE}/thread/t-001`, {
      data: { items: [{ id: 'n1', text: 'Acme welcome note — captured for the docs demo.' }] },
    }),
    'write record thread/t-001',
  );
  await ok(
    await api.put(`${REC_BASE}/thread/t-002`, { data: { items: [] } }),
    'seed record thread/t-002',
  );
  await ok(
    await api.post(`${REC_BASE}/thread/t-002/deltas`, {
      data: {
        // A per-invocation op_id: the record PUT above resets `items` on every seed, so a
        // FIXED op_id would let the op-ledger dedupe the delta after the reset and leave
        // the document empty. A fresh id re-applies the delta each time, so the frame
        // always shows a populated document with an `api:states` delta write in its audit.
        op_id: `notes-t002-delta-${String(Date.now())}-${Math.random().toString(36).slice(2)}`,
        ops: [
          {
            op: 'set_by_key',
            path: ['items'],
            key_field: 'id',
            value: { id: 'n2', text: 'Follow-up recorded through the API delta door.' },
          },
        ],
      },
    }),
    'apply set_by_key delta to thread/t-002',
  );

  await removeConsumerHook(api);
  await ok(
    await api.post('/api/hooks', {
      data: {
        name: CONSUMER_HOOK,
        topic: STATE,
        target_kind: TARGET_KIND,
        target_name: TARGET_NAME,
        runs_as: process.env.STUDIO_USER_ID ?? 'studio-e2e',
        subject: {
          target_kind: TARGET_KIND,
          target_name: TARGET_NAME,
          kind: 'thread',
          key_expr: { content: '.thread_id' },
        },
        state_binding: { states: [{ state: STATE }] },
      },
    }),
    'register consumer hook',
  );

  // Post-conditions — the reads each frame depends on, so a silent seed regression
  // (an empty list, a missing consumer, an audit with no `api:states` row) fails here.
  const states = await api.get('/api/states');
  if (!(await states.text()).includes(`"${STATE}"`)) {
    throw new Error(`state '${STATE}' is not in the states list`);
  }
  const consumers = await api.get(`/api/states/${STATE}/consumers`);
  if (!(await consumers.text()).includes(CONSUMER_HOOK)) {
    throw new Error(`consumer hook '${CONSUMER_HOOK}' is not in the state's consumers`);
  }
  const writes = await api.get(`${REC_BASE}/thread/t-002/writes`);
  if (!(await writes.text()).includes('"api:states"')) {
    throw new Error(`record thread/t-002 has no api:states write in its audit trail`);
  }
}

test.describe('', { tag: needs('kind:states', 'mutable', 'setting:hooks') }, () => {
  test.beforeAll(async () => {
    await mkdir(OUT_DIR, { recursive: true });
    await withBootApi(seedStateStore);
  });

  // The hook binds the state, and a bound state refuses its delete.
  test.afterAll(() => withBootApi(removeConsumerHook));

  /**
   * Fulfil a `GET` on `pathname` with the skeleton's `{ data }` envelope, so a frame can drive
   * a screen the lean boot cannot seed. The stored-reference schema states below need a storage
   * backend — which the lean e2e boot has none of — so their state / template reads and the
   * storage-presence + template-catalog signals are served here rather than seeded through the
   * API. Non-GET and every other route fall through to the live skeleton.
   */
  async function stubGet(page: Page, pathname: string, data: unknown): Promise<void> {
    await page.route(
      (url) => url.pathname === pathname,
      async (route) => {
        if (route.request().method() !== 'GET') {
          await route.fallback();
          return;
        }
        await route.fulfill({ json: { data } });
      },
    );
  }

  /** The label of the close button when the refusal names two records. */
  const CLOSE_RECORDS = 'Close 2 record items and save';

  /**
   * Give the seeded attachment's template a declarations schema and a close program that takes
   * an input, and refuse the declarations save the way the skeleton does while open records are
   * left uncovered. Served here: a template that closes records would change the seeded ones.
   */
  async function stubOpenRecordsRefusal(page: Page): Promise<void> {
    await page.route(
      (url) => url.pathname === `/api/states/${STATE}/attachments`,
      async (route) => {
        if (route.request().method() !== 'GET') {
          await route.fallback();
          return;
        }
        const response = await route.fetch();
        const body = (await response.json()) as {
          data: { template: string; attached: Record<string, unknown> | null }[];
        };
        await route.fulfill({
          response,
          json: {
            ...body,
            data: body.data.map((attachment) =>
              attachment.template === TEMPLATE
                ? {
                    ...attachment,
                    attached: {
                      ...attachment.attached,
                      declarations_schema: {
                        type: 'object',
                        properties: { locale: { type: 'string', title: 'Default locale' } },
                      },
                      close_input_schema: {
                        type: 'object',
                        properties: {
                          reason: {
                            type: 'string',
                            title: 'Reason',
                            description: 'Written on every record this save closes.',
                          },
                        },
                        required: ['reason'],
                      },
                    },
                  }
                : attachment,
            ),
          },
        });
      },
    );
    await page.route(
      (url) => url.pathname === `/api/states/${STATE}/attachments/${TEMPLATE}`,
      async (route) => {
        if (route.request().method() !== 'PATCH') {
          await route.fallback();
          return;
        }
        await route.fulfill({
          status: 422,
          json: {
            error: `updating the declarations of template '${TEMPLATE}' on state '${STATE}' would orphan 2 open records`,
            reconcile: true,
            orphans: [
              { subject: 't-001', kind: 'thread', id: 'n1', label: 'Acme welcome note' },
              { subject: 't-002', kind: 'thread', id: 'n2', label: null },
            ],
          },
        });
      },
    );
  }

  /** Save the declarations into the refusal, so the dialog lists the open records. */
  async function openRecordsRefusal(page: Page): Promise<Locator> {
    await page.getByRole('button', { name: 'Edit declarations' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await dialog.getByRole('button', { name: CLOSE_RECORDS }).waitFor({ state: 'visible' });
    return dialog;
  }

  /** One captured States screen, with a POPULATED-content
   * signal (never a bare timeout) and, where the frame drives the page into a state, the
   * action that gets it there. */
  interface Frame {
    readonly name: string;
    readonly path: string;
    readonly ready: (page: Page) => Locator;
    readonly action?: (page: Page) => Promise<void>;
    /** Route stubs to install before navigation (a frame the lean boot cannot seed). */
    readonly setup?: (page: Page) => Promise<void>;
    /** The frame's subject is a refused save, so its one error card belongs in the shot. */
    readonly showsRefusal?: boolean;
  }

  /** A state declared with a stored-reference base schema, plus the platform-resolved
   * `effective_schema` the read shows beneath the reference. */
  const STORED_STATE = 'notes-ref';
  const STORED_SCHEMA_TEMPLATE = 'notes-schema';
  const RESOLVED_SCHEMA = {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        title: 'Items',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', title: 'Id' },
            text: { type: 'string', title: 'Text' },
          },
        },
      },
    },
  };
  /** Whose the served state and template are: the reader's own, shared with nobody. */
  const STORED_OWNER = 'studio-e2e';
  const STORED_OWNERSHIP = {
    owner: STORED_OWNER,
    owner_display_name: 'Studio',
    enabled: true,
    transferred_by: null,
    transferred_at: null,
    visibility: 'private',
    shared_with: null,
  } as const;
  /** A state-template whose fragment schema is a stored reference. */
  const STORED_TEMPLATE = 'prefs-ref';
  const STORED_TEMPLATE_DOCUMENT = {
    kind: 'state-template',
    name: STORED_TEMPLATE,
    description: 'Per-subject display preferences, schema authored as a stored template.',
    parameters: {},
    schema: { id: 'prefs-schema', kwargs: { locale: 'en' } },
    regimes: [],
    declarations: null,
    trace: {},
    template_jq: null,
    reconcile: null,
  } as const;

  /** The program the migration frames show: it drops the one field the narrowed schema drops. */
  const MIGRATION_PROGRAM = 'del(.items)';

  /** Remove the `items` field the seeded records carry and save: the server refuses the
   * narrowing and changes nothing, so the live `notes` state is left as it was seeded. */
  async function saveNarrowedSchema(page: Page): Promise<void> {
    const detail = page.getByTestId('state-detail');
    await detail
      .getByLabel('Base schema JSON')
      .fill(JSON.stringify({ type: 'object', properties: {} }));
    await detail.getByRole('button', { name: 'Save', exact: true }).click();
  }

  /** Fill the migration program the refusal opened. */
  async function fillMigrationProgram(page: Page): Promise<void> {
    await page
      .getByTestId('binding-jq-migration-program')
      .getByRole('textbox')
      .first()
      .fill(MIGRATION_PROGRAM);
  }

  const FRAMES: readonly Frame[] = [
    {
      // The states master list: the declared `notes` row with its subject-kind badges, its
      // owner, whom it is shared with, and its record/consumer counts.
      name: 'states-list',
      path: '/states',
      ready: (page) => page.getByTestId('state-row-notes'),
    },
    {
      // The Declaration tab: the base schema field tree beside the subject section (the
      // attached `preferences` subtree read-only). Waits on the subject-kinds control.
      name: 'states-declaration',
      path: '/states?state=notes',
      ready: (page) => page.locator('[aria-label="Subject kinds"]'),
    },
    {
      // The Templates tab: the state's attachments above the platform state templates, each
      // with its owner and how many states use it.
      name: 'states-templates',
      path: '/states?state=notes&tab=templates',
      ready: (page) => page.getByText("1 of your states, 0 of others'").first(),
    },
    {
      // The share dialog its owner opens from the state's header.
      name: 'states-share',
      path: `/states?state=${STATE}`,
      ready: (page) => page.getByRole('button', { name: `Share state ${STATE}` }),
      action: async (page) => {
        await page.getByRole('button', { name: `Share state ${STATE}` }).click();
        await page
          .getByRole('dialog', { name: `Share ${STATE}` })
          .getByText('Sharing a state lets others read it and read and write its records.')
          .waitFor({ state: 'visible' });
      },
    },
    {
      // The attach dialog with a parameter left to its default and the place chosen refused:
      // the platform's answer stands under the Attachment path.
      name: 'states-attach-place-refused',
      path: `/states?state=${STATE}&tab=templates`,
      ready: (page) => page.getByRole('button', { name: 'Attach template' }).first(),
      action: async (page) => {
        await page.getByRole('button', { name: 'Attach template' }).first().click();
        const dialog = page.getByRole('dialog');
        await dialog.getByLabel('Template', { exact: true }).click();
        await page.getByRole('option', { name: new RegExp(`^${LOOSE_TEMPLATE}\\b`) }).click();
        await dialog.getByLabel('Attachment path').click();
        await page.getByRole('option', { name: '(root)', exact: true }).click();
        const refusal = dialog.getByText(
          `attach of template '${TEMPLATE}' at ['prefs'] overlaps attach of template '${LOOSE_TEMPLATE}' at []`,
        );
        await refusal.waitFor({ state: 'visible' });
        await refusal.scrollIntoViewIfNeeded();
        await expect(dialog.getByRole('button', { name: 'Attach', exact: true })).toBeDisabled();
      },
      showsRefusal: true,
    },
    {
      // The Records tab: the subject lookup form above the state's subjects (the default
      // kind `thread` loads on mount, so the seeded key proves the list rendered).
      name: 'states-records',
      path: '/states?state=notes&tab=records',
      ready: (page) => page.getByText('t-001').first(),
    },
    {
      // The "Check records against the schema" card after a live walk. The card sits below
      // the lookup and subjects cards, so it is scrolled into view before the check runs; the
      // summary then reports the walk and — the seeded `notes` records all fit the effective
      // schema — the all-fit empty state stands.
      name: 'states-records-check',
      path: '/states?state=notes&tab=records',
      ready: (page) => page.getByRole('heading', { name: 'Check records against the schema' }),
      action: async (page) => {
        const check = page.getByRole('button', { name: 'Check records' });
        await check.scrollIntoViewIfNeeded();
        await check.click();
        await page.getByTestId('check-summary').waitFor({ state: 'visible' });
      },
    },
    {
      // The Consumers tab: every holder of the state; waits on the seeded hook's link.
      name: 'states-consumers',
      path: '/states?state=notes&tab=consumers',
      ready: (page) =>
        page
          .getByRole('list', { name: `Holders of ${STATE}` })
          .getByRole('link', { name: `hook '${CONSUMER_HOOK}' binds state '${STATE}'` }),
    },
    {
      // The record page for `thread/t-002`: its document, the fold card, and the Writes
      // audit (the `set_by_key` delta gave it an `api:states` row). Waits on the loaded
      // document (Erase shows only for a real record), then the `api:states` write badge.
      name: 'states-record',
      path: '/states?state=notes&subject=thread:t-002&target=tool:studio_demo_echo',
      ready: (page) => page.getByRole('button', { name: 'Erase' }),
      action: async (page) => {
        await page.getByText('api:states', { exact: true }).first().waitFor({ state: 'visible' });
      },
    },
    {
      // The Declaration tab of a state whose BASE schema is a stored template reference: the
      // schema field's stored-template picker names the reference, and the platform-resolved
      // effective schema is shown read-only beneath it. Storage-backed, so the reads are stubbed
      // (the lean boot has no storage backend to seed a resolvable reference against).
      name: 'states-declaration-stored-schema',
      path: `/states?state=${STORED_STATE}`,
      setup: async (page) => {
        await stubSession(page, actingAsSession(STORED_OWNER));
        await stubGet(page, '/api/storage', {
          present: true,
          provider: 'demo',
          module: 'demo',
          surfaces: ['storage', 'templates'],
        });
        await stubGet(page, '/api/templates', [STORED_SCHEMA_TEMPLATE]);
        await stubGet(page, `/api/states/${STORED_STATE}`, {
          name: STORED_STATE,
          description: 'Per-subject notes, schema authored as a stored template.',
          schema: { id: STORED_SCHEMA_TEMPLATE },
          effective_schema: RESOLVED_SCHEMA,
          subject_kinds: ['thread'],
          default_subject_kind: 'thread',
          retention_days: null,
          regimes: [],
          attachments: [],
          updated_at: null,
          ...STORED_OWNERSHIP,
        });
        await stubGet(page, `/api/states/${STORED_STATE}/stats`, {
          records: 0,
          per_field: {},
          per_kind: {},
          consumers: 0,
        });
      },
      ready: (page) => page.getByText('Resolved from the template.'),
    },
    {
      // The state-template detail whose fragment schema is a stored template reference: the
      // Template tab shows the reference and its render parameters read-only with the same
      // resolution note. Stubbed for the same reason.
      name: 'states-template-stored-schema',
      path: `/states?template=${STORED_TEMPLATE}`,
      setup: async (page) => {
        await stubSession(page, actingAsSession(STORED_OWNER));
        await stubGet(page, '/api/state-templates', [
          {
            ...STORED_TEMPLATE_DOCUMENT,
            ...STORED_OWNERSHIP,
            attached_to_own: 0,
            attached_to_others: 0,
            delete_refusal: null,
            shipped_default: false,
          },
        ]);
        await stubGet(page, `/api/state-templates/${STORED_TEMPLATE}`, {
          document: STORED_TEMPLATE_DOCUMENT,
          jq: null,
        });
      },
      ready: (page) => page.getByText('The schema is rendered from this template.'),
    },
    {
      // The Declaration tab after a narrowing save the server refused: the refusal above the
      // migration section it opened.
      name: 'states-declaration-narrowing-refused',
      path: `/states?state=${STATE}`,
      ready: (page) => page.getByText('Migration program · none'),
      action: async (page) => {
        await saveNarrowedSchema(page);
        await page.locator(ERROR_CARD).scrollIntoViewIfNeeded();
        await page.getByTestId('binding-jq-migration-program').scrollIntoViewIfNeeded();
      },
      showsRefusal: true,
    },
    {
      // The same refusal with the migration program filled in, ready to save again.
      name: 'states-declaration-migration-program',
      path: `/states?state=${STATE}`,
      ready: (page) => page.getByText('Migration program · none'),
      action: async (page) => {
        await saveNarrowedSchema(page);
        await fillMigrationProgram(page);
        await page.getByTestId('binding-jq-migration-program').scrollIntoViewIfNeeded();
      },
      showsRefusal: true,
    },
    {
      // The saved line after a migrating save. The PUT's answer is served here: a live one
      // would rewrite the records every other frame, and the second theme, reads.
      name: 'states-declaration-migrated',
      path: `/states?state=${STATE}`,
      setup: async (page) => {
        await page.route(
          (url) => url.pathname === `/api/states/${STATE}`,
          async (route) => {
            if (route.request().method() !== 'PUT') {
              await route.fallback();
              return;
            }
            await route.fulfill({
              json: {
                data: {
                  name: STATE,
                  description: 'Per-subject notes.',
                  schema: { type: 'object', properties: {} },
                  subject_kinds: ['thread', 'person'],
                  default_subject_kind: 'thread',
                  retention_days: null,
                  effective_schema: null,
                  updated_at: null,
                  held: [],
                  version: 4,
                  migrated: 2,
                },
              },
            });
          },
        );
      },
      ready: (page) => page.getByText('Migration program · none'),
      action: async (page) => {
        await saveNarrowedSchema(page);
        const saved = page.getByText('Saved. 2 records rewritten to version 4.');
        await saved.waitFor({ state: 'visible' });
        await saved.scrollIntoViewIfNeeded();
      },
    },
    {
      // The detach confirm the server refused: the state has records, so the refusal shows in
      // the dialog above the migration section it opened.
      name: 'states-detach-narrowing-refused',
      path: `/states?state=${STATE}&tab=templates`,
      ready: (page) => page.getByRole('button', { name: 'Detach' }),
      action: async (page) => {
        await page.getByRole('button', { name: 'Detach' }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('button', { name: 'Detach' }).click();
        await dialog.getByTestId('binding-jq-migration-program').scrollIntoViewIfNeeded();
      },
      showsRefusal: true,
    },
    {
      // The template replace the server refused: the uploaded document drops a field the
      // attached state declares, and the refusal names that state.
      name: 'states-template-replace-narrowing-refused',
      path: `/states?state=${STATE}&tab=templates`,
      ready: (page) => page.getByRole('button', { name: 'Detach' }),
      action: async (page) => {
        await page.getByTestId('template-upload-input').setInputFiles({
          name: `${TEMPLATE}.json`,
          mimeType: 'application/json',
          buffer: Buffer.from(
            JSON.stringify({
              ...TEMPLATE_DOCUMENT,
              schema: { type: 'object', properties: {} },
            }),
          ),
        });
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('button', { name: 'Replace template' }).click();
        await dialog.getByTestId('binding-jq-migration-program').scrollIntoViewIfNeeded();
      },
      showsRefusal: true,
    },
    {
      // The declarations save the server refused over open records: the dialog lists them and
      // asks for the template's close input, which holds the save until it is given.
      name: 'states-declarations-open-records',
      path: `/states?state=${STATE}&tab=templates`,
      setup: stubOpenRecordsRefusal,
      ready: (page) => page.getByRole('button', { name: 'Edit declarations' }),
      action: async (page) => {
        const dialog = await openRecordsRefusal(page);
        await expect(dialog.getByRole('button', { name: CLOSE_RECORDS })).toBeDisabled();
        await dialog.getByRole('button', { name: CLOSE_RECORDS }).scrollIntoViewIfNeeded();
      },
    },
    {
      // The same dialog with the close input given, ready to close the records and save.
      name: 'states-declarations-close-input',
      path: `/states?state=${STATE}&tab=templates`,
      setup: stubOpenRecordsRefusal,
      ready: (page) => page.getByRole('button', { name: 'Edit declarations' }),
      action: async (page) => {
        const dialog = await openRecordsRefusal(page);
        await dialog.getByLabel('Reason').fill('No longer tracked');
        await expect(dialog.getByRole('button', { name: CLOSE_RECORDS })).toBeEnabled();
        await dialog.getByRole('button', { name: CLOSE_RECORDS }).scrollIntoViewIfNeeded();
      },
    },
    {
      // The History tab of a state no migration ever ran on. The list is served here: the
      // seed's detach runs a migration whenever it finds the records of an earlier seed.
      name: 'states-history-empty',
      path: `/states?state=${STATE}&tab=history`,
      setup: (page) => stubGet(page, `/api/states/${STATE}/migrations`, []),
      ready: (page) => page.getByText('No migrations', { exact: true }),
    },
    {
      // The History tab with migrations, the older one selected and its program beneath. The
      // list is served here: a migration run by the seed would rewrite the other frames' records.
      name: 'states-history',
      path: `/states?state=${STATE}&tab=history`,
      setup: async (page) => {
        await stubGet(page, `/api/states/${STATE}/migrations`, [
          {
            from_version: 3,
            to_version: 4,
            program: MIGRATION_PROGRAM,
            records: 2,
            applied_at: '2026-01-02T10:00:00Z',
            door: 'api:states',
            actor: 'alice',
            template: TEMPLATE,
            path: ['prefs'],
          },
          {
            from_version: 1,
            to_version: 2,
            program: '.items |= map({id, text: (.text // "untitled")})\n| del(.draft)',
            records: 1,
            applied_at: '2026-01-01T10:00:00Z',
            door: 'api:states',
            actor: null,
            template: null,
            path: null,
          },
        ]);
      },
      ready: (page) => page.getByRole('row', { name: /3 to 4/ }),
      action: async (page) => {
        await page.getByRole('row', { name: /1 to 2/ }).click();
        await page.getByText('untitled', { exact: false }).waitFor({ state: 'visible' });
      },
    },
  ];

  for (const theme of ['light', 'dark'] as const) {
    test.describe(`States docs frames (${theme})`, () => {
      test.use({ colorScheme: theme, viewport: VIEWPORT });

      for (const frame of FRAMES) {
        test(frame.name, async ({ page }) => {
          await seedCredential(page);
          if (frame.setup) await frame.setup(page);
          await page.goto(frame.path, { waitUntil: 'domcontentloaded' });
          await frame.ready(page).waitFor({ state: 'visible' });
          if (frame.action) await frame.action(page);

          // The colour-scheme emulation must have resolved to a genuinely themed render,
          // and no error card may be on screen — otherwise the shot is meaningless.
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await expect(page.locator(ERROR_CARD)).toHaveCount(frame.showsRefusal === true ? 1 : 0);

          // Let fonts + layout settle, then capture the fixed-viewport frame.
          await page.waitForTimeout(500);
          await page.screenshot({ path: `${OUT_DIR}/${frame.name}-${theme}.png` });
        });
      }
    });
  }
});
