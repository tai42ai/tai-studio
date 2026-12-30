/**
 * The Agents screen against the LIVE boot skeleton: the explorer, the agent editor, the
 * share dialog and the delete. The lean boot seeds no agent and installs no skill, so the kinds,
 * the installed skills, the stored files the pickers read, the served templates and the
 * template writes are answered through `page.route`, and the
 * session is the live one as a key of the templates' owner, or that owner signed in for the
 * share with everyone; the deployment's defaults
 * (`GET /api/agent-defaults`) and the sandbox profiles are the live server's own, so the
 * editor's prefill is read against the route's answer.
 *
 * Legs: the explorer's rows with their kind, version and sharing, and its kind filter
 * with "Clear filters"; the editor's sections in order, the *Instructions* prefill equal
 * to the route's `instructions`, the save of a new agent and its taken name under Name;
 * the *Skills* picker's two groups, an installed skill and a folder chosen and saved, the
 * *Kind folders* picker's one group, and a saved installed skill's chip reading;
 * the share dialog's share with everyone; the delete's refusal with open sessions.
 */
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { stubOpenSessionsLimit } from './agent-session-stubs';
import { API_KEY, seedCredential } from './helpers';
import { signedInSession, stubRead, stubSession } from './session-stubs';

const KINDS = [
  {
    name: 'echo',
    description: 'Answers each turn with its input.',
    capabilities: { custom_image: false, images: false, structured_output: false },
    kind_settings_schema: {},
    skills_path: 'skills',
    signin_connector: null,
  },
  {
    name: 'relay',
    description: 'Passes each turn on.',
    capabilities: { custom_image: true, images: false, structured_output: false },
    kind_settings_schema: { type: 'object', properties: { target: { type: 'string' } } },
    skills_path: 'skills',
    signin_connector: null,
  },
];

/** The served template's listing row. */
const TEMPLATE_ROW = {
  name: 'status-digest',
  kind: 'echo',
  version: 3,
  owner: 'alice',
  visibility: 'private',
  shared_with: null,
  enabled: true,
};

const TEMPLATES = [
  TEMPLATE_ROW,
  {
    name: 'alert-relay',
    kind: 'relay',
    version: 1,
    owner: 'alice',
    visibility: 'shared',
    shared_with: '*',
    enabled: true,
  },
];

/** The served template's version body: a version's fields alone, as its history lists them. */
const TEMPLATE_BODY = {
  kind: TEMPLATE_ROW.kind,
  instructions: 'Summarise the open alerts.',
  environment: { image: null, packages: null },
  skills: [],
  kind_folders: [],
  tools: null,
  sandbox_profile: null,
  keep_running: false,
  kind_settings: {},
};

const TEMPLATE_VIEW = {
  ...TEMPLATE_ROW,
  ...TEMPLATE_BODY,
  transferred_at: null,
  transferred_by: null,
};

const INSTALLED_SKILLS = [
  { name: 'notes-helper', version: '1.2.0', description: 'Drafts notes from the open alerts.' },
];

/** The stored files the pickers read: a folder of the caller's and the installed skills' place. */
const STORED_FILES = ['guides/writing/README.md', '.tai42-skills/notes-helper/1.2.0/SKILL.md'].map(
  (id) => ({
    id,
    owner: 'alice',
    visibility: 'private',
    shared_with: null,
    enabled: true,
    runs_as: null,
    runs_as_fingerprint: null,
    transferred_at: null,
    transferred_by: null,
  }),
);

const SECTIONS = [
  'Identity',
  'Instructions',
  'Environment',
  'Skills',
  'Tools',
  'Sandbox profile',
  'Sessions',
  'Kind folders',
];

/** Answer the writes of `pathname` (any method but GET) with `status` and `body`. */
async function stubWrite(
  page: Page,
  pathname: string,
  status: number,
  body: unknown,
): Promise<void> {
  await page.route(
    (url) => url.pathname === pathname,
    async (route) => {
      if (route.request().method() === 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({ status, json: body });
    },
  );
}

/** The session as a key of `alice`, the owner of every served template. */
function ownerKeySession() {
  return {
    access_control_enabled: true,
    owner_user_id: 'alice',
    principal: { user_id: 'alice', display_name: 'alice', kind: 'human' },
  };
}

async function stubAgentsScreen(page: Page): Promise<void> {
  await seedCredential(page);
  await stubSession(page, ownerKeySession);
  await stubRead(page, '/api/agents', { data: { items: TEMPLATES, total: TEMPLATES.length } });
  await stubRead(page, '/api/agent-kinds', { data: { items: KINDS, total: KINDS.length } });
  await stubRead(page, '/api/agents/status-digest', { data: TEMPLATE_VIEW });
  await stubRead(page, '/api/agents/status-digest/versions', {
    data: [3, 2, 1].map((version) => ({
      version,
      body: TEMPLATE_BODY,
      is_current: version === 3,
      created_at: '2026-01-01T00:00:00Z',
      tags: version === 2 ? ['stable'] : [],
    })),
  });
}

async function liveDefaultInstructions(request: APIRequestContext): Promise<string> {
  const response = await request.get('/api/agent-defaults', {
    headers: { Authorization: `Bearer ${API_KEY}` },
  });
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { data: { instructions: string } };
  return body.data.instructions;
}

function agentCell(page: Page, name: string) {
  return page.locator(`[data-testid="agent-name"][data-agent="${name}"]`);
}

test.describe('', { tag: needs() }, () => {
  test('the explorer lists each agent with its kind, version and sharing, and filters by kind', async ({
    page,
  }) => {
    await stubAgentsScreen(page);
    await page.goto('/agents');
    await expect(agentCell(page, 'status-digest')).toBeVisible();
    await expect(agentCell(page, 'alert-relay')).toBeVisible();
    const digest = page.getByRole('row', { name: /status-digest/ });
    const relay = page.getByRole('row', { name: /alert-relay/ });
    await expect(digest).toContainText('echo');
    await expect(digest).toContainText('v3');
    await expect(digest).toContainText('Private');
    const relayCells = relay.getByRole('cell');
    await expect(relayCells.nth(1)).toHaveText('relay');
    await expect(relayCells.nth(2)).toHaveText('v1');
    await expect(relay).toContainText('Shared');

    const filters = page.getByRole('group', { name: 'Filter agents' });
    await filters.getByRole('combobox', { name: 'Kind' }).click();
    await page.getByRole('option', { name: 'relay' }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('kind')).toBe('relay');
    await expect(agentCell(page, 'status-digest')).toHaveCount(0);

    await page.goto('/agents?kind=relay&visibility=private');
    await expect(page.getByText('No agents match these filters.')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(agentCell(page, 'status-digest')).toBeVisible();
  });

  test("the new agent's editor draws every section and prefills the route's default agent file", async ({
    page,
    request,
  }) => {
    const instructions = await liveDefaultInstructions(request);
    await stubAgentsScreen(page);
    await page.goto('/agents');
    await page.getByRole('button', { name: 'New agent' }).first().click();

    const nav = page.getByRole('navigation', { name: 'Agent sections' });
    await expect(nav.getByRole('link')).toHaveText(SECTIONS);
    await expect(page.getByRole('textbox', { name: 'Agent file' })).toHaveValue(instructions);
    await expect(page.getByRole('button', { name: 'Save as v1' })).toBeVisible();

    // A kind with settings and a custom image adds its section and its image field.
    await page.getByRole('combobox', { name: 'Kind' }).click();
    await page.getByRole('option', { name: 'relay — Passes each turn on.' }).click();
    await expect(nav.getByRole('link')).toHaveText([...SECTIONS, 'Kind settings']);
    await expect(page.getByRole('textbox', { name: 'Image' })).toBeVisible();
  });

  test('a new agent saves as v1 and opens its page; a taken name shows the server text under Name', async ({
    page,
  }) => {
    await stubAgentsScreen(page);
    let conflict = true;
    await page.route(
      (url) => url.pathname === '/api/agents',
      async (route) => {
        if (route.request().method() !== 'POST') {
          await route.fallback();
          return;
        }
        if (conflict) {
          await route.fulfill({
            status: 409,
            json: { error: 'agent status-digest already exists', field: 'name' },
          });
          return;
        }
        await route.fulfill({ json: { data: TEMPLATE_VIEW } });
      },
    );
    await page.goto('/agents?create=true');
    await page.getByRole('textbox', { name: 'Name' }).fill('status-digest');
    await page.getByRole('combobox', { name: 'Kind' }).click();
    await page.getByRole('option', { name: 'echo — Answers each turn with its input.' }).click();
    await page.getByRole('button', { name: 'Save as v1' }).click();

    await expect(page.getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription(
      'agent status-digest already exists',
    );
    await expect(page.getByRole('button', { name: 'Reload' })).toHaveCount(0);

    conflict = false;
    await page.getByRole('button', { name: 'Save as v1' }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('agent')).toBe('status-digest');
    await expect(page.getByRole('heading', { level: 1, name: 'status-digest' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save as v4' })).toBeVisible();
  });

  async function stubPickerReads(page: Page): Promise<void> {
    await stubRead(page, '/api/skills', { data: INSTALLED_SKILLS });
    await stubRead(page, '/api/storage/resources', { data: { resources: STORED_FILES } });
  }

  test("the Skills picker offers the installed skills and the caller's folders, and a new agent saves each as its entry", async ({
    page,
  }) => {
    await stubAgentsScreen(page);
    await stubPickerReads(page);
    let created: unknown = null;
    await page.route(
      (url) => url.pathname === '/api/agents',
      async (route) => {
        if (route.request().method() !== 'POST') {
          await route.fallback();
          return;
        }
        created = route.request().postDataJSON();
        await route.fulfill({ json: { data: TEMPLATE_VIEW } });
      },
    );
    await page.goto('/agents?create=true');
    await page.getByRole('textbox', { name: 'Name' }).fill('status-digest');
    await page.getByRole('combobox', { name: 'Kind' }).click();
    await page.getByRole('option', { name: 'echo — Answers each turn with its input.' }).click();

    const skills = page.getByRole('region', { name: 'Skills' });
    await expect(skills).toContainText(
      'No skills. Add an installed skill or a folder from your storage.',
    );
    const addSkill = skills.getByRole('combobox', { name: 'Add a skill' });
    await expect(addSkill).toHaveText('Add an installed skill or a folder from your storage…');
    await addSkill.click();
    await expect(page.getByRole('combobox', { name: 'Search skills and folders' })).toBeFocused();
    await expect(
      page.getByRole('group', { name: 'Installed skills' }).getByRole('option'),
    ).toHaveText(['notes-helper — Drafts notes from the open alerts.']);
    await expect(page.getByRole('group', { name: 'Your folders' }).getByRole('option')).toHaveText([
      'guides',
      'guides/writing',
    ]);
    await page
      .getByRole('option', { name: 'notes-helper — Drafts notes from the open alerts.' })
      .click();
    await addSkill.click();
    await page.getByRole('option', { name: 'guides/writing', exact: true }).click();
    await expect(skills.getByRole('list', { name: 'Skills' }).getByRole('listitem')).toHaveText([
      /^notes-helper\s*installed · v1\.2\.0/,
      /^writing\s*guides\/writing/,
    ]);
    // The folder above the added one is still left to add.
    await expect(addSkill).toHaveText('Add an installed skill or a folder from your storage…');

    const kindFolders = page.getByRole('region', { name: 'Kind folders' });
    const addFolder = kindFolders.getByRole('combobox', { name: 'Add a folder' });
    await expect(addFolder).toHaveText('Add a folder from your storage…');
    await addFolder.click();
    await expect(page.getByRole('group', { name: 'Your folders' }).getByRole('option')).toHaveText([
      'guides',
      'guides/writing',
    ]);
    await expect(page.getByRole('group', { name: 'Installed skills' })).toHaveCount(0);
    await page.getByRole('option', { name: 'guides/writing', exact: true }).click();
    await expect(
      kindFolders.getByRole('list', { name: 'Kind folders' }).getByRole('listitem'),
    ).toHaveText([/^writing\s*guides\/writing/]);

    await page.getByRole('button', { name: 'Save as v1' }).click();
    await expect.poll(() => created).not.toBeNull();
    expect(created).toMatchObject({
      name: 'status-digest',
      skills: [
        { name: 'notes-helper', item: 'notes-helper' },
        { name: 'writing', source: 'guides/writing' },
      ],
      kind_folders: [{ name: 'writing', source: 'guides/writing' }],
    });
    const body = created as { skills: Record<string, unknown>[] };
    expect(Object.keys(body.skills[0] ?? {}).sort()).toEqual(['item', 'name']);
  });

  test('a saved installed skill reads its pinned version and the version a save takes', async ({
    page,
  }) => {
    await stubAgentsScreen(page);
    await stubPickerReads(page);
    await stubRead(page, '/api/agents/status-digest', {
      data: {
        ...TEMPLATE_VIEW,
        skills: [
          {
            name: 'notes-helper',
            item: 'notes-helper',
            version: '1.0.0',
            source: '.tai42-skills/notes-helper/1.0.0',
            files: ['.tai42-skills/notes-helper/1.0.0/SKILL.md'],
          },
        ],
      },
    });
    await page.goto('/agents?agent=status-digest');
    const chips = page
      .getByRole('region', { name: 'Skills' })
      .getByRole('list', { name: 'Skills' })
      .getByRole('listitem');
    await expect(chips).toHaveText([/^notes-helper\s*installed · v1\.0\.0 · saves as v1\.2\.0$/]);
    await expect(page.getByRole('button', { name: 'Remove skill notes-helper' })).toBeVisible();
  });

  test('the share dialog shares the agent with everyone', async ({ page }) => {
    await stubAgentsScreen(page);
    // A member shares with everyone signed in, never with a key.
    await stubSession(page, signedInSession('alice'));
    await stubOpenSessionsLimit(page, 0, 5);
    let shared: unknown = null;
    await page.route(
      (url) => url.pathname === '/api/agents/status-digest/share',
      async (route) => {
        shared = route.request().postDataJSON();
        await route.fulfill({
          json: { data: { name: 'status-digest', visibility: 'shared', shared_with: '*' } },
        });
      },
    );
    await page.goto('/agents?agent=status-digest');
    await expect(page.getByTestId('agent-sharing')).toHaveText('Private');
    await page.getByRole('button', { name: 'Share…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Share status-digest' });
    await expect(dialog).toContainText(
      'People you share with can open their own sessions from this agent. Your sessions and connections are never shared.',
    );
    await dialog.getByRole('button', { name: 'Share', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(shared).toEqual({ with: '*' });
  });

  test('the delete of an agent with open sessions shows the server refusal', async ({ page }) => {
    await stubAgentsScreen(page);
    await stubWrite(page, '/api/agents/status-digest', 409, {
      error: 'agent status-digest has 2 open sessions',
    });
    await page.goto('/agents?agent=status-digest');
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: 'Delete status-digest?' });
    await confirm.getByRole('button', { name: 'Delete agent' }).click();
    await expect(confirm).toContainText('agent status-digest has 2 open sessions');
  });
});
