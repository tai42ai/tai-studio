/**
 * The Scheduling screen: the scheduling backend of the docs-demo manifest offers the add dialog.
 * No schedule is seeded, so the table's rows are forced.
 *
 * - schedule-contract — the add-schedule dialog framing its door-contract section (the
 *   execution-key picker + the four jq fields), backed by the RQ scheduling backend the docs-demo
 *   boot installs.
 * - schedule-agent-target — the add-schedule dialog on an Agent target: the agent picked from a
 *   forced agent list, its line, the Input with its line and the Start expression in the place of
 *   the tool's fields (nothing is submitted).
 * - scheduling-rows — the Scheduling page's schedules table with an interval row, a cron row, a
 *   row carrying a backend error (its warning Error badge), and a row each targeting an agent and
 *   one of the caller's sessions, via a forced `GET /api/schedules` payload and session list (the
 *   demo backend records no scheduling failure and seeds no schedule).
 * - schedule-cron-error — the add-schedule dialog with a cron expression of the wrong length,
 *   showing the field error (nothing is submitted).
 */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { AGENT_TEMPLATES } from '../shared/agent-stubs.mjs';
import { pickRouteOption } from '../shared/form-acts.mjs';
import {
  FRAMED_SESSION_FIELDS,
  FRAMED_SESSION_OWNER,
  stubSessionFields,
} from '../shared/framed-session.mjs';
import { DOCS_SESSION } from '../shared/open-session.mjs';
import { stubGet } from '../shared/route-stubs.mjs';

// The forced schedules listing the `scheduling-rows` frame renders: one interval, one cron, one
// row carrying a backend scheduling failure, and one each targeting an agent and the caller's
// session (`DOCS_SESSION`), as typed `ScheduleListRow` rows with fixed values, each a private
// schedule of the framed session's owner.
const SCHEDULE_ROW_OWNERSHIP = {
  owner: FRAMED_SESSION_OWNER,
  visibility: 'private',
  shared_with: null,
  paused: false,
};

const SCHEDULE_ROWS = [
  {
    ...SCHEDULE_ROW_OWNERSHIP,
    name: 'hourly-sync',
    target_kind: 'tool',
    target_name: 'studio_demo_echo',
    cadence: { kind: 'interval', every: 3600, relative: false },
    enabled: true,
    next_run_at_ts: null,
    next_run_at_iso: null,
    error: null,
  },
  {
    ...SCHEDULE_ROW_OWNERSHIP,
    name: 'nightly-refresh',
    target_kind: 'tool',
    target_name: 'studio_demo_echo',
    cadence: {
      kind: 'crontab',
      minute: '0',
      hour: '2',
      day_of_month: '*',
      month_of_year: '*',
      day_of_week: '*',
    },
    enabled: true,
    next_run_at_ts: null,
    next_run_at_iso: null,
    error: null,
  },
  {
    ...SCHEDULE_ROW_OWNERSHIP,
    name: 'weekly-digest',
    target_kind: 'tool',
    target_name: 'studio_demo_echo',
    cadence: {
      kind: 'crontab',
      minute: '30',
      hour: '6',
      day_of_month: '*',
      month_of_year: '*',
      day_of_week: '1',
    },
    enabled: true,
    next_run_at_ts: null,
    next_run_at_iso: null,
    error: {
      message: 'the worker could not re-arm the schedule',
      at_iso: '2026-01-05T06:30:00+00:00',
    },
  },
  {
    ...SCHEDULE_ROW_OWNERSHIP,
    name: 'morning-brief',
    target_kind: 'agent',
    target_name: 'status-digest',
    cadence: {
      kind: 'crontab',
      minute: '0',
      hour: '8',
      day_of_month: '*',
      month_of_year: '*',
      day_of_week: '*',
    },
    enabled: true,
    next_run_at_ts: null,
    next_run_at_iso: null,
    error: null,
  },
  {
    ...SCHEDULE_ROW_OWNERSHIP,
    name: 'standup-ping',
    target_kind: 'session',
    target_name: DOCS_SESSION.id,
    cadence: { kind: 'interval', every: 86400, relative: false },
    enabled: true,
    next_run_at_ts: null,
    next_run_at_iso: null,
    error: null,
  },
];

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // The add-schedule dialog framing its door-contract section: the execution-key picker
    // (the identity a recurring fire runs as) and the four door-contract jq fields (Start /
    // Cancel / Resume / Extras) a parkable-driving schedule carries. Needs the scheduling
    // backend the docs-demo boot installs so `GET /api/schedules` answers 200 and the page
    // offers the create dialog. The action opens the dialog, fills a name / tool / cron,
    // picks the first execution key, then waits on the contract section. Nothing is
    // submitted, so no schedule is created and the frame is deterministic.
    name: 'schedule-contract',
    path: '/scheduling',
    wait: 'button:has-text("Add schedule")',
    action: async (page) => {
      await page.getByRole('button', { name: 'Add schedule' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add schedule' });
      await dialog.getByLabel('Name').fill('nightly-refresh');
      await dialog.getByRole('combobox', { name: 'Tool' }).click();
      await page.getByRole('option', { name: 'studio_demo_echo' }).click();
      await dialog.getByLabel('Cron expression').fill('0 2 * * *');
      // The door-contract section is the shot's subject: its execution-key picker is the
      // section's stable, unique signal (the jq field labels appear twice — a Field label
      // and the visual jq editor's own label). Pick the first key so the shot shows a bound
      // execution identity beside the four jq fields.
      const executionKey = dialog.getByRole('combobox', { name: 'Runs as' });
      await executionKey.waitFor({ state: 'visible', timeout: 8000 });
      await executionKey.click();
      await page.getByRole('option').first().click();
    },
  },
  {
    // The add-schedule dialog on an Agent target: the agent picked from the forced agent list
    // with the line under its picker, and the Input (with its line) and the Start expression
    // in the place of the tool's arguments and four jq fields. Nothing is submitted.
    name: 'schedule-agent-target',
    path: '/scheduling',
    wait: 'button:has-text("Add schedule")',
    setup: async (page) => {
      await stubGet(page, '/api/agents', { items: AGENT_TEMPLATES, total: AGENT_TEMPLATES.length });
    },
    action: async (page) => {
      await page.getByRole('button', { name: 'Add schedule' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add schedule' });
      await dialog.getByLabel('Name').fill('morning-brief');
      await pickRouteOption(page, dialog, 'Target kind', 'Agent');
      await pickRouteOption(page, dialog, 'Agent', 'status-digest v3');
      await dialog.getByLabel('Input').fill('{ "text": "Summarise the night." }');
      await page.mouse.move(0, 0);
    },
  },
  {
    // The schedules table with one row of each kind the page renders: an interval, a cron, a
    // row carrying the backend's last scheduling failure, and a row each targeting an agent and
    // the caller's session. The listing and the session list are FORCED (the demo backend
    // seeds no schedule and records no failure); the rows are fixed, so the frame is
    // deterministic. The session is laid over with the rows' owner, so each row shows its
    // owner's actions. The table's card is framed, leaving out the live server clock.
    name: 'scheduling-rows',
    path: '/scheduling',
    wait: 'text=Every 3600s',
    setup: async (page) => {
      await stubSessionFields(page, FRAMED_SESSION_FIELDS);
      await stubGet(page, '/api/sessions', { items: [DOCS_SESSION], total: 1 });
      await page.route(
        (url) => url.pathname === '/api/schedules',
        (route) =>
          route.request().method() === 'GET'
            ? route.fulfill({ json: { data: SCHEDULE_ROWS } })
            : route.fallback(),
      );
    },
    action: async (page) => {
      await page
        .locator('[data-testid="schedule-error-badge"]')
        .waitFor({ state: 'visible', timeout: 8000 });
      await page.getByText('Session · assistant v2').waitFor({ state: 'visible', timeout: 8000 });
    },
    frame: (page) => page.locator('.tai-card:has(table)'),
  },
  {
    // The add-schedule dialog with a four-field cron expression submitted: the cron field shows
    // its length error and nothing is sent, so no schedule is created.
    name: 'schedule-cron-error',
    path: '/scheduling',
    wait: 'button:has-text("Add schedule")',
    action: async (page) => {
      await page.getByRole('button', { name: 'Add schedule' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add schedule' });
      await dialog.getByLabel('Name').fill('nightly-refresh');
      await dialog.getByRole('combobox', { name: 'Tool' }).click();
      await page.getByRole('option', { name: 'studio_demo_echo' }).click();
      await dialog.getByLabel('Cron expression').fill('0 2 * *');
      await dialog.getByRole('button', { name: 'Create schedule' }).click();
      const cronError = dialog.getByText(
        'Use 5 fields (minute hour day-of-month month day-of-week)',
        { exact: false },
      );
      await cronError.waitFor({ state: 'visible', timeout: 8000 });
      // The submit leaves the dialog scrolled to its footer; bring the cron field and its error
      // back to the middle of the dialog, where the operator reads them.
      await cronError.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    },
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
