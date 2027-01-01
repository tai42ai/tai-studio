/**
 * The owned kinds' rows: each page's visibility badge (Private · Shared), the Disabled
 * badge, the owner's "Share…" opening the share dialog, and another person's row with no
 * owner acts — on schedules, hooks, trigger links, presets, stored files and routes; and a
 * route's own badge where its owner cannot use the connection it names. The
 * lists are served through `page.route`; the session acts as one principal, whose rows
 * are its own.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential } from './helpers';
import { routeConnection } from './record-target-stubs';
import { actingAsSession, stubRead, stubSession } from './session-stubs';

const OWNER = 'p-e2e';
const OTHER = 'p-other';

const OWNERSHIP = {
  visibility: 'private',
  shared_with: null,
  enabled: true,
  transferred_at: null,
  transferred_by: null,
} as const;

/** The caller's own private row and another person's shared, disabled one. */
const MINE = { ...OWNERSHIP, owner: OWNER };
const THEIRS = {
  ...OWNERSHIP,
  owner: OTHER,
  visibility: 'shared',
  shared_with: '*',
  enabled: false,
} as const;

async function openAs(page: Page, path: string): Promise<void> {
  await stubSession(page, actingAsSession(OWNER));
  await seedCredential(page);
  await page.goto(path);
}

const rowOf = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('row').filter({ hasText: name });

/** The caller's row reads Private and offers Share…; another person's reads Shared and Disabled, with no Share…. */
async function expectOwnedRows(page: Page, share: (name: string) => string): Promise<void> {
  const mine = rowOf(page, 'e2e-mine');
  await expect(mine.getByText('Private', { exact: true })).toBeVisible();
  const theirs = rowOf(page, 'e2e-theirs');
  await expect(theirs.getByText('Shared', { exact: true })).toBeVisible();
  await expect(theirs.getByText('Disabled', { exact: true })).toBeVisible();
  await expect(theirs.getByRole('button', { name: share('e2e-theirs') })).toHaveCount(0);
  await mine.getByRole('button', { name: share('e2e-mine') }).click();
  await expect(page.getByRole('dialog', { name: 'Share e2e-mine' })).toBeVisible();
}

test.describe('the fire-later pages', { tag: needs() }, () => {
  test('a schedule row carries its state, its visibility and Disabled badges and its owner’s Share…', async ({
    page,
  }) => {
    const schedule = {
      target_kind: 'tool',
      target_name: 'run_report',
      cadence: { kind: 'interval', every: 3600, relative: false },
      paused: true,
      next_run_at_ts: null,
      next_run_at_iso: null,
      error: null,
    };
    await stubRead(page, '/api/schedules', {
      data: [
        { ...schedule, ...MINE, name: 'e2e-mine' },
        { ...schedule, ...THEIRS, name: 'e2e-theirs', paused: false },
      ],
    });
    await openAs(page, '/scheduling');

    await expect(rowOf(page, 'e2e-mine').getByText('Paused', { exact: true })).toBeVisible();
    await expect(rowOf(page, 'e2e-theirs').getByText('Active', { exact: true })).toBeVisible();
    await expectOwnedRows(page, (name) => `Share schedule ${name}`);
  });
});

test.describe('the hooks page', { tag: needs() }, () => {
  const HOOK = {
    topic: 'events.created',
    target_kind: 'tool',
    target_name: 'notify',
    runs_as: 'p-e2e-key',
    runs_as_fingerprint: 'fp-e2e',
    tool_kwargs: {},
    subject: null,
    condition: null,
    start_expr: null,
    cancel_expr: null,
    resume_expr: null,
    extras_expr: null,
    state_binding: null,
  };

  const LINK = {
    topic: 'events.created',
    runs_as: 'p-e2e-key',
    trigger_auth: 'token',
    tool_kwargs: null,
    created_at: '2026-07-22T09:00:00Z',
    expires_at: null,
    token_hash_prefix: 'abc123def456',
    runs_as_fingerprint: 'fp-e2e',
    require_api_key: false,
  };

  test('a hook row carries its visibility and Disabled badges and its owner’s Share…', async ({
    page,
  }) => {
    await stubRead(page, '/api/hooks', {
      data: {
        items: [
          { ...HOOK, ...MINE, name: 'e2e-mine' },
          { ...HOOK, ...THEIRS, name: 'e2e-theirs' },
        ],
        total: 2,
        topic_verifiers: {},
        trigger_auth: {},
      },
    });
    await stubRead(page, '/api/hooks/trigger-links', { data: { items: [], total: 0 } });
    await openAs(page, '/hooks');

    await expectOwnedRows(page, (name) => `Share hook ${name}`);
  });

  test('a trigger link row carries its visibility and Disabled badges and its owner’s Share…', async ({
    page,
  }) => {
    await stubRead(page, '/api/hooks', {
      data: { items: [], total: 0, topic_verifiers: {}, trigger_auth: {} },
    });
    await stubRead(page, '/api/hooks/trigger-links', {
      data: {
        items: [
          { ...LINK, ...MINE, name: 'e2e-mine' },
          { ...LINK, ...THEIRS, name: 'e2e-theirs' },
        ],
        total: 2,
      },
    });
    await openAs(page, '/hooks');

    await expectOwnedRows(page, (name) => `Share trigger link ${name}`);
  });
});

test.describe('the presets page', { tag: needs('kind:versioning') }, () => {
  test('a preset carries its visibility and Disabled badges', async ({ page }) => {
    const preset = {
      base_tool: 'weather',
      description: 'A preset',
      active_version: 1,
      extensions: [],
      input_schema: null,
      input_map: null,
      output_schema: null,
      output_map: null,
      state_binding: null,
      conversions: [],
      conflicted: false,
      conflicted_reason: null,
      displaced_from: null,
      uses: [],
      used_by: [],
    };
    await stubRead(page, '/api/presets', {
      data: [
        { ...preset, ...MINE, name: 'e2e-mine' },
        { ...preset, ...THEIRS, name: 'e2e-theirs' },
      ],
    });
    await openAs(page, '/presets');

    await expect(rowOf(page, 'e2e-mine').getByText('Private', { exact: true })).toBeVisible();
    const theirs = rowOf(page, 'e2e-theirs');
    await expect(theirs.getByText('Shared', { exact: true })).toBeVisible();
    await expect(theirs.getByText('Disabled', { exact: true })).toBeVisible();
  });
});

test.describe('the storage page', { tag: needs() }, () => {
  async function stubStoredFiles(page: Page): Promise<void> {
    await page.route(
      (url) => url.pathname === '/api/storage',
      (call) =>
        call.fulfill({
          json: {
            data: {
              present: true,
              provider: 'LocalStorage',
              module: 'plugin.storage',
              surfaces: ['storage'],
            },
          },
        }),
    );
    const file = { runs_as: null, runs_as_fingerprint: null };
    await stubRead(page, '/api/storage/resources', {
      data: {
        resources: [
          { ...file, ...MINE, id: 'e2e-mine.md' },
          { ...file, ...THEIRS, id: 'e2e-theirs.md' },
        ],
      },
    });
    await page.route(
      (url) => url.pathname.startsWith('/api/storage/resources/'),
      async (call) => {
        if (call.request().method() !== 'GET') {
          await call.fallback();
          return;
        }
        const id = decodeURIComponent(
          call.request().url().split('/api/storage/resources/')[1] ?? '',
        );
        await call.fulfill({
          json: { data: { kind: 'text', id, content_type: 'text/plain', size: 1, content: 'x' } },
        });
      },
    );
  }

  test('a stored file carries its visibility and Disabled badges', async ({ page }) => {
    await stubStoredFiles(page);
    await openAs(page, '/storage');

    await expect(rowOf(page, 'e2e-mine.md').getByText('Private', { exact: true })).toBeVisible();
    const theirs = rowOf(page, 'e2e-theirs.md');
    await expect(theirs.getByText('Shared', { exact: true })).toBeVisible();
    await expect(theirs.getByText('Disabled', { exact: true })).toBeVisible();
  });

  test('another person’s stored file offers Download but no Share… and no Delete', async ({
    page,
  }) => {
    await stubStoredFiles(page);
    await openAs(page, '/storage?id=e2e-theirs.md');

    const detail = page.getByRole('region', { name: 'e2e-theirs.md' });
    await expect(detail.getByRole('button', { name: 'Download e2e-theirs.md' })).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Share e2e-theirs.md' })).toHaveCount(0);
    await expect(detail.getByRole('button', { name: 'Delete e2e-theirs.md' })).toHaveCount(0);
  });
});

test.describe('the conversations page', { tag: needs() }, () => {
  test('a route row carries its visibility and Disabled badges and its owner’s Share…', async ({
    page,
  }) => {
    const route = {
      door: 'channel:whatsapp',
      ...routeConnection('conn-e2e', '+10000000000'),
      target_kind: 'agent',
      target_name: 'assistant',
      runs_as: 'p-e2e-key',
      runs_as_fingerprint: 'fp-e2e',
    };
    await stubRead(page, '/api/conversations', {
      data: {
        items: [
          { ...route, ...MINE, route_name: 'e2e-mine' },
          { ...route, ...THEIRS, route_name: 'e2e-theirs' },
        ],
        total: 2,
      },
    });
    await openAs(page, '/conversations');

    await expectOwnedRows(page, (name) => `Share route ${name}`);
  });

  test('a route its owner cannot send on reads Needs your connection with the reason, and each row reads the key it runs as', async ({
    page,
  }) => {
    const refusal = 'connection conn-gone is not yours';
    const named = routeConnection('conn-gone', '+10000000001');
    const route = {
      door: 'channel:whatsapp',
      target_kind: 'agent',
      target_name: 'assistant',
      runs_as_fingerprint: 'fp-e2e',
    };
    await stubRead(page, '/api/conversations', {
      data: {
        items: [
          {
            ...route,
            ...MINE,
            ...named,
            connection: { ...named.connection, refusal },
            route_name: 'e2e-mine',
            runs_as: null,
          },
          {
            ...route,
            ...THEIRS,
            ...routeConnection('conn-e2e', '+10000000000'),
            route_name: 'e2e-theirs',
            runs_as: 'p-other-key',
          },
        ],
        total: 2,
      },
    });
    await openAs(page, '/conversations');

    await expect(page.getByRole('columnheader', { name: 'Runs as' })).toBeVisible();
    const mine = rowOf(page, 'e2e-mine');
    await expect(mine.getByText('+10000000001', { exact: true })).toBeVisible();
    await expect(mine.getByText(OWNER, { exact: true })).toBeVisible();
    const badge = mine.getByRole('button', { name: 'Needs your connection' });
    await badge.focus();
    await expect(badge).toHaveAccessibleDescription(refusal);

    const theirs = rowOf(page, 'e2e-theirs');
    await expect(theirs.getByText('p-other-key', { exact: true })).toBeVisible();
    await expect(theirs.getByText('Needs your connection')).toHaveCount(0);
  });
});
