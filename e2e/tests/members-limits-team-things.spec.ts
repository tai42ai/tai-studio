/**
 * A person on the Members page: the "Limits…" dialog (each deployment default as its
 * row's placeholder, the save of the changed members alone, a refusal under the rows it
 * names) and the "Team things…" dialog (its listing, and its three acts — Transfer…,
 * Disable and Enable — each behind its confirm). The reads and writes each case asserts
 * are served through `page.route`; the session is the live one.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential } from './helpers';
import { bodyOf, nextRequest, serveWrite, stubRead } from './session-stubs';

const MEMBER = {
  id: 'm-e2e',
  email: 'member@example.com',
  role: 'editor',
  created_at: '2026-07-11T00:00:00Z',
  principals: [{ user_id: 'p-e2e', display_name: 'Member', disabled: false, role: 'editor' }],
  disabled: false,
  handle: 'handle-m-e2e',
  provider_name: 'Local',
  action_keys: [] as string[],
};

/** A person the platform holds: no accounts provider names it. */
const HELD = {
  id: 'p-alice',
  email: null,
  role: 'editor',
  created_at: '2026-07-11T00:00:00Z',
  principals: [{ user_id: 'p-alice', display_name: 'Alice', disabled: false, role: 'editor' }],
  disabled: false,
  handle: null,
  provider_name: null,
  action_keys: [] as string[],
};

const NO_OVERRIDE = {
  max_open_sessions: null,
  max_agents: null,
  max_lifetime_seconds: null,
  idle_shutdown_seconds: null,
  network_reach: null,
  environment_reach: null,
  disk_class: null,
};

const DEFAULTS = {
  max_open_sessions: 5,
  max_agents: 30,
  max_lifetime_seconds: 604800,
  idle_shutdown_seconds: 1800,
  network_reach: 'open',
  environment_reach: 'custom',
  disk_class: null,
};

const LIMITS_PATH = '/api/limits/m-e2e';
const TEAM_THINGS = '/api/ownership/team-things';

async function openMembers(page: Page, members: readonly unknown[] = [MEMBER]): Promise<void> {
  await stubRead(page, '/api/auth/members', { data: { members, invites: [] } });
  // The page draws its rows once the action catalog is read too.
  await stubRead(page, '/api/auth/member-actions', { data: { actions: [] } });
  await seedCredential(page);
  await page.goto('/members');
}

/** The person's limits read: `override` over the deployment's defaults. */
function personLimits(override: Record<string, unknown>) {
  const effective = Object.fromEntries(
    Object.entries(DEFAULTS).map(([member, value]) => [member, override[member] ?? value]),
  );
  return {
    person: 'm-e2e',
    override: { ...NO_OVERRIDE, ...override },
    defaults: DEFAULTS,
    effective,
  };
}

async function openLimits(page: Page, override: Record<string, unknown> = {}): Promise<Locator> {
  await stubRead(page, LIMITS_PATH, { data: personLimits(override) });
  await openMembers(page);
  await page.getByRole('button', { name: 'Limits…' }).click();
  return page.getByRole('dialog', { name: 'Limits for member@example.com' });
}

async function openTeamThings(
  page: Page,
  items: readonly unknown[],
  members: readonly unknown[] = [MEMBER],
): Promise<Locator> {
  await stubRead(page, TEAM_THINGS, { data: { items, next: null } });
  await openMembers(page, members);
  await page
    .getByRole('group', { name: 'Actions for member@example.com' })
    .getByRole('button', { name: 'Team things…' })
    .click();
  return page.getByRole('dialog', { name: 'Team things of member@example.com' });
}

/** Open the act `act` of the team thing `name` from its row's menu. */
async function chooseAct(page: Page, dialog: Locator, name: string, act: string): Promise<void> {
  await dialog.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: act }).click();
}

test.describe('', { tag: needs('kind:identity') }, () => {
  test.describe('Limits…', () => {
    test('shows each deployment default as its row’s placeholder, an overridden row’s too', async ({
      page,
    }) => {
      const dialog = await openLimits(page, { max_agents: 3 });

      for (const [name, placeholder] of [
        ['Open sessions', 'Default: 5'],
        ['Agents', 'Default: 30'],
        ['Longest session days', 'Default: 7 days'],
        ['Idle shutdown', 'Default: 30 min'],
      ] as const) {
        await expect(dialog.getByRole('spinbutton', { name })).toHaveAttribute(
          'placeholder',
          placeholder,
        );
      }
      await expect(dialog.getByRole('combobox', { name: 'Network' })).toHaveText(
        'Default: Internet',
      );
      await expect(dialog.getByRole('combobox', { name: 'Environment' })).toHaveText(
        'Default: Packages and images',
      );
      await expect(dialog.getByRole('textbox', { name: 'Disk class' })).toHaveAttribute(
        'placeholder',
        "Default: the provider's own",
      );
    });

    test('saves a picked environment reach and a typed disk class, trimmed', async ({ page }) => {
      await serveWrite(page, 'PUT', (path) => path === LIMITS_PATH, {
        data: personLimits({ environment_reach: 'base', disk_class: 'fast-disk' }),
      });
      const dialog = await openLimits(page);

      await dialog.getByRole('combobox', { name: 'Environment' }).click();
      await page.getByRole('option', { name: 'Base image only' }).click();
      await dialog.getByRole('textbox', { name: 'Disk class' }).fill(' fast-disk ');
      const saved = nextRequest(page, 'PUT', (path) => path === LIMITS_PATH);
      await dialog.getByRole('button', { name: 'Save' }).click();

      expect(bodyOf(await saved)).toEqual({ environment_reach: 'base', disk_class: 'fast-disk' });
      await expect(page.getByRole('status').filter({ hasText: 'Limits saved' })).toBeVisible();
    });

    test('saves only the changed member, then reports the limits saved', async ({ page }) => {
      await serveWrite(page, 'PUT', (path) => path === LIMITS_PATH, {
        data: personLimits({ max_agents: 3 }),
      });
      const dialog = await openLimits(page);

      await dialog.getByRole('spinbutton', { name: 'Agents' }).fill('3');
      const saved = nextRequest(page, 'PUT', (path) => path === LIMITS_PATH);
      await dialog.getByRole('button', { name: 'Save' }).click();

      expect(bodyOf(await saved)).toEqual({ max_agents: 3 });
      await expect(page.getByRole('status').filter({ hasText: 'Limits saved' })).toBeVisible();
    });

    test('shows a refused save under the two rows its text names', async ({ page }) => {
      const refusal = 'idle_shutdown_seconds cannot exceed max_lifetime_seconds';
      await serveWrite(page, 'PUT', (path) => path === LIMITS_PATH, {
        status: 400,
        error: refusal,
      });
      const dialog = await openLimits(page);

      await dialog.getByRole('spinbutton', { name: 'Idle shutdown' }).fill('99999');
      await dialog.getByRole('button', { name: 'Save' }).click();

      for (const row of ['Idle shutdown', 'Longest session']) {
        await expect(dialog.getByRole('group', { name: row })).toHaveAccessibleDescription(refusal);
      }
      await expect(dialog.getByText(refusal)).toHaveCount(2);
    });
  });

  test.describe('Team things…', () => {
    const ENABLED = { kind: 'schedules', name: 'nightly', owner: 'p-e2e', enabled: true };
    const DISABLED = { kind: 'presets', name: 'digest', owner: 'p-e2e', enabled: false };

    test('lists each private or disabled thing with its kind, owner and state', async ({
      page,
    }) => {
      const dialog = await openTeamThings(page, [ENABLED, DISABLED]);

      await expect(
        dialog.getByText(
          'Private things and disabled things of member@example.com. A shared thing that is enabled is not listed.',
        ),
      ).toBeVisible();
      const rows = dialog.getByTestId('team-thing-row');
      await expect(rows).toHaveCount(2);
      for (const [row, cells] of [
        [rows.nth(0), ['nightly', 'schedules', 'p-e2e', 'Enabled']],
        [rows.nth(1), ['digest', 'presets', 'p-e2e', 'Disabled']],
      ] as const) {
        for (const cell of cells) await expect(row).toContainText(cell);
      }
    });

    test('says when the person has no private or disabled things', async ({ page }) => {
      const dialog = await openTeamThings(page, []);
      await expect(
        dialog.getByText('member@example.com has no private or disabled things.'),
      ).toBeVisible();
    });

    test('Disable asks once with its line, then disables the thing', async ({ page }) => {
      await serveWrite(
        page,
        'POST',
        (path) => path === `${TEAM_THINGS}/schedules/nightly/disable`,
        {
          data: { ...ENABLED, enabled: false },
        },
      );
      const dialog = await openTeamThings(page, [ENABLED]);

      await chooseAct(page, dialog, 'nightly', 'Disable');
      const confirm = page.getByRole('dialog', { name: 'Disable nightly' });
      await expect(
        confirm.getByText(
          'nightly can no longer be used, run or fired. Its owner keeps reading it.',
        ),
      ).toBeVisible();
      const disabled = nextRequest(
        page,
        'POST',
        (path) => path === `${TEAM_THINGS}/schedules/nightly/disable`,
      );
      await confirm.getByRole('button', { name: 'Disable' }).click();
      await disabled;
    });

    test('Enable asks once with its line, then enables the thing', async ({ page }) => {
      await serveWrite(page, 'POST', (path) => path === `${TEAM_THINGS}/presets/digest/enable`, {
        data: { ...DISABLED, enabled: true },
      });
      const dialog = await openTeamThings(page, [DISABLED]);

      await chooseAct(page, dialog, 'digest', 'Enable');
      const confirm = page.getByRole('dialog', { name: 'Enable digest' });
      await expect(confirm.getByText('digest can be used, run and fired again.')).toBeVisible();
      const enabled = nextRequest(
        page,
        'POST',
        (path) => path === `${TEAM_THINGS}/presets/digest/enable`,
      );
      await confirm.getByRole('button', { name: 'Enable' }).click();
      await enabled;
    });

    test('Transfer… names the new owner from the directory and sends the thing to them', async ({
      page,
    }) => {
      const transfer = `${TEAM_THINGS}/schedules/nightly/transfer`;
      await serveWrite(page, 'POST', (path) => path === transfer, {
        data: {
          ...ENABLED,
          owner: 'p-alice',
          transferred_at: '2026-12-07T09:00:00Z',
          transferred_by: 'p-admin',
        },
      });
      const dialog = await openTeamThings(page, [ENABLED], [MEMBER, HELD]);

      await chooseAct(page, dialog, 'nightly', 'Transfer…');
      const confirm = page.getByRole('dialog', { name: 'Transfer nightly' });
      await expect(
        confirm.getByText(
          'The thing keeps its sharing and its key; it fires again when its new owner sets a key of their own. Its owner is told.',
        ),
      ).toBeVisible();
      await confirm.getByRole('combobox', { name: 'New owner' }).click();
      await page.getByRole('option', { name: 'Alice', exact: true }).click();
      const sent = nextRequest(page, 'POST', (path) => path === transfer);
      await confirm.getByRole('button', { name: 'Transfer' }).click();

      expect(bodyOf(await sent)).toEqual({ to: 'p-alice' });
    });
  });
});
