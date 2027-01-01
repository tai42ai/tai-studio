/**
 * The Publishing screen: the publications its seed makes, and one forced app, since the demo has
 * no sandbox to run an app in.
 *
 * - publishing — the Published tab over the four seeded publications: files, a chat, and an app
 *   with nothing published in it yet.
 * - publishing-upload — the publish dialog on a new publication, the files of `docs-demo/site`
 *   chosen in it. Nothing is published.
 * - publishing-detail — the page of the seeded `handbook`: its address and its three versions, the
 *   newest published without going live (their times are forced: a version is stamped when the
 *   seed publishes it).
 * - publishing-app — the App card of an app's page: its live copy up and its test copy failed, each
 *   with the output of its start (forced).
 * - publishing-domain — the Domain tab over the demo's own publish domain.
 */
/** @import { Page } from '@playwright/test' */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { fitPage, WAIT_TIMEOUT } from '../shared/capture-target.mjs';
import { fitInDialogBody } from '../shared/form-acts.mjs';
import {
  FRAMED_SESSION_FIELDS,
  FRAMED_SESSION_OWNER,
  stubSessionFields,
} from '../shared/framed-session.mjs';
import { answerGet, liveData, stubGet } from '../shared/route-stubs.mjs';

const visible = /** @type {const} */ ({ state: 'visible', timeout: WAIT_TIMEOUT });

/** The files the `publishing-upload` frame chooses. */
const SITE_DIR = fileURLToPath(new URL('../../../docs-demo/site/', import.meta.url));

/**
 * When each version of `handbook` was written, by its number (forced).
 *
 * @type {Record<number, string>}
 */
const HANDBOOK_WRITTEN_AT = {
  1: '2026-12-01T09:00:00Z',
  2: '2026-12-02T14:30:00Z',
  3: '2026-12-03T10:15:00Z',
};

/**
 * The body of a version of the `status-board` app, published from a session (forced).
 *
 * @param {string} preview
 * @param {{ count: number, bytes: number }} files
 */
const appVersionBody = (preview, files) => ({
  kind: 'app',
  store: 'k3m9x2p7',
  preview,
  files,
  source: {
    kind: 'session',
    session: 'ses-docs',
    agent: 'assistant',
    agent_version: 2,
    path: 'status-board',
  },
  environment: null,
  start: 'python serve.py',
  port: 8080,
});

/** The live version of `status-board` and its version under test (forced). */
const APP_LIVE_VERSION = {
  version: 3,
  created_at: '2026-12-02T09:00:00Z',
  body: appVersionBody('a1b2c3d4', { count: 12, bytes: 48213 }),
  is_live: true,
  is_test: false,
  preview_answers: false,
  preview_address: null,
};
const APP_TEST_VERSION = {
  version: 4,
  created_at: '2026-12-03T11:00:00Z',
  body: appVersionBody('e5f6g7h8', { count: 13, bytes: 50176 }),
  is_live: false,
  is_test: true,
  preview_answers: true,
  preview_address: 'https://status-board--e5f6g7h8.apps.example.com',
};

/** The `status-board` app, the framed caller's own (forced). */
const APP = {
  name: 'status-board',
  kind: 'app',
  owner: FRAMED_SESSION_OWNER,
  owner_display_name: FRAMED_SESSION_OWNER,
  visibility: 'private',
  shared_with: null,
  enabled: true,
  address: 'https://status-board.apps.example.com',
  live: { version: APP_LIVE_VERSION.version, body: APP_LIVE_VERSION.body },
  test: APP_TEST_VERSION,
  settings: { tools: [], sandbox_profile: null, target: null, domain: null },
  runs_as: FRAMED_SESSION_OWNER,
};

/** The app's two lanes: the live one up on its version, the test one failed at its start (forced). */
const APP_LANES = {
  live: {
    state: 'up',
    version: APP_LIVE_VERSION.version,
    held_version: APP_LIVE_VERSION.version,
    held_profile: null,
    started_at: '2026-12-03T08:00:00Z',
    start_error: null,
    start_output: 'Loading 12 boards\nListening on 0.0.0.0:8080',
  },
  test: {
    state: 'failed',
    version: APP_TEST_VERSION.version,
    held_version: APP_TEST_VERSION.version,
    held_profile: null,
    started_at: '2026-12-03T11:02:00Z',
    start_error: 'the start command ended without listening on port 8080',
    start_output:
      'Traceback (most recent call last):\n  File "serve.py", line 3, in <module>\n    import charts\nModuleNotFoundError: No module named \'charts\'',
  },
  sandbox_profile: null,
};

/**
 * Serve every read the page of `status-board` makes of the app.
 *
 * @param {Page} page
 */
async function stubApp(page) {
  const path = `/api/publications/${APP.name}`;
  await stubSessionFields(page, FRAMED_SESSION_FIELDS);
  await stubGet(page, path, APP);
  await stubGet(page, `${path}/versions`, [APP_LIVE_VERSION, APP_TEST_VERSION]);
  await stubGet(page, `${path}/app`, APP_LANES);
}

/**
 * The table row that holds the text `text` whole.
 *
 * @param {Page} page
 * @param {string} text
 */
const rowOf = (page, text) =>
  page.getByRole('row').filter({ has: page.getByText(text, { exact: true }) });

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // The live list: a page kind reads by its label once the publishing facts have landed.
    name: 'publishing',
    path: '/publishing',
    wait: 'a[aria-label="Open publication handbook"]',
    action: async (page) => {
      for (const [name, shown] of /** @type {const} */ ([
        ['chat-line', 'Chat'],
        ['handbook', 'Serving'],
        ['release-calendar', 'Nothing published'],
        ['release-notes', 'Shared with 1'],
      ])) {
        await rowOf(page, name).getByText(shown, { exact: true }).waitFor(visible);
      }
    },
  },
  {
    // The publish dialog, its reads live: a new publication named, and files chosen as its
    // upload. It is captured whole, and nothing is submitted.
    name: 'publishing-upload',
    path: '/publishing',
    wait: 'button:has-text("Publish…")',
    action: async (page) => {
      await page.getByRole('button', { name: 'Publish…', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Publish', exact: true });
      await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('field-guide');
      const files = (await readdir(SITE_DIR)).sort();
      const opened = page.waitForEvent('filechooser');
      await dialog.getByRole('button', { name: 'Choose files' }).click();
      await (await opened).setFiles(files.map((file) => `${SITE_DIR}${file}`));
      await dialog.getByText(new RegExp(`^${files.length} files, `)).waitFor(visible);
      await page.mouse.move(0, 0);
      await fitInDialogBody(
        page,
        dialog.getByRole('heading', { name: 'Publish', exact: true }),
        dialog.getByRole('button', { name: 'Publish', exact: true }),
      );
    },
    frame: (page) => page.getByRole('dialog'),
  },
  {
    // The seeded files publication's page, whole; its versions are the live ones under fixed times.
    name: 'publishing-detail',
    path: '/publishing?publication=handbook',
    wait: 'text=Published from Storage: follow-up.md',
    setup: async (page) => {
      const path = '/api/publications/handbook/versions';
      await answerGet(page, path, async (route) => {
        /** @type {{ version: number }[]} */
        const versions = await liveData(route, path);
        return versions.map((version) => ({
          ...version,
          created_at: HANDBOOK_WRITTEN_AT[version.version],
        }));
      });
    },
    action: async (page) => {
      await rowOf(page, 'v3').getByRole('button', { name: 'Go live…' }).waitFor(visible);
      await page.getByRole('button', { name: 'Save settings' }).waitFor(visible);
      await fitPage(page);
    },
  },
  {
    // The App card of an app's page, captured whole: both lanes with their start output, and the
    // sandbox profile the app runs under.
    name: 'publishing-app',
    path: `/publishing?publication=${APP.name}`,
    wait: 'text=Listening on 0.0.0.0:8080',
    setup: stubApp,
    action: async (page) => {
      await page
        .getByRole('region', { name: 'App', exact: true })
        .getByRole('combobox', { name: 'Sandbox profile' })
        .waitFor(visible);
      await fitPage(page);
    },
    frame: (page) => page.getByRole('region', { name: 'App', exact: true }),
  },
  {
    // The Domain tab, whole. Its field reads the setting on its own, after the publishing facts.
    name: 'publishing-domain',
    path: '/publishing?tab=domain',
    wait: 'h2:has-text("What the front door needs")',
    action: async (page) => {
      await page.getByRole('textbox', { name: 'Publish domain' }).waitFor(visible);
      await fitPage(page);
    },
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
