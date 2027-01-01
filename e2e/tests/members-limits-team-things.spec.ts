/**
 * A person on the Members page: the "Limits…" dialog (each deployment default as its
 * row's placeholder, the save of the changed members alone, the four of publishing and
 * sharing with everyone among them, a refusal under the row it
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
  max_publications: null,
  max_apps: null,
  max_publication_version_bytes: null,
  publish_not_live: null,
  max_lifetime_seconds: null,
  network_reach: null,
  environment_reach: null,
  share_with_everyone: null,
};

const DEFAULTS = {
  max_open_sessions: 5,
  max_agents: 30,
  max_publications: 20,
  max_apps: 5,
  max_publication_version_bytes: 104857600,
  publish_not_live: true,
  max_lifetime_seconds: 604800,
  network_reach: 'open',
  environment_reach: 'custom',
  share_with_everyone: true,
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

/** Press the mouse on the middle of `button` for as long as a person's click takes. */
async function pressAsAPerson(page: Page, button: Locator): Promise<void> {
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  if (box === null) throw new Error('The button is not drawn.');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(90);
  await page.mouse.up();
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
        ['Publications', 'Default: 20'],
        ['Apps', 'Default: 5'],
        ['Largest version', 'Default: 100 MiB'],
        ['Longest session days', 'Default: 7 days'],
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
    });

    test('saves a picked environment reach', async ({ page }) => {
      await serveWrite(page, 'PUT', (path) => path === LIMITS_PATH, {
        data: personLimits({ environment_reach: 'base' }),
      });
      const dialog = await openLimits(page);

      await dialog.getByRole('combobox', { name: 'Environment' }).click();
      await page.getByRole('option', { name: 'Base image only' }).click();
      const saved = nextRequest(page, 'PUT', (path) => path === LIMITS_PATH);
      await dialog.getByRole('button', { name: 'Save' }).click();

      expect(bodyOf(await saved)).toEqual({ environment_reach: 'base' });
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

    test('saves the four publishing rows, the largest version typed in MiB', async ({ page }) => {
      const saved = {
        max_publications: 3,
        max_apps: 1,
        max_publication_version_bytes: 26214400,
        publish_not_live: false,
      };
      await serveWrite(page, 'PUT', (path) => path === LIMITS_PATH, { data: personLimits(saved) });
      const dialog = await openLimits(page);

      await expect(
        dialog.getByRole('group', { name: 'Largest version' }),
      ).toHaveAccessibleDescription("At most 100 MiB, the deployment's largest version.");
      const notLive = dialog.getByRole('group', { name: 'Publish without going live' });
      await expect(notLive).toHaveAccessibleDescription(
        'A preview link before visitors see a version. An app gets one test copy, not counted here.',
      );
      await expect(notLive.getByText('Default: on')).toBeVisible();

      await dialog.getByRole('spinbutton', { name: 'Publications' }).fill('3');
      await dialog.getByRole('spinbutton', { name: 'Apps' }).fill('1');
      await dialog.getByRole('spinbutton', { name: 'Largest version' }).fill('25');
      await notLive.getByRole('checkbox', { name: 'Publish without going live' }).click();
      const sent = nextRequest(page, 'PUT', (path) => path === LIMITS_PATH);
      await dialog.getByRole('button', { name: 'Save' }).click();

      expect(bodyOf(await sent)).toEqual(saved);
      await expect(page.getByRole('status').filter({ hasText: 'Limits saved' })).toBeVisible();
    });

    test('turns sharing with everyone off, on by default', async ({ page }) => {
      await serveWrite(page, 'PUT', (path) => path === LIMITS_PATH, {
        data: personLimits({ share_with_everyone: false }),
      });
      const dialog = await openLimits(page);

      const row = dialog.getByRole('group', { name: 'Share with everyone' });
      await expect(row.getByText('Default: on')).toBeVisible();
      const share = row.getByRole('checkbox', { name: 'Share with everyone' });
      await expect(share).toBeChecked();
      await share.click();
      await expect(share).not.toBeChecked();
      const saved = nextRequest(page, 'PUT', (path) => path === LIMITS_PATH);
      await dialog.getByRole('button', { name: 'Save' }).click();

      expect(bodyOf(await saved)).toEqual({ share_with_everyone: false });
      await expect(page.getByRole('status').filter({ hasText: 'Limits saved' })).toBeVisible();
    });

    test('shows a refused save under the row its text names', async ({ page }) => {
      const refusal = 'max_lifetime_seconds must be at most 3153600000';
      await serveWrite(page, 'PUT', (path) => path === LIMITS_PATH, {
        status: 400,
        error: refusal,
      });
      const dialog = await openLimits(page);

      await dialog.getByRole('spinbutton', { name: 'Longest session days' }).fill('99999');
      await dialog.getByRole('button', { name: 'Save' }).click();

      await expect(
        dialog.getByRole('group', { name: 'Longest session' }),
      ).toHaveAccessibleDescription(refusal);
      await expect(dialog.getByText(refusal)).toHaveCount(1);
    });

    test('takes a press on Use default straight from a box holding no number', async ({ page }) => {
      const dialog = await openLimits(page);
      const agents = dialog.getByRole('spinbutton', { name: 'Agents' });
      await agents.click();
      await page.keyboard.type('1 week');

      await pressAsAPerson(page, dialog.getByRole('button', { name: 'Use default Agents' }));

      await expect(dialog.getByRole('button', { name: 'Save' })).toBeEnabled();
      await expect(dialog.getByRole('alert')).toHaveCount(0);
      expect(
        await agents.evaluate((box: HTMLInputElement) => [box.value, box.validity.badInput]),
      ).toEqual(['', false]);
    });

    test('takes a press on Cancel straight from a box holding no number', async ({ page }) => {
      const dialog = await openLimits(page);
      await dialog.getByRole('spinbutton', { name: 'Agents' }).click();
      await page.keyboard.type('1 week');

      await pressAsAPerson(page, dialog.getByRole('button', { name: 'Cancel' }));

      await expect(dialog).toHaveCount(0);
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
          'The thing keeps its sharing; it fires again when its new owner sets a key of their own. Its owner is told.',
        ),
      ).toBeVisible();
      await confirm.getByRole('combobox', { name: 'New owner' }).click();
      await page.getByRole('option', { name: 'Alice', exact: true }).click();
      const sent = nextRequest(page, 'POST', (path) => path === transfer);
      await confirm.getByRole('button', { name: 'Transfer' }).click();

      expect(bodyOf(await sent)).toEqual({ to: 'p-alice' });
    });

    test('the transfer of a custom connector says that it keeps its sharing', async ({ page }) => {
      const connector = { kind: 'connectors', name: 'acme_tools', owner: 'p-e2e', enabled: true };
      const dialog = await openTeamThings(page, [connector]);

      await chooseAct(page, dialog, 'acme_tools', 'Transfer…');
      const confirm = page.getByRole('dialog', { name: 'Transfer acme_tools' });
      await expect(
        confirm.getByText('The thing keeps its sharing. Its owner is told.', { exact: true }),
      ).toBeVisible();
    });
  });
});
