/**
 * The States screens: the state, its templates, records and consumer hook its seed writes. The
 * pending and held saves and the misfit record are forced.
 *
 * - states-{list,declaration,templates,records,consumers,record} — the platform state store (`GET
 *   /api/states*`, `/api/state-templates`): the seeded `notes` state's list row, its Declaration
 *   / Templates / Records / Consumers tabs, and one subject's record page (document +
 *   `api:states` Writes audit).
 * - state-template-typed — the state-template screen for the seeded `display` template: its
 *   fields, Write policies, Parameters (name, schema, default) and the Trace writes line.
 * - states-pending-saves — the States page's Pending saves card on its All outstanding tab: a
 *   save awaiting its reply's outcome (Discard), the newer save held behind a failed save (no
 *   action: it applies once that one is retried or discarded) and the failed save (Retry /
 *   Discard), newest first, via a forced `GET /api/state-pending-saves` payload (the demo backend
 *   runs nothing whose save can fail or wait on a reply).
 * - states-records-held — the Records tab with the line above the subjects table that counts the
 *   subjects held by a pending save that has not applied and links to the Pending saves card, via
 *   the live subjects page with a forced `held` entry (the same failed save the pending-saves
 *   frame shows).
 * - states-records-check — the Records tab's "Check records against the schema" card after a live
 *   walk of the `notes` thread records: the summary and the misfits table, via the live check
 *   page with a forced misfit added (every seeded record fits the schema it was written under, so
 *   the demo backend reports none).
 */
/** @import { Page } from '@playwright/test' */
/** @import { Frame } from '../../docs-screenshots.mjs' */

// The pending-saves payload is FORCED through a route override: a save fails only when its
// apply is refused after the run committed (a re-declare between the two, or a deferred call
// that fails), and the demo backend runs nothing that defers a call or stages across a
// re-declare. Two saves on one `notes` subject: the older one failed its records phase, the
// newer one waits behind it; a third, newest save on another subject waits for its turn's reply
// to land (a reply the demo backend never sends). Each answer is the door's real page shape
// (decoded by the studio's strict `pendingSavesPage` schema), answered per `status` filter the
// way the door filters: `failed`, `awaiting_outcome` and `parked` list the saves in that status,
// `outstanding` (or none) all three. The ages are relative to the capture, so the Age column
// reads the same on every run.
const PENDING_SAVES_SUBJECT = {
  target_kind: 'tool',
  target_name: 'studio_demo_echo',
  kind: 'thread',
  key: 't-002',
};

/**
 * The pending saves the door lists under the filter `status`.
 *
 * @param {string | null} status
 */
function pendingSavesPage(status) {
  const ago = (/** @type {number} */ minutes) =>
    new Date(Date.now() - minutes * 60_000).toISOString();
  const failed = {
    id: '41',
    status: 'failed',
    run_id: 'Zq3vK8mP2xL9wT4nR7bY1c',
    states: ['notes'],
    subjects: [{ state: 'notes', subject: PENDING_SAVES_SUBJECT }],
    calls: [{ kind: 'tool', target: 'studio_demo_echo' }],
    attempts: 1,
    last_error:
      "ValueValidationError: state 'notes' subject tool/studio_demo_echo/thread/t-002: record invalid under the state schema at $.items[0].id: 7 is not of type 'string'",
    failed_phase: 'records',
    landed_status: null,
    created_at: ago(12),
    failed_at: ago(12),
  };
  const held = {
    id: '42',
    status: 'pending',
    run_id: 'Hf6tN2qW8eR4yU1iO9pA3s',
    states: ['notes'],
    subjects: [{ state: 'notes', subject: PENDING_SAVES_SUBJECT }],
    calls: [],
    attempts: 0,
    last_error: null,
    failed_phase: null,
    landed_status: null,
    created_at: ago(4),
    failed_at: null,
  };
  const awaiting = {
    id: '43',
    status: 'awaiting_outcome',
    run_id: '5e1f7a2b-9c3d-4f8e-a6b0-2d4c6e8f0a13',
    states: ['notes'],
    subjects: [{ state: 'notes', subject: { ...PENDING_SAVES_SUBJECT, key: 't-001' } }],
    calls: [],
    attempts: 0,
    last_error: null,
    failed_phase: null,
    landed_status: null,
    created_at: ago(1),
    failed_at: null,
  };
  const all = [awaiting, held, failed];
  const items =
    status === null || status === 'outstanding' ? all : all.filter((s) => s.status === status);
  return { items, next_cursor: null, outstanding: 3, failed: 1, awaiting_outcome: 1, parked: 0 };
}

// The Records tab's held line reads the `held` entries the subjects page carries. The live
// page is fetched and answered with the two saves of the pending-saves payload above added:
// the failed save (held by itself) and the outstanding save held behind it, both on the
// listed subject `t-002`.
const HELD_ON_SUBJECTS_PAGE = [
  { save_id: '41', held_by: '41', subjects: [PENDING_SAVES_SUBJECT] },
  { save_id: '42', held_by: '41', subjects: [PENDING_SAVES_SUBJECT] },
];

// The Check records card lists only the records that do not fit the state's current schema.
// Every seeded `notes` record was validated against that schema when it was written, so the
// live walk finds none; the walk's first page is fetched live and answered with one misfit
// added on the listed subject `t-001` (a stored item id that is not a string, the reason the
// pending-saves payload above names). Its `updated_at` is a fixed instant, so the Updated cell
// reads the same on every run.
const CHECK_RECORDS_MISFIT = {
  subject: { target_kind: 'tool', target_name: 'studio_demo_echo', kind: 'thread', key: 't-001' },
  updated_at: 1_788_255_000,
  reasons: [{ path: '$.items[0].id', message: "7 is not of type 'string'" }],
};

/**
 * The Records tab's Check records card.
 *
 * @param {Page} page
 */
const checkRecordsCard = (page) =>
  page.locator('.tai-card').filter({
    has: page.getByRole('heading', { name: 'Check records against the schema', level: 3 }),
  });

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  // --- States screens (the platform state store) -------------------------------
  // The nine frames the docs "## States" section shows, all under the seeded `notes`
  // state (the pending saves and the held saves are forced payloads).
  // Each waits on a stable, populated element — a table row, a tab's populated control, or the record
  // page's own document/audit — never a bare timeout. The pending saves' ages are relative to the
  // capture. Both Records frames show the subjects' Updated timestamps, written by the seed at boot;
  // the held-line frame carries the `nondeterministic` flag.
  {
    // The states master list: the declared `notes` row with its owner, its subject-kind badges
    // and its record/consumer counts.
    name: 'states-list',
    path: '/states',
    wait: '[data-testid="state-row-notes"]',
  },
  {
    // The Declaration tab: the base schema field tree beside the subject section (the
    // attached `preferences` subtree shows read-only). Waits on the subject-kinds control,
    // which only the loaded declaration renders.
    name: 'states-declaration',
    path: '/states?state=notes',
    wait: '[aria-label="Subject kinds"]',
  },
  {
    // The Templates tab: the state's attachments above the platform state templates. Waits on
    // an attachment row's own action: the template's name stands in the catalog too.
    name: 'states-templates',
    path: '/states?state=notes&tab=templates',
    wait: 'button[aria-label="Edit declarations"]',
  },
  {
    // The state-template screen of the seeded unattached `display` template, whose typed
    // sections all render: the fields, Write policies, Parameters and the Trace writes line.
    // Waits on the Parameters heading and the trace line; the template card is captured whole.
    name: 'state-template-typed',
    path: '/states?template=display',
    wait: '[data-testid="template-trace"]',
    action: async (page) => {
      await page
        .getByRole('heading', { name: 'Parameters', level: 3 })
        .waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: (page) => page.locator('[data-testid="state-template-detail"]'),
  },
  {
    // The Records tab: the subject lookup form above the state's subjects. The subjects
    // browser loads the default kind (`thread`) on mount, so the seeded subject key
    // proves the list rendered populated.
    name: 'states-records',
    path: '/states?state=notes&tab=records',
    wait: 'text=t-001',
  },
  {
    // The Consumers tab: every holder of the state, one linked line each. Waits on the seeded
    // hook's name, its one holder.
    name: 'states-consumers',
    path: '/states?state=notes&tab=consumers',
    wait: 'text=notes-updater',
  },
  {
    // The record page for one subject: its document, the fold-into card, and the Writes
    // audit. `t-002` was grown by a `set_by_key` delta, so the audit carries an
    // `api:states` row. Waits on the loaded document (the Erase action shows only for a
    // real record), then requires the `api:states` write badge so the audit table is
    // framed populated.
    name: 'states-record',
    path: '/states?state=notes&subject=thread:t-002&target=tool:studio_demo_echo',
    wait: 'button:has-text("Erase")',
    action: async (page) => {
      await page
        .getByText('api:states', { exact: true })
        .first()
        .waitFor({ state: 'visible', timeout: 8000 });
    },
  },
  {
    // The Pending saves card with a save awaiting its reply's outcome, a failed save and the
    // outstanding save held behind it, from the forced pending-saves payload above (the live
    // `notes` list stays beneath it). The card opens on its Failed tab; the action switches to
    // All outstanding so every row is framed, and waits for the newest save's row. The card is
    // captured whole.
    name: 'states-pending-saves',
    path: '/states',
    wait: '[data-testid="pending-saves-summary"]',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/state-pending-saves',
        (route) =>
          route.fulfill({
            json: {
              data: pendingSavesPage(new URL(route.request().url()).searchParams.get('status')),
            },
          }),
      );
    },
    action: async (page) => {
      await page.getByRole('tab', { name: /^All outstanding/ }).click();
      await page
        .locator('#state-pending-saves')
        .getByRole('cell', { name: '43', exact: true })
        .waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: (page) => page.locator('#state-pending-saves'),
  },
  {
    // The Records tab with the held line above the subjects table, from the live subjects page
    // with the forced `held` entries above. Waits on the line, which renders only for a held
    // subject, then on the listed subject it names. The Subjects card is captured whole, so the
    // line and the table it glosses are framed together.
    name: 'states-records-held',
    path: '/states?state=notes&tab=records',
    nondeterministic: true,
    wait: '[data-testid="held-subjects-line"]',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/states/notes/subjects',
        async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          await route.fulfill({
            response,
            json: { ...body, data: { ...body.data, held: HELD_ON_SUBJECTS_PAGE } },
          });
        },
      );
    },
    action: async (page) => {
      await page.getByText('t-002').first().waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: (page) =>
      page
        .locator('.tai-card')
        .filter({ has: page.getByRole('heading', { name: 'Subjects', level: 3 }) }),
  },
  {
    // The Check records card after a walk of the `notes` thread records: the live check page
    // with the forced misfit above added to its first page. The action runs the check and waits
    // for the misfit's row. The card is captured whole, so the summary and the misfits table are
    // framed without the subjects table above it.
    name: 'states-records-check',
    path: '/states?state=notes&tab=records',
    wait: 'h3:has-text("Check records against the schema")',
    setup: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/states/notes/records/check',
        async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          const first = !new URL(route.request().url()).searchParams.has('cursor');
          const items = first ? [CHECK_RECORDS_MISFIT, ...body.data.items] : body.data.items;
          await route.fulfill({ response, json: { ...body, data: { ...body.data, items } } });
        },
      );
    },
    action: async (page) => {
      await page.getByRole('button', { name: 'Check records', exact: true }).click();
      await page
        .getByTestId('check-summary')
        .filter({ hasText: '1 do not fit' })
        .waitFor({ state: 'visible', timeout: 8000 });
      await checkRecordsCard(page)
        .getByRole('button', { name: CHECK_RECORDS_MISFIT.subject.key, exact: true })
        .waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: checkRecordsCard,
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
