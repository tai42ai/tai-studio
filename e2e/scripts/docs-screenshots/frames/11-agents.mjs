/**
 * The Agents screen: forced agent templates, skills, stored files and published apps, since the
 * demo seeds one agent, installs no skill and has no sandbox to run an app in.
 *
 * - agents — the agents explorer over three agent templates (`GET /api/agents`, forced: the demo
 *   seeds one): their kinds, active versions and sharing.
 * - agent-skills-picker — a new agent's *Skills* picker open over its two groups, the installed
 *   skills (`GET /api/skills`, forced: the demo installs none) and the folders of the caller's
 *   stored files (forced), the installed skills' place left out.
 * - agent-skills — a saved agent's *Skills* section: an installed skill pinned at an older
 *   version than the one installed ("installed · v1.0.0 · saves as v1.2.0"), an installed skill
 *   chosen in the edit, and a folder of stored files.
 * - agent-kind-folders — a new agent's *Kind folders* section with a folder chosen, its picker
 *   open over its one group, *Your folders*.
 * - agents-apps — the Apps tab over three published apps (`GET /api/publications`, forced): one
 *   up with a test version beside its live one, one asleep and shared, one failed, under the
 *   count of the caller's apps.
 */
/** @import { Page } from '@playwright/test' */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { STATUS_DIGEST_TEMPLATE, stubAgentTemplates } from '../shared/agent-stubs.mjs';
import { WAIT_TIMEOUT } from '../shared/capture-target.mjs';
import { stubSessionFields } from '../shared/framed-session.mjs';
import { answerGet, liveData, stubGet } from '../shared/route-stubs.mjs';

/** The installed skills the agent editor's Skills picker offers (forced: the demo installs none). */
const INSTALLED_SKILLS = [
  { name: 'notes-helper', version: '1.2.0', description: 'Drafts notes from the open alerts.' },
  { name: 'style-check', version: '0.4.0', description: '' },
];

/** The stored files the agent editor's pickers draw folders from: the installed skills' place
 * among them, which the pickers leave out. */
const PICKER_STORED_FILES = [
  'guides/writing/README.md',
  'guides/writing/tone.md',
  'templates/status/summary.md',
  '.tai42-skills/notes-helper/1.2.0/SKILL.md',
].map((id) => ({
  id,
  owner: 'alice',
  visibility: 'private',
  shared_with: null,
  enabled: true,
  runs_as: null,
  runs_as_fingerprint: null,
  transferred_at: null,
  transferred_by: null,
}));

/** The saved agent's version body the Skills section frame opens: an installed skill pinned at
 * an older version than the one installed, and a folder of stored files. */
const PICKER_TEMPLATE_BODY = {
  kind: STATUS_DIGEST_TEMPLATE.kind,
  instructions: 'Summarise the open alerts.',
  environment: { image: null, packages: null },
  skills: [
    {
      name: 'notes-helper',
      item: 'notes-helper',
      version: '1.0.0',
      source: '.tai42-skills/notes-helper/1.0.0',
      files: ['.tai42-skills/notes-helper/1.0.0/SKILL.md'],
    },
    {
      name: 'writing',
      item: null,
      version: null,
      source: 'guides/writing',
      files: ['guides/writing/README.md', 'guides/writing/tone.md'],
    },
  ],
  kind_folders: [],
  tools: null,
  sandbox_profile: null,
  keep_running: false,
  kind_settings: {},
};

/** The saved agent as `GET /api/agents/{name}` returns it. */
const PICKER_TEMPLATE = {
  ...STATUS_DIGEST_TEMPLATE,
  ...PICKER_TEMPLATE_BODY,
  transferred_at: null,
  transferred_by: null,
};

/**
 * Serve the agent editor's reads: the kinds, the installed skills, the stored files and the
 * saved agent with its history, the session acting as the agent's owner.
 *
 * @param {Page} page
 */
async function stubAgentEditor(page) {
  await stubAgentTemplates(page);
  await stubSessionFields(page, { owner_user_id: PICKER_TEMPLATE.owner });
  await stubGet(page, '/api/skills', INSTALLED_SKILLS);
  await stubGet(page, '/api/storage/resources', { resources: PICKER_STORED_FILES });
  await stubGet(page, `/api/agents/${PICKER_TEMPLATE.name}`, PICKER_TEMPLATE);
  await stubGet(page, `/api/agents/${PICKER_TEMPLATE.name}/versions`, [
    {
      version: PICKER_TEMPLATE.version,
      body: PICKER_TEMPLATE_BODY,
      is_current: true,
      created_at: '2026-01-01T00:00:00Z',
      tags: [],
    },
  ]);
}

/** The published apps the `agents-apps` frame lists (forced). */
const LISTED_APPS = [
  {
    name: 'status-board',
    address: 'https://status-board.apps.example.com',
    live_version: 3,
    test_version: 4,
    app_state: 'up',
    files: { count: 12, bytes: 48213 },
  },
  {
    name: 'release-calendar',
    address: 'https://release-calendar.apps.example.com',
    live_version: 1,
    app_state: 'asleep',
    visibility: 'shared',
    shared_with: '*',
    files: { count: 5, bytes: 20480 },
  },
  {
    name: 'alert-relay',
    address: 'https://alert-relay.apps.example.com',
    live_version: 2,
    app_state: 'failed',
    files: { count: 7, bytes: 31744 },
  },
].map((app) => ({
  kind: 'app',
  domain: null,
  owner: 'alice',
  owner_display_name: 'Alice',
  visibility: 'private',
  shared_with: null,
  enabled: true,
  test_version: null,
  ...app,
}));

/**
 * Serve the published apps, and the caller's limits with those apps counted.
 *
 * @param {Page} page
 */
async function stubApps(page) {
  await stubGet(page, '/api/publications', { items: LISTED_APPS });
  await answerGet(page, '/api/me/limits', async (route) => ({
    ...(await liveData(route, '/api/me/limits')),
    max_apps: { limit: 5, used: LISTED_APPS.length },
  }));
}

/**
 * Open the agent editor picker whose field is `field`, in the section `section`.
 *
 * @param {Page} page
 * @param {string} section
 * @param {string} field
 */
async function openEditorPicker(page, section, field) {
  const add = page.getByRole('region', { name: section }).getByRole('combobox', { name: field });
  await add.scrollIntoViewIfNeeded();
  await add.click();
  await page.getByRole('listbox').waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
}

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // The agents explorer over the forced templates — one private, one shared with
    // everyone, one shared with named people — each row's name marked
    // (`data-testid="agent-name"`); the action waits for the last so the frame holds all three.
    name: 'agents',
    path: '/agents',
    wait: '[data-testid="agent-name"]',
    setup: stubAgentTemplates,
    action: async (page) => {
      await page
        .locator('[data-testid="agent-name"][data-agent="alert-relay"]')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // A new agent's Skills picker open: the Installed skills group, then Your folders, the
    // installed skills' place left out. The open list is the settled signal; the shot is the
    // viewport, which holds the list the popover draws outside the section.
    name: 'agent-skills-picker',
    path: '/agents?create=true',
    wait: 'text=Add a skill',
    setup: stubAgentEditor,
    action: async (page) => {
      await openEditorPicker(page, 'Skills', 'Add a skill');
      await page
        .getByRole('group', { name: 'Your folders' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
  {
    // A saved agent's Skills section: its pinned installed skill reading the version a save
    // takes, an installed skill chosen in this edit, and its folder; framed as the section.
    name: 'agent-skills',
    path: `/agents?agent=${PICKER_TEMPLATE.name}`,
    wait: 'text=installed · v1.0.0 · saves as v1.2.0',
    setup: stubAgentEditor,
    action: async (page) => {
      await openEditorPicker(page, 'Skills', 'Add a skill');
      await page.getByRole('option', { name: 'style-check' }).click();
      await page
        .getByRole('region', { name: 'Skills' })
        .getByText('installed · v0.4.0')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: (page) => page.getByRole('region', { name: 'Skills' }),
  },
  {
    // A new agent's Kind folders section with a folder chosen and its picker open over its
    // one group, Your folders; the shot is the viewport, which holds the open list.
    name: 'agent-kind-folders',
    path: '/agents?create=true',
    wait: 'text=Add a folder',
    setup: stubAgentEditor,
    action: async (page) => {
      await openEditorPicker(page, 'Kind folders', 'Add a folder');
      await page.getByRole('option', { name: 'templates/status' }).click();
      await page
        .getByRole('region', { name: 'Kind folders' })
        .getByRole('listitem')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await openEditorPicker(page, 'Kind folders', 'Add a folder');
    },
  },
  {
    // The Apps tab over the forced apps; the test version beside a live one is the settled
    // signal of the table, the count that of the header.
    name: 'agents-apps',
    path: '/agents?tab=apps',
    wait: 'text=test v4',
    setup: stubApps,
    action: async (page) => {
      await page
        .getByText(`${LISTED_APPS.length} of 5 apps`)
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
