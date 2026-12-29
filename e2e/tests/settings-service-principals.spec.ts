/**
 * The Settings "Service principals" tab: its rows over the principals listing (the service
 * principals alone, in display-name order, with their Role column — the persons and the
 * deployment's own principal absent), "Team things…" with the administrators told, the
 * principal's own five acts through its row menu, each through its dialog to its route, the
 * listing read again; "Create a service principal" creating a `service`; and the tab absent
 * for a caller whose projection does not reach the listing. The reads and writes each case
 * asserts are served through `page.route`, the listing from a list the case's writes change;
 * the session is the live one.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential } from './helpers';
import {
  bodyOf,
  nextRequest,
  onlyReachSession,
  serveWrite,
  stubRead,
  stubSession,
} from './session-stubs';

const PRINCIPALS = '/api/auth/principals';
const ROBOT_PATH = `${PRINCIPALS}/svc-robot`;
const CREATED = '2026-07-11T00:00:00Z';

/** The service principal the principal writes answer. */
function principal(userId: string, name: string, disabled = false) {
  return {
    user_id: userId,
    kind: 'service',
    display_name: name,
    created_at: CREATED,
    created_by: 'p-admin',
    disabled,
  };
}

/** A listing row: the service principal with its role. */
function service(
  userId: string,
  name: string,
  overrides: { disabled?: boolean; role?: string | null } = {},
) {
  return {
    ...principal(userId, name, overrides.disabled),
    role: overrides.role === undefined ? 'viewer' : overrides.role,
  };
}

const PERSON = { ...service('p-person', 'A person', { role: 'admin' }), kind: 'human' };
const DEPLOYMENT = { ...service('deployment', 'deployment', { role: null }), kind: 'deployment' };

/** The listing the tab reads, changed by a case's writes. */
interface Listing {
  rows: unknown[];
}

/** Serve `GET /api/auth/principals` from `listing` at the moment of each read. */
async function serveListing(page: Page, listing: Listing): Promise<void> {
  await page.route(
    (url) => url.pathname === PRINCIPALS,
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({ json: { data: listing.rows } });
    },
  );
}

async function openTab(page: Page, listing: Listing): Promise<Locator> {
  await serveListing(page, listing);
  await stubRead(page, '/api/auth/roles', {
    data: [
      { name: 'viewer', description: 'Read-only.', allow_all: false, grants: {} },
      { name: 'editor', description: 'Read and write.', allow_all: false, grants: {} },
    ],
  });
  await seedCredential(page);
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Service principals' }).click();
  return page.getByRole('tabpanel', { name: 'Service principals' });
}

/** Open the act `item` from the row menu of the service principal `name`. */
async function chooseAct(page: Page, panel: Locator, name: string, item: string): Promise<void> {
  await panel.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

function withRobot(robot = service('svc-robot', 'Robot')): Listing {
  return {
    rows: [service('svc-zed', 'Zed', { disabled: true, role: null }), PERSON, DEPLOYMENT, robot],
  };
}

test.describe('Service principals', { tag: needs('kind:identity') }, () => {
  test('lists the service principals alone, in display-name order, with their role', async ({
    page,
  }) => {
    const panel = await openTab(page, withRobot());
    await expect(panel.getByRole('rowheader')).toHaveText(['Robot', 'Zed']);
    await expect(panel.getByRole('columnheader', { name: 'Role' })).toBeVisible();
    await expect(panel.getByRole('row', { name: /Robot/ }).getByText('viewer')).toBeVisible();
    await expect(panel.getByRole('row', { name: /Zed/ }).getByText('No role')).toBeVisible();
    await expect(panel.getByText('A person')).toHaveCount(0);
    await expect(panel.getByRole('rowheader', { name: 'deployment' })).toHaveCount(0);
  });

  test('is absent for a caller whose projection does not reach the listing', async ({ page }) => {
    await seedCredential(page);
    await stubSession(
      page,
      onlyReachSession('e2e-scoped', [{ path: '/api/auth/api-keys', methods: ['GET'] }]),
    );
    await page.goto('/settings');
    await expect(page.getByRole('tab', { name: 'API keys' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Service principals' })).toHaveCount(0);
  });

  test('creates a service principal through POST and shows the new row', async ({ page }) => {
    const listing = withRobot();
    await serveWrite(page, 'POST', (path) => path === PRINCIPALS, {
      data: principal('svc-bot', 'Bot'),
    });
    const panel = await openTab(page, listing);
    await panel.getByRole('button', { name: 'Create a service principal' }).click();
    const dialog = page.getByRole('dialog', { name: 'Create a service principal' });
    await dialog.getByRole('textbox', { name: 'Display name' }).fill('Bot');
    await dialog.getByRole('combobox', { name: 'Role' }).click();
    await page.getByRole('option', { name: 'editor', exact: true }).click();
    const sent = nextRequest(page, 'POST', (path) => path === PRINCIPALS);
    listing.rows = [...listing.rows, service('svc-bot', 'Bot', { role: 'editor' })];
    await dialog.getByRole('button', { name: 'Create principal' }).click();

    expect(bodyOf(await sent)).toEqual({ kind: 'service', display_name: 'Bot', role: 'editor' });
    await expect(dialog).toBeHidden();
    await expect(panel.getByRole('rowheader', { name: 'Bot', exact: true })).toBeVisible();
  });

  test("opens a principal's team things, its Transfer line telling the administrators", async ({
    page,
  }) => {
    await stubRead(page, '/api/ownership/team-things', {
      data: {
        items: [{ kind: 'schedules', name: 'nightly', owner: 'svc-robot', enabled: false }],
        next: null,
      },
    });
    await stubRead(page, '/api/auth/members', { data: { members: [], invites: [] } });
    const panel = await openTab(page, withRobot());
    await panel
      .getByRole('row', { name: /Robot/ })
      .getByRole('button', { name: 'Team things…' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Team things of Robot' });
    await dialog.getByRole('button', { name: 'Actions for nightly' }).click();
    await page.getByRole('menuitem', { name: 'Transfer…' }).click();
    await expect(
      page
        .getByRole('dialog', { name: 'Transfer nightly' })
        .getByText(/The administrators are told\.$/),
    ).toBeVisible();
  });

  test('Rename… sends the display name and the row reads the new name', async ({ page }) => {
    const listing = withRobot();
    await serveWrite(page, 'PUT', (path) => path === ROBOT_PATH, {
      data: principal('svc-robot', 'Robot two'),
    });
    const panel = await openTab(page, listing);
    await chooseAct(page, panel, 'Robot', 'Rename…');
    const dialog = page.getByRole('dialog', { name: 'Rename Robot' });
    await dialog.getByRole('textbox', { name: 'Display name' }).fill('Robot two');
    const sent = nextRequest(page, 'PUT', (path) => path === ROBOT_PATH);
    listing.rows = withRobot(service('svc-robot', 'Robot two')).rows;
    await dialog.getByRole('button', { name: 'Save' }).click();

    expect(bodyOf(await sent)).toEqual({ display_name: 'Robot two' });
    await expect(panel.getByRole('rowheader', { name: 'Robot two' })).toBeVisible();
  });

  test('Disable asks once with its line, and the row reads Disabled', async ({ page }) => {
    const listing = withRobot();
    await serveWrite(page, 'PUT', (path) => path === ROBOT_PATH, {
      data: principal('svc-robot', 'Robot', true),
    });
    const panel = await openTab(page, listing);
    await chooseAct(page, panel, 'Robot', 'Disable');
    const dialog = page.getByRole('dialog', { name: 'Disable Robot' });
    await expect(
      dialog.getByText(
        'Open sessions stop, personal connections are revoked, shared connections and team things pass to you, and API keys stop authenticating until Robot is enabled again.',
      ),
    ).toBeVisible();
    const sent = nextRequest(page, 'PUT', (path) => path === ROBOT_PATH);
    listing.rows = withRobot(service('svc-robot', 'Robot', { disabled: true })).rows;
    await dialog.getByRole('button', { name: 'Disable' }).click();

    expect(bodyOf(await sent)).toEqual({ disabled: true });
    await expect(panel.getByRole('row', { name: /Robot/ }).getByText('Disabled')).toBeVisible();
  });

  test('Enable asks once with its line, and the row reads Active', async ({ page }) => {
    const listing = withRobot(service('svc-robot', 'Robot', { disabled: true }));
    await serveWrite(page, 'PUT', (path) => path === ROBOT_PATH, {
      data: principal('svc-robot', 'Robot'),
    });
    const panel = await openTab(page, listing);
    await chooseAct(page, panel, 'Robot', 'Enable');
    const dialog = page.getByRole('dialog', { name: 'Enable Robot' });
    await expect(
      dialog.getByText(
        'API keys authenticate again and new sessions may open. What passed to an administrator when Robot was disabled stays where it went.',
      ),
    ).toBeVisible();
    const sent = nextRequest(page, 'PUT', (path) => path === ROBOT_PATH);
    listing.rows = withRobot().rows;
    await dialog.getByRole('button', { name: 'Enable' }).click();

    expect(bodyOf(await sent)).toEqual({ disabled: false });
    await expect(panel.getByRole('row', { name: /Robot/ }).getByText('Active')).toBeVisible();
  });

  test('Change role… sends the role and the row reads it', async ({ page }) => {
    const listing = withRobot();
    await serveWrite(page, 'PUT', (path) => path === ROBOT_PATH, {
      data: principal('svc-robot', 'Robot'),
    });
    const panel = await openTab(page, listing);
    await chooseAct(page, panel, 'Robot', 'Change role…');
    const dialog = page.getByRole('dialog', { name: 'Change role of Robot' });
    await dialog.getByRole('combobox', { name: 'Role' }).click();
    await page.getByRole('option', { name: 'editor', exact: true }).click();
    const sent = nextRequest(page, 'PUT', (path) => path === ROBOT_PATH);
    listing.rows = withRobot(service('svc-robot', 'Robot', { role: 'editor' })).rows;
    await dialog.getByRole('button', { name: 'Save' }).click();

    expect(bodyOf(await sent)).toEqual({ role: 'editor' });
    await expect(panel.getByRole('row', { name: /Robot/ }).getByText('editor')).toBeVisible();
  });

  test('Remove… asks what becomes of what it owns, sends the choice, and the row is gone', async ({
    page,
  }) => {
    const listing = withRobot();
    await stubRead(page, `${ROBOT_PATH}/end`, {
      data: {
        owns: [{ kind: 'presets', noun: 'presets', names: ['daily'] }],
        used_by_others: [],
      },
    });
    await serveWrite(page, 'DELETE', (path) => path === ROBOT_PATH, {
      data: { user_id: 'svc-robot', deleted: true },
    });
    const panel = await openTab(page, listing);
    await chooseAct(page, panel, 'Robot', 'Remove…');
    const dialog = page.getByRole('dialog', { name: 'Remove Robot?' });
    await expect(dialog.getByText('Owns 1 presets')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Remove' })).toBeDisabled();
    await dialog.getByRole('radio', { name: 'Keep them as mine' }).check();
    const sent = nextRequest(page, 'DELETE', (path) => path === ROBOT_PATH);
    listing.rows = [service('svc-zed', 'Zed', { disabled: true, role: null }), PERSON, DEPLOYMENT];
    await dialog.getByRole('button', { name: 'Remove' }).click();

    expect(bodyOf(await sent)).toEqual({ owned: 'keep' });
    // The open dialog hides the table from role queries, so its other row is read first.
    await expect(panel.getByRole('rowheader', { name: 'Zed' })).toBeVisible();
    await expect(panel.getByRole('rowheader', { name: 'Robot' })).toHaveCount(0);
  });
});
