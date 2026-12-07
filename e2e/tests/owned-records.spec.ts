/**
 * Owned records in the Studio: a person's "Limits…" and "Team things…" dialogs on the
 * Members page with the three acts on a team thing, a schedule row's visibility badge
 * and "Share…", and a conversation route's Session target with the server's refusal of
 * a session that is not the caller's. The reads and writes each case asserts are served
 * through `page.route`; the session is the live one.
 */
import { expect, type Page } from '@playwright/test';

import { needs, test } from '../needs';
import { loginViaUi, openRouteDialog } from './helpers';
import { bodyOf, nextRequest, serveWrite, stubRead } from './session-stubs';

needs('kind:identity');

const MEMBER = {
  id: 'm-e2e',
  email: 'member@example.com',
  role: 'editor',
  created_at: '2026-07-11T00:00:00Z',
  principals: [{ user_id: 'p-e2e', disabled: false, role: 'editor' }],
  disabled: false,
  handle: 'handle-m-e2e',
  provider_name: 'Local',
  action_keys: [] as string[],
};

const NO_OVERRIDE = {
  max_open_sessions: null,
  max_agents: null,
  max_lifetime_seconds: null,
  idle_shutdown_seconds: null,
  network_reach: null,
};

const EFFECTIVE = {
  max_open_sessions: 5,
  max_agents: 30,
  max_lifetime_seconds: 604800,
  idle_shutdown_seconds: 1800,
  network_reach: 'open',
};

async function openMembers(page: Page): Promise<void> {
  await stubRead(page, '/api/auth/members', { data: { members: [MEMBER], invites: [] } });
  await loginViaUi(page);
  await page.goto('/members');
}

test.describe('a person on the Members page', () => {
  test('Limits… shows each default and saves only the changed member', async ({ page }) => {
    await stubRead(page, '/api/limits/m-e2e', {
      data: { person: 'm-e2e', override: NO_OVERRIDE, effective: EFFECTIVE },
    });
    await serveWrite(page, 'PUT', (path) => path === '/api/limits/m-e2e', {
      data: { person: 'm-e2e', override: { ...NO_OVERRIDE, max_agents: 3 }, effective: EFFECTIVE },
    });
    await openMembers(page);

    await page.getByRole('button', { name: 'Limits…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Limits for member@example.com' });
    await expect(dialog.getByRole('spinbutton', { name: 'Open sessions' })).toHaveAttribute(
      'placeholder',
      'Default: 5',
    );
    await dialog.getByRole('spinbutton', { name: 'Agents' }).fill('3');
    const saved = nextRequest(page, 'PUT', (path) => path === '/api/limits/m-e2e');
    await dialog.getByRole('button', { name: 'Save' }).click();

    expect(bodyOf(await saved)).toEqual({ max_agents: 3 });
    await expect(page.getByRole('status').filter({ hasText: 'Limits saved' })).toBeVisible();
  });

  test('Team things… lists the private and disabled things, and disables one', async ({ page }) => {
    const thing = { kind: 'schedules', name: 'nightly', owner: 'p-e2e', enabled: true };
    await stubRead(page, '/api/ownership/team-things', { data: { items: [thing], next: null } });
    await serveWrite(
      page,
      'POST',
      (path) => path === '/api/ownership/team-things/schedules/nightly/disable',
      { data: { ...thing, enabled: false } },
    );
    await openMembers(page);

    await page.getByRole('button', { name: 'Team things…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Team things of member@example.com' });
    await dialog.getByRole('button', { name: 'Actions for nightly' }).click();
    await page.getByRole('menuitem', { name: 'Disable' }).click();
    const confirm = page.getByRole('dialog', { name: 'Disable nightly' });
    await expect(
      confirm.getByText('nightly can no longer be used, run or fired. Its owner keeps reading it.'),
    ).toBeVisible();
    const disabled = nextRequest(
      page,
      'POST',
      (path) => path === '/api/ownership/team-things/schedules/nightly/disable',
    );
    await confirm.getByRole('button', { name: 'Disable' }).click();
    await disabled;
  });
});

test('a schedule row carries its state, its visibility and its owner’s Share…', async ({
  page,
}) => {
  await loginViaUi(page);
  const me = (await (await page.request.get('/api/auth/me')).json()) as {
    data: { user_id: string; owner_user_id: string | null };
  };
  const owner = me.data.owner_user_id ?? me.data.user_id;
  await stubRead(page, '/api/schedules', {
    data: [
      {
        name: 'e2e-owned',
        tool: 'run_report',
        cadence: { kind: 'interval', every: 3600, relative: false },
        paused: true,
        enabled: true,
        owner,
        visibility: 'shared',
        shared_with: '*',
        transferred_at: null,
        transferred_by: null,
        next_run_at_ts: null,
        next_run_at_iso: null,
        error: null,
      },
    ],
  });
  await page.goto('/scheduling');

  const row = page.getByRole('row').filter({ hasText: 'e2e-owned' });
  await expect(row.getByText('Paused', { exact: true })).toBeVisible();
  await expect(row.getByText('Shared', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Share schedule e2e-owned' }).click();
  await expect(page.getByRole('dialog', { name: 'Share e2e-owned' })).toBeVisible();
});

test('a route’s Session target lists open sessions and shows the server’s refusal under it', async ({
  page,
}) => {
  const session = {
    id: 'ses-e2e',
    agent: 'assistant',
    agent_version: 2,
    state: 'idle',
    owner: 'p-e2e',
    opened_at: '2026-12-01T09:00:00Z',
    expires_at: '2999-01-01T00:00:00Z',
  };
  await stubRead(page, '/api/sessions', { data: { items: [session], total: 1 } });
  const refusal = 'session ses-e2e is not yours';
  await serveWrite(page, 'POST', (path) => path === '/api/conversations/e2e-session-route', {
    status: 400,
    error: refusal,
  });
  await loginViaUi(page);
  const dialog = await openRouteDialog(page);

  await dialog.getByRole('textbox', { name: 'Route name' }).fill('e2e-session-route');
  await dialog.getByRole('combobox', { name: 'Target kind', exact: true }).click();
  await page.getByRole('option', { name: 'Session', exact: true }).click();
  await expect(
    dialog.getByText(
      'Every message on this route reaches this session; each reply goes back to whoever sent the message.',
    ),
  ).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Session', exact: true }).click();
  await page.getByRole('option', { name: /^assistant v2 · idle · opened / }).click();
  await dialog.getByRole('button', { name: 'Create route' }).click();

  await expect(dialog.getByText(refusal)).toBeVisible();
});
