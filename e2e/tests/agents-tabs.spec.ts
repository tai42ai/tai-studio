/**
 * The Agents page's tabs, against the LIVE boot skeleton with the session, the agents, the
 * sessions, the limits and the publications family served through `page.route`: the boot has no
 * publish domain.
 *
 * Legs: each tab at its own address under its own limit line, and a move between tabs that leaves
 * the other tab's filters behind; the tabs a caller's access covers; a session's own address; the
 * Apps tab's table with a test version beside the live one, its search, an app's page and the way
 * back; an app made and an app deleted; the Apps tab while publishing is off.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import {
  callerAgent,
  callerSession,
  stubAgents,
  stubCallerSessions,
  stubSessionPage,
} from './agent-session-stubs';
import { onAgentsPage, seedCredential } from './helpers';
import {
  publicationEntry,
  publicationRecord,
  publicationVersion,
  PUBLISHER,
  stubPublication,
  stubPublications,
  stubPublishing,
  stubPublishingOff,
} from './publishing-stubs';
import {
  actingAsSession,
  bodyOf,
  nextRequest,
  onlyReachSession,
  serveWrite,
  stubRead,
  stubSession,
} from './session-stubs';

const OFF_TEXT = 'publishing requires TAI_PUBLIC_BASE_URL to be set';
const NO_APPS = 'No apps yet.';

const APPS = [
  publicationEntry('board', { kind: 'app', test_version: 3, app_state: 'up' }),
  publicationEntry('relay', {
    kind: 'app',
    app_state: 'asleep',
    visibility: 'shared',
    shared_with: '*',
  }),
  publicationEntry('retired', { kind: 'app', app_state: 'asleep', enabled: false }),
];

const is = (path: string) => (pathname: string) => pathname === path;

/** Serve what the three tabs open on, the publications as `publications`. */
async function stubTabs(
  page: Page,
  publications: readonly Record<string, unknown>[] = [],
): Promise<void> {
  await seedCredential(page);
  await stubSession(page, actingAsSession(PUBLISHER));
  await stubAgents(page, [callerAgent(PUBLISHER)]);
  await stubCallerSessions(page, [callerSession(PUBLISHER)]);
  await stubPublishing(page, publications);
}

/** Narrow the caller's access to reading `paths`. */
async function limitReach(page: Page, paths: readonly string[]): Promise<void> {
  const reach = paths.map((path) => ({ path, methods: ['GET'] }));
  await stubSession(page, onlyReachSession('e2e-reader', reach));
}

function title(page: Page, name: string): Locator {
  return page.getByRole('heading', { level: 1, name, exact: true });
}

function tab(page: Page, name: string): Locator {
  return page.getByRole('tab', { name, exact: true });
}

async function expectSelected(page: Page, name: string): Promise<void> {
  await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
}

/** The link that opens the app `name` from its row. */
function appLink(page: Page, name: string): Locator {
  return page.getByRole('link', { name: `Open app ${name}`, exact: true });
}

/** The table's row of the app `name`. */
function appRow(page: Page, name: string): Locator {
  return page.getByRole('row').filter({ has: appLink(page, name) });
}

/** Serve the page of the app `name` with nothing published into it, and return its record. */
async function stubEmptyApp(page: Page, name: string): Promise<Record<string, unknown>> {
  const body = {
    kind: 'app',
    store: 'k3m9x2p7',
    preview: null,
    files: null,
    source: null,
    environment: null,
    start: null,
    port: null,
  };
  const record = publicationRecord(name, { kind: 'app', live: { version: 1, body } });
  const created = publicationVersion(name, 1, {
    body,
    is_live: true,
    preview_answers: false,
    preview_address: null,
  });
  await stubPublication(page, name, record, [created]);
  const lane = {
    state: 'nothing published',
    version: null,
    held_version: null,
    held_profile: null,
    started_at: null,
    start_error: null,
    start_output: null,
  };
  await stubRead(page, `/api/publications/${name}/app`, {
    data: { live: lane, test: lane, sandbox_profile: null },
  });
  return record;
}

test.describe('', { tag: needs() }, () => {
  test('each tab stands at its own address and leaves the other tabs’ filters behind', async ({
    page,
  }) => {
    await stubTabs(page, APPS);
    const agent = page.locator('[data-testid="agent-name"][data-agent="assistant"]');

    await page.goto('/agents?q=assist');
    await expect(title(page, 'Agents')).toBeVisible();
    await expect(page.getByRole('tab')).toHaveText(['Agents', 'Sessions', 'Apps']);
    await expectSelected(page, 'Agents');
    await expect(page.getByText('1 of 20 agents', { exact: true })).toBeVisible();
    await expect(agent).toBeVisible();

    await tab(page, 'Sessions').click();
    await expect(page).toHaveURL(onAgentsPage({ tab: 'sessions' }));
    await expect(title(page, 'Agents')).toBeVisible();
    await expect(page.getByText('0 of 5 sessions open', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Open session ses-e2e,/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open a session', exact: true })).toBeVisible();

    await tab(page, 'Apps').click();
    await expect(page).toHaveURL(onAgentsPage({ tab: 'apps' }));
    await page.reload();
    await expectSelected(page, 'Apps');
    await expect(page.getByText('0 of 5 apps', { exact: true })).toBeVisible();
    await expect(appLink(page, 'board')).toBeVisible();

    await tab(page, 'Agents').click();
    await expect(page).toHaveURL(onAgentsPage({}));
    await expect(agent).toBeVisible();
  });

  for (const { reads, tabs } of [
    { reads: ['/api/sessions'], tabs: ['Sessions'] },
    { reads: ['/api/publications'], tabs: ['Apps'] },
    { reads: ['/api/agents', '/api/publications'], tabs: ['Agents', 'Apps'] },
  ]) {
    test(`a caller who reads ${reads.join(' and ')} alone sees ${tabs.join(' and ')}`, async ({
      page,
    }) => {
      await stubTabs(page);
      await limitReach(page, reads);

      await page.goto('/agents');
      await expect(page.getByRole('tab')).toHaveText(tabs);
      await expect(page.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
      const sidebar = page.getByRole('navigation', { name: 'Primary' });
      await expect(sidebar.getByRole('link', { name: 'Agents', exact: true })).toBeVisible();
    });
  }

  test('an address naming a tab outside the caller’s access opens the first one inside it', async ({
    page,
  }) => {
    await stubTabs(page);
    await limitReach(page, ['/api/publications']);

    await page.goto('/agents?tab=sessions');
    await expectSelected(page, 'Apps');
    await expect(page.getByText(NO_APPS, { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        'Creating apps is outside your access — it needs write access to publications.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'New app…' })).toHaveCount(0);
  });

  test('a session’s own address opens it on the Sessions tab', async ({ page }) => {
    await stubTabs(page);
    await stubSessionPage(page, callerSession(PUBLISHER));

    await page.goto('/sessions/ses-e2e');
    await expect(page).toHaveURL(onAgentsPage({ tab: 'sessions', session: 'ses-e2e' }));
    await expect(title(page, 'assistant v2')).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);

    await page.getByRole('link', { name: 'Back to sessions' }).click();
    await expect(page).toHaveURL(onAgentsPage({ tab: 'sessions' }));
    await expectSelected(page, 'Sessions');
  });

  test('the Apps tab lists the apps alone, a test version beside the live one', async ({
    page,
  }) => {
    await stubTabs(page, [...APPS, publicationEntry('notes')]);

    await page.goto('/agents?tab=apps');
    await expect(page.getByRole('columnheader')).toHaveText([
      'Name',
      'Address',
      'Version',
      'App',
      'Visibility',
      'Actions',
    ]);
    await expect(page.getByRole('row')).toHaveCount(APPS.length + 1);
    await expect(appLink(page, 'notes')).toHaveCount(0);

    const board = appRow(page, 'board');
    const address = board.getByRole('link', { name: 'https://board.example.com' });
    await expect(address).toHaveAttribute('href', 'https://board.example.com');
    await expect(address).toHaveAttribute('target', '_blank');
    await expect(board.getByText('v2', { exact: true })).toBeVisible();
    await expect(board.getByText('test v3', { exact: true })).toBeVisible();
    await expect(appRow(page, 'relay').getByText(/^test v/)).toHaveCount(0);
    for (const [name, state, visibility] of [
      ['board', 'Up', 'Private'],
      ['relay', 'Asleep', 'Shared'],
      ['retired', 'Disabled', 'Private'],
    ] as const) {
      const cells = appRow(page, name).getByRole('cell');
      await expect(cells.nth(3)).toHaveText(state);
      await expect(cells.nth(4)).toHaveText(visibility);
    }
  });

  test('the Apps tab’s search stands in the address and clears', async ({ page }) => {
    await stubTabs(page, APPS);

    await page.goto('/agents?tab=apps');
    const search = page.getByRole('searchbox', { name: 'Search apps by name' });
    await search.fill('rel');
    await search.press('Enter');
    await expect(page).toHaveURL(onAgentsPage({ tab: 'apps', q: 'rel' }));
    await expect(appLink(page, 'relay')).toBeVisible();
    await expect(appLink(page, 'board')).toHaveCount(0);

    await page.goto('/agents?tab=apps&q=absent');
    await expect(page.getByText('No apps match these filters.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page).toHaveURL(onAgentsPage({ tab: 'apps' }));
    await expect(appLink(page, 'board')).toBeVisible();
  });

  test('an app opens at its own address and leads back to the Apps tab', async ({ page }) => {
    await stubTabs(page, APPS);
    await stubEmptyApp(page, 'board');

    await page.goto('/agents?tab=apps');
    await appLink(page, 'board').click();
    await expect(page).toHaveURL(onAgentsPage({ tab: 'apps', app: 'board' }));
    await page.reload();
    await expect(title(page, 'board')).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);

    await page.getByRole('link', { name: 'Back to apps' }).click();
    await expect(page).toHaveURL(onAgentsPage({ tab: 'apps' }));
    await expect(appLink(page, 'board')).toBeVisible();
  });

  test('a new app is made with its kind fixed and opens on its page', async ({ page }) => {
    await stubTabs(page);
    const app = await stubEmptyApp(page, 'board');
    await serveWrite(page, 'POST', is('/api/publications'), { data: app });

    await page.goto('/agents?tab=apps');
    await expect(page.getByText(NO_APPS, { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        'Publish a folder of a session as an app, or create one here and publish into it later.',
        { exact: true },
      ),
    ).toBeVisible();
    await page.getByRole('button', { name: 'New app…', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'New publication' });
    await expect(dialog.getByText('App', { exact: true })).toBeVisible();
    await expect(dialog.getByRole('combobox')).toHaveCount(0);
    await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('board');
    const sent = nextRequest(page, 'POST', is('/api/publications'));
    await dialog.getByRole('button', { name: 'Create' }).click();
    expect(bodyOf(await sent)).toEqual({ name: 'board', kind: 'app' });

    await expect(page).toHaveURL(onAgentsPage({ tab: 'apps', app: 'board' }));
    await expect(title(page, 'board')).toBeVisible();
    await expect(
      page.getByText('Publish a folder of a session as this app, or ask an agent to.'),
    ).toBeVisible();
  });

  test('an app is deleted from its row', async ({ page }) => {
    const path = '/api/publications/board';
    await stubTabs(page, [publicationEntry('board', { kind: 'app', app_state: 'up' })]);
    await serveWrite(page, 'DELETE', is(path), { data: { name: 'board' } });

    await page.goto('/agents?tab=apps');
    await page.getByRole('button', { name: 'Actions for board' }).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Open', 'Delete…']);
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    const confirm = page.getByRole('dialog', { name: 'Delete board?' });
    await stubPublications(page, []);
    const sent = nextRequest(page, 'DELETE', is(path));
    await confirm.getByRole('button', { name: 'Delete publication' }).click();
    await sent;
    await expect(confirm).toHaveCount(0);
    await expect(page.getByText(NO_APPS, { exact: true })).toBeVisible();
  });

  test('the Apps tab shows the server’s own text while publishing is off', async ({ page }) => {
    await stubTabs(page);
    await stubPublishingOff(page, OFF_TEXT);

    await page.goto('/agents?tab=apps');
    await expectSelected(page, 'Apps');
    await expect(page.getByText('Publishing is not configured', { exact: true })).toBeVisible();
    await expect(page.getByText(OFF_TEXT, { exact: true })).toBeVisible();
    await expect(page.getByText(NO_APPS, { exact: true })).toHaveCount(0);
    for (const name of ['New app…', 'Retry']) {
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    }
  });
});
