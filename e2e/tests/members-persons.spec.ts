/**
 * Every person on the Members page: a provider's member with its provider's name under
 * Source and a person the platform holds with "Platform", both with "Limits…" and "Team
 * things…"; the invitations table's Source column; the principal's own five acts on the
 * platform-held row, each through its dialog to its route, the directory read again; "Add a
 * person" creating a `human`; and a refusal read in its dialog verbatim. The reads and writes
 * each case asserts are served through `page.route`, the directory from a list the case's
 * writes change; the session is the live one.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential } from './helpers';
import { bodyOf, nextRequest, serveWrite, stubRead } from './session-stubs';

const CREATED = '2026-07-11T00:00:00Z';

const MEMBER = {
  id: 'm-e2e',
  email: 'member@example.com',
  role: 'editor',
  created_at: CREATED,
  principals: [{ user_id: 'p-e2e', display_name: 'Member', disabled: false, role: 'editor' }],
  disabled: false,
  handle: 'handle-m-e2e',
  provider_name: 'Local',
  action_keys: [] as string[],
};

/** The principal `p-ada` as a write on it answers. */
function person(name: string, disabled = false) {
  return {
    user_id: 'p-ada',
    kind: 'human',
    display_name: name,
    created_at: CREATED,
    created_by: 'p-admin',
    disabled,
  };
}

function heldRow(name: string, overrides: { disabled?: boolean; role?: string } = {}) {
  const disabled = overrides.disabled ?? false;
  const role = overrides.role ?? 'viewer';
  return {
    id: 'p-ada',
    email: null,
    role,
    created_at: CREATED,
    principals: [{ user_id: 'p-ada', display_name: name, disabled, role }],
    disabled,
    handle: null,
    provider_name: null,
    action_keys: [] as string[],
  };
}

const INVITE = {
  id: 'i-e2e',
  email: 'invitee@example.com',
  role: 'viewer',
  created_at: CREATED,
  expires_at: '2026-07-18T00:00:00Z',
  handle: 'handle-i-e2e',
  provider_name: 'Local',
  action_keys: [] as string[],
};

const PRINCIPAL = '/api/auth/principals/p-ada';

/** The directory the page reads, changed by a case's writes. */
interface Directory {
  members: unknown[];
}

/** Serve `GET /api/auth/members` from `directory` at the moment of each read. */
async function serveDirectory(page: Page, directory: Directory): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/auth/members',
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({ json: { data: { members: directory.members, invites: [INVITE] } } });
    },
  );
}

async function openMembers(page: Page, directory: Directory): Promise<Locator> {
  await serveDirectory(page, directory);
  // The page draws its rows once the action catalog is read too.
  await stubRead(page, '/api/auth/member-actions', { data: { actions: [] } });
  await stubRead(page, '/api/auth/roles', {
    data: [
      { name: 'viewer', description: 'Read-only.', allow_all: false, grants: {} },
      { name: 'editor', description: 'Read and write.', allow_all: false, grants: {} },
    ],
  });
  await seedCredential(page);
  await page.goto('/members');
  return page.getByTestId('members-table');
}

/** Open the act `item` from the row menu of the platform-held person `name`. */
async function chooseAct(page: Page, name: string, item: string): Promise<void> {
  await page
    .getByRole('group', { name: `Actions for ${name}` })
    .getByRole('button', { name: `Actions for ${name}` })
    .click();
  await page.getByRole('menuitem', { name: item }).click();
}

test.describe('', { tag: needs('kind:identity') }, () => {
  test.describe('People', () => {
    test('names each row’s source, "Platform" where no provider holds it', async ({ page }) => {
      const people = await openMembers(page, { members: [MEMBER, heldRow('Ada')] });
      const memberRow = people.getByRole('row', { name: /member@example\.com/ });
      const heldRowLocator = people.getByRole('row', { name: /Ada/ });
      await expect(memberRow.getByRole('cell', { name: 'Local' })).toBeVisible();
      await expect(heldRowLocator.getByRole('cell', { name: 'Platform' })).toBeVisible();
      await expect(heldRowLocator.getByRole('rowheader')).toHaveAttribute('title', 'p-ada');
      for (const row of [memberRow, heldRowLocator]) {
        await expect(row.getByRole('button', { name: 'Limits…' })).toBeVisible();
        await expect(row.getByRole('button', { name: 'Team things…' })).toBeVisible();
      }
      await expect(
        memberRow.getByRole('button', { name: 'Actions for member@example.com' }),
      ).toHaveCount(0);
      const invites = page.getByTestId('invites-table');
      await expect(invites.getByRole('columnheader', { name: 'Source' })).toBeVisible();
      await expect(invites.getByRole('cell', { name: 'Local' })).toBeVisible();
    });

    test('Rename… sends the display name and the row reads the new name', async ({ page }) => {
      const directory: Directory = { members: [heldRow('Ada')] };
      await serveWrite(page, 'PUT', (path) => path === PRINCIPAL, { data: person('Ada L') });
      const people = await openMembers(page, directory);
      await chooseAct(page, 'Ada', 'Rename…');
      const dialog = page.getByRole('dialog', { name: 'Rename Ada' });
      await dialog.getByRole('textbox', { name: 'Display name' }).fill('Ada L');
      const sent = nextRequest(page, 'PUT', (path) => path === PRINCIPAL);
      directory.members = [heldRow('Ada L')];
      await dialog.getByRole('button', { name: 'Save' }).click();

      expect(bodyOf(await sent)).toEqual({ display_name: 'Ada L' });
      await expect(people.getByRole('rowheader', { name: 'Ada L' })).toBeVisible();
    });

    test('Disable asks once with its line, and the row reads Disabled', async ({ page }) => {
      const directory: Directory = { members: [heldRow('Ada')] };
      await serveWrite(page, 'PUT', (path) => path === PRINCIPAL, { data: person('Ada', true) });
      const people = await openMembers(page, directory);
      await chooseAct(page, 'Ada', 'Disable');
      const dialog = page.getByRole('dialog', { name: 'Disable Ada' });
      await expect(
        dialog.getByText(
          'Open sessions stop, personal connections are revoked, shared connections and team things pass to you, and API keys stop authenticating until Ada is enabled again.',
        ),
      ).toBeVisible();
      const sent = nextRequest(page, 'PUT', (path) => path === PRINCIPAL);
      directory.members = [heldRow('Ada', { disabled: true })];
      await dialog.getByRole('button', { name: 'Disable' }).click();

      expect(bodyOf(await sent)).toEqual({ disabled: true });
      await expect(people.getByText('Disabled')).toBeVisible();
    });

    test('Enable asks once with its line, and the row reads Active', async ({ page }) => {
      const directory: Directory = { members: [heldRow('Ada', { disabled: true })] };
      await serveWrite(page, 'PUT', (path) => path === PRINCIPAL, { data: person('Ada') });
      const people = await openMembers(page, directory);
      await chooseAct(page, 'Ada', 'Enable');
      const dialog = page.getByRole('dialog', { name: 'Enable Ada' });
      await expect(
        dialog.getByText(
          'API keys authenticate again and new sessions may open. What passed to an administrator when Ada was disabled stays where it went.',
        ),
      ).toBeVisible();
      const sent = nextRequest(page, 'PUT', (path) => path === PRINCIPAL);
      directory.members = [heldRow('Ada')];
      await dialog.getByRole('button', { name: 'Enable' }).click();

      expect(bodyOf(await sent)).toEqual({ disabled: false });
      await expect(people.getByText('Active')).toBeVisible();
    });

    test('Change role… sends the role and the row reads it', async ({ page }) => {
      const directory: Directory = { members: [heldRow('Ada')] };
      await serveWrite(page, 'PUT', (path) => path === PRINCIPAL, { data: person('Ada') });
      const people = await openMembers(page, directory);
      await chooseAct(page, 'Ada', 'Change role…');
      const dialog = page.getByRole('dialog', { name: 'Change role of Ada' });
      await expect(dialog.getByText('What Ada and every key they hold may reach.')).toBeVisible();
      await dialog.getByRole('combobox', { name: 'Role' }).click();
      await page.getByRole('option', { name: 'editor', exact: true }).click();
      const sent = nextRequest(page, 'PUT', (path) => path === PRINCIPAL);
      directory.members = [heldRow('Ada', { role: 'editor' })];
      await dialog.getByRole('button', { name: 'Save' }).click();

      expect(bodyOf(await sent)).toEqual({ role: 'editor' });
      await expect(people.getByText('editor')).toBeVisible();
    });

    test('Remove… asks what becomes of what it owns, sends the choice, and the row is gone', async ({
      page,
    }) => {
      const directory: Directory = { members: [MEMBER, heldRow('Ada')] };
      await stubRead(page, `${PRINCIPAL}/end`, {
        data: {
          owns: [{ kind: 'presets', noun: 'presets', names: ['daily'] }],
          used_by_others: [],
        },
      });
      await serveWrite(page, 'DELETE', (path) => path === PRINCIPAL, {
        data: { user_id: 'p-ada', deleted: true },
      });
      const people = await openMembers(page, directory);
      await chooseAct(page, 'Ada', 'Remove…');
      const dialog = page.getByRole('dialog', { name: 'Remove Ada?' });
      await expect(dialog.getByText('Owns 1 presets')).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Remove' })).toBeDisabled();
      await dialog.getByRole('radio', { name: 'Keep them as mine' }).check();
      const sent = nextRequest(page, 'DELETE', (path) => path === PRINCIPAL);
      directory.members = [MEMBER];
      await dialog.getByRole('button', { name: 'Remove' }).click();

      expect(bodyOf(await sent)).toEqual({ owned: 'keep' });
      // The open dialog hides the table from role queries, so its other row is read first.
      await expect(people.getByRole('row', { name: /member@example\.com/ })).toBeVisible();
      await expect(people.getByRole('rowheader', { name: 'Ada' })).toHaveCount(0);
    });

    test('reads the last-administrator refusal in the dialog verbatim, the dialog open', async ({
      page,
    }) => {
      const text = 'the last enabled admin principal cannot be demoted, disabled or deleted';
      await serveWrite(page, 'PUT', (path) => path === PRINCIPAL, { status: 409, error: text });
      await openMembers(page, { members: [heldRow('Ada', { role: 'admin' })] });
      await chooseAct(page, 'Ada', 'Disable');
      const dialog = page.getByRole('dialog', { name: 'Disable Ada' });
      await dialog.getByRole('button', { name: 'Disable' }).click();
      await expect(dialog.getByText(text)).toBeVisible();
    });

    test('reads a provider’s refusal in the dialog verbatim, the dialog open', async ({ page }) => {
      const text = "principal 'p-ada' is claimed by an accounts provider; disable it there";
      await serveWrite(page, 'PUT', (path) => path === PRINCIPAL, { status: 409, error: text });
      await openMembers(page, { members: [heldRow('Ada')] });
      await chooseAct(page, 'Ada', 'Disable');
      const dialog = page.getByRole('dialog', { name: 'Disable Ada' });
      await dialog.getByRole('button', { name: 'Disable' }).click();
      await expect(dialog.getByText(text)).toBeVisible();
    });
  });

  test.describe('Add a person', () => {
    test('creates a human through POST and shows the new row', async ({ page }) => {
      const directory: Directory = { members: [MEMBER] };
      await serveWrite(page, 'POST', (path) => path === '/api/auth/principals', {
        data: person('Ada'),
      });
      const people = await openMembers(page, directory);
      await page.getByRole('button', { name: 'Add a person' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add a person' });
      await dialog.getByRole('textbox', { name: 'Display name' }).fill('Ada');
      await dialog.getByRole('combobox', { name: 'Role' }).click();
      await page.getByRole('option', { name: 'viewer', exact: true }).click();
      const sent = nextRequest(page, 'POST', (path) => path === '/api/auth/principals');
      directory.members = [MEMBER, heldRow('Ada')];
      await dialog.getByRole('button', { name: 'Create principal' }).click();

      expect(bodyOf(await sent)).toEqual({ kind: 'human', display_name: 'Ada', role: 'viewer' });
      await expect(dialog).toBeHidden();
      await expect(people.getByRole('rowheader', { name: 'Ada' })).toBeVisible();
    });
  });
});
