/**
 * The Connections screen, against the LIVE boot skeleton with the connections reads and
 * acts stubbed via `page.route` (a sign-in, a vendor and a second administrator have no
 * seedable fixture).
 *
 * Legs: connect and reconnect through the ways' chooser (the way sent) and with no
 * chooser for a connector of one way; the table scrolling in its own region at 320 px, its
 * row menu whole and pressed there; share — plain, replacing the deployment's shared
 * one of a `one` connector through its dialog, a `many` connector's with no dialog —;
 * the owner's shared connection listed once, under Shared connections, with its
 * owner's menu, and its reconnect keeping it shared; the Connect of a service whose one
 * listed connection is a replaced record, and of one listing several private records,
 * each opening Reconnect over the record a Connect reconnects; the connect page's three
 * lines; a popup-blocked sign-in's redirect and its completion; a sign-in no page
 * awaits, completed by the screen; install and connect with its "Everyone" line; the
 * sign-in words of a connector an agent kind signs in through, its chooser's among them;
 * and a server added by its address, given its client credentials and removed.
 */
import { expect, type Page, type Route, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import {
  installReceipt,
  lookUpServer,
  openAddServerDialog,
  serveAddedServer,
  SERVER_ADDRESS,
  SERVER_NAME,
} from './added-server-stubs';
import { horizontalOverflow, seedCredential, TWO_WAY_CONNECTOR } from './helpers';
import { stubSession } from './session-stubs';

const CONNECTORS_PATH = '/api/connections/connectors';
/** The administrator the sessions here act as, and so the owner of the caller's records. */
const ADMIN = 'e2e-admin';
const CONNECTIONS_PATH = '/api/connections';
const KINDS_PATH = '/api/agent-kinds';

const ONE_WAY_CONNECTOR = {
  ...TWO_WAY_CONNECTOR,
  id: 'acme_mail',
  item: 'acme-mail',
  display_name: 'Acme mail',
  ways: [{ id: 'oauth', label: 'Sign in with Acme', kind: 'oauth', fields: [] }],
};

/** A connection record of `acme_files`, the caller's private one holding its slot. */
function record(overrides: Record<string, unknown> = {}) {
  return {
    connection_id: 'conn-1',
    connector_id: 'acme_files',
    owner: ADMIN,
    way: 'oauth',
    kind: 'oauth',
    visibility: 'private',
    state: 'connected',
    state_text: null,
    holds_slot: true,
    vendor_revocation: null,
    account_identity: 'alice@acme.example',
    enabled_sub_services: ['default'],
    granted_scopes: [],
    scopes_wanted: [],
    unreachable_sub_services: [],
    created_at: '2026-08-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Another administrator's connection, the deployment's shared one. */
const THEIRS = record({
  connection_id: 'theirs',
  owner: 'someone-else',
  visibility: 'shared',
  account_identity: 'bob@acme.example',
});

interface Scene {
  readonly connectors?: readonly unknown[];
  readonly connections?: readonly unknown[];
  /** The agent kinds listed; the live skeleton's where a scene names none. */
  readonly kinds?: readonly unknown[];
}

/** Sign in as {@link ADMIN}, an administrator acting as a principal of its own. */
async function signInAsAdmin(page: Page): Promise<void> {
  await seedCredential(page);
  await stubSession(page, () => ({
    access_control_enabled: true,
    admin: true,
    principal: { user_id: ADMIN, display_name: ADMIN, kind: 'human' },
  }));
}

/** Serve the two reads from `scene`; every write falls through to a stub the test adds. */
async function stubScene(page: Page, scene: Scene): Promise<void> {
  await signInAsAdmin(page);
  await page.route(
    (url) => url.pathname === CONNECTORS_PATH,
    async (route) => {
      await route.fulfill({
        json: { data: { connectors: scene.connectors ?? [TWO_WAY_CONNECTOR], categories: [] } },
      });
    },
  );
  await page.route(
    (url) => url.pathname === CONNECTIONS_PATH,
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      const items = scene.connections ?? [];
      await route.fulfill({ json: { data: { items, total: items.length, unhealthy: 0 } } });
    },
  );
  const { kinds } = scene;
  if (kinds === undefined) return;
  await page.route(
    (url) => url.pathname === KINDS_PATH,
    async (route) => {
      await route.fulfill({ json: { data: { items: kinds, total: kinds.length } } });
    },
  );
}

/** Answer a `form` way's flow with the record, carrying what it says of an ask. */
function flowAnswer(ask: { ask_held?: string; ask_closed?: string } = {}) {
  return {
    data: { ...record({ way: 'token', kind: 'form' }), ask_held: null, ask_closed: null, ...ask },
  };
}

/** Record each body a route is sent, answering `answer`. */
async function capture(page: Page, path: string, answer: unknown): Promise<unknown[]> {
  const bodies: unknown[] = [];
  await page.route(
    (url) => url.pathname === path,
    async (route: Route) => {
      bodies.push(route.request().postDataJSON());
      await route.fulfill({ json: answer });
    },
  );
  return bodies;
}

test.describe('', { tag: needs() }, () => {
  test.describe('connect and reconnect', () => {
    test('a connector of several ways connects through the chooser, the way sent', async ({
      page,
    }) => {
      await stubScene(page, {});
      const sent = await capture(page, `${CONNECTIONS_PATH}/start`, flowAnswer());
      await page.goto('/connections');
      await page.getByRole('button', { name: 'Connect Acme files' }).click();
      const dialog = page.getByRole('dialog', { name: 'Connect Acme files' });
      await expect(dialog.getByRole('radio', { name: 'Sign in with Acme' })).toBeChecked();
      await dialog.getByRole('radio', { name: 'Access token' }).click();
      await dialog.getByLabel('Token *').fill('s3cret');
      await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
      await expect(page.getByText('Connected.', { exact: true })).toBeVisible();
      expect(sent).toEqual([
        { connector_id: 'acme_files', way: 'token', fields: { token: 's3cret' } },
      ]);
    });

    test('a connector of one way shows no chooser and sends no way', async ({ page }) => {
      await stubScene(page, { connectors: [ONE_WAY_CONNECTOR] });
      await page.addInitScript(() => {
        window.open = () => null;
      });
      const sent = await capture(page, `${CONNECTIONS_PATH}/start`, {
        data: { flow_id: 'flow-1', authorize_url: 'about:blank#authorize' },
      });
      await page.goto('/connections');
      await page.getByRole('button', { name: 'Connect Acme mail' }).click();
      const dialog = page.getByRole('dialog', { name: 'Connect Acme mail' });
      const toVendor = dialog.getByRole('button', { name: 'Continue to Acme mail' });
      await expect(toVendor).toBeVisible();
      await expect(dialog.getByRole('radiogroup')).toHaveCount(0);
      await toVendor.click();
      await expect.poll(() => sent).toEqual([{ connector_id: 'acme_mail' }]);
    });

    test("a reconnect preselects the connection's own way and sends it", async ({ page }) => {
      await stubScene(page, { connections: [record({ way: 'token', kind: 'form' })] });
      const sent = await capture(page, `${CONNECTIONS_PATH}/conn-1/reconnect`, flowAnswer());
      await page.goto('/connections');
      await page
        .getByRole('region', { name: 'Your connections' })
        .getByRole('button', { name: 'Actions for Acme files' })
        .click();
      await page.getByRole('menuitem', { name: 'Reconnect' }).click();
      const dialog = page.getByRole('dialog', { name: 'Reconnect Acme files' });
      await expect(dialog.getByRole('radio', { name: 'Access token' })).toBeChecked();
      await dialog.getByLabel('Token *').fill('fresh');
      await dialog.getByRole('button', { name: 'Reconnect', exact: true }).click();
      await expect.poll(() => sent).toEqual([{ way: 'token', fields: { token: 'fresh' } }]);
    });
  });

  test.describe('at 320 px', () => {
    test.use({ viewport: { width: 320, height: 800 } });

    test('scrolls the table in its own region, its row menu uncut', async ({ page }) => {
      await stubScene(page, { connections: [record(), THEIRS] });
      await page.goto('/connections');
      const region = page
        .locator('.tai-scroll-region')
        .filter({ has: page.getByRole('table', { name: 'Your connections' }) });
      await expect(region).toBeVisible();
      expect(
        await region.evaluate((box) => box.scrollWidth - box.clientWidth),
        'the connections table does not overflow its region',
      ).toBeGreaterThan(0);
      expect(
        await horizontalOverflow(page),
        'the connections table pushed the document sideways',
      ).toBeLessThanOrEqual(0);

      await region.getByRole('button', { name: 'Actions for Acme files' }).click();
      const items = page.getByRole('menuitem');
      await expect(items).toHaveText(['Reconnect', 'Disconnect', 'Share with everyone']);
      for (const item of await items.all()) await expect(item).toBeInViewport({ ratio: 1 });
      await items.last().click();
      await expect(
        page.getByRole('dialog', { name: 'Replace the shared connection?' }),
      ).toBeVisible();
    });
  });

  test.describe('share', () => {
    async function shareFromRow(page: Page): Promise<void> {
      await page
        .getByRole('region', { name: 'Your connections' })
        .getByRole('button', { name: 'Actions for Acme files' })
        .click();
      await page.getByRole('menuitem', { name: 'Share with everyone' }).click();
    }
    const shared = { data: { name: 'conn-1', shared_with: '*', visibility: 'shared' } };

    test('shares at once where no shared connection of the service is listed', async ({ page }) => {
      await stubScene(page, { connections: [record()] });
      const sent = await capture(page, `${CONNECTIONS_PATH}/conn-1/share`, shared);
      await page.goto('/connections');
      await shareFromRow(page);
      await expect.poll(() => sent).toEqual([{ with: '*' }]);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test("replaces the deployment's shared one of a one connector through the dialog", async ({
      page,
    }) => {
      await stubScene(page, { connections: [record(), THEIRS] });
      const sent = await capture(page, `${CONNECTIONS_PATH}/conn-1/share`, shared);
      await page.goto('/connections');
      await shareFromRow(page);
      const dialog = page.getByRole('dialog', { name: 'Replace the shared connection?' });
      await expect(
        dialog.getByText(
          'Acme files is already shared with everyone, as bob@acme.example. Sharing yours replaces that connection: it is revoked, and its owner reads why on their Connections screen.',
        ),
      ).toBeVisible();
      expect(sent).toEqual([]);
      await dialog.getByRole('button', { name: 'Replace' }).click();
      await expect.poll(() => sent).toEqual([{ with: '*' }]);
    });

    test("shares a many connector's connection with no dialog", async ({ page }) => {
      await stubScene(page, {
        connectors: [{ ...TWO_WAY_CONNECTOR, cardinality: 'many' }],
        connections: [record({ holds_slot: null }), { ...THEIRS, holds_slot: null }],
      });
      const sent = await capture(page, `${CONNECTIONS_PATH}/conn-1/share`, shared);
      await page.goto('/connections');
      await shareFromRow(page);
      await expect.poll(() => sent).toEqual([{ with: '*' }]);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  });

  test.describe("the owner's shared connection", () => {
    test('is listed once, under Shared connections, with Reconnect / Disconnect / Unshare', async ({
      page,
    }) => {
      await stubScene(page, { connections: [record({ visibility: 'shared' })] });
      await page.goto('/connections');
      const sharedPart = page.getByRole('region', { name: 'Shared connections' });
      await sharedPart.getByRole('button', { name: 'Actions for Acme files' }).click();
      await expect(page.getByRole('menuitem')).toHaveText(['Reconnect', 'Disconnect', 'Unshare']);
      await expect(
        page.getByRole('region', { name: 'Your connections' }).getByText('alice@acme.example'),
      ).toHaveCount(0);
    });

    test('its reconnect goes over the record and leaves it shared', async ({ page }) => {
      const scene = { connections: [record({ visibility: 'shared' })] };
      await stubScene(page, scene);
      const sent = await capture(page, `${CONNECTIONS_PATH}/conn-1/reconnect`, {
        data: { ...record({ visibility: 'shared' }), ask_held: null, ask_closed: null },
      });
      const unshared = await capture(page, `${CONNECTIONS_PATH}/conn-1/unshare`, {
        data: { name: 'conn-1', shared_with: null, visibility: 'private' },
      });
      await page.goto('/connections');
      await page
        .getByRole('region', { name: 'Shared connections' })
        .getByRole('button', { name: 'Actions for Acme files' })
        .click();
      await page.getByRole('menuitem', { name: 'Reconnect' }).click();
      const dialog = page.getByRole('dialog', { name: 'Reconnect Acme files' });
      await expect(
        dialog.getByText(
          "This connection is the deployment's shared fallback: runs of people who have no connection of their own use it.",
        ),
      ).toBeVisible();
      await dialog.getByRole('radio', { name: 'Access token' }).click();
      await dialog.getByLabel('Token *').fill('fresh');
      await dialog.getByRole('button', { name: 'Reconnect', exact: true }).click();
      await expect.poll(() => sent.length).toBe(1);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(unshared).toHaveLength(0);
      await expect(
        page.getByRole('region', { name: 'Shared connections' }).getByText('alice@acme.example'),
      ).toBeVisible();
    });
  });

  test.describe("a service's Connect over the caller's records", () => {
    test('opens Reconnect over a replaced record listed alone, and goes through', async ({
      page,
    }) => {
      const replaced = record({
        state: 'revoked',
        holds_slot: false,
        state_text: "replaced by Bob's shared connection on 2026-12-01",
      });
      await stubScene(page, { connections: [replaced] });
      const sent = await capture(page, `${CONNECTIONS_PATH}/conn-1/reconnect`, flowAnswer());
      await page.goto('/connections');
      await page.getByRole('button', { name: 'Connect Acme files' }).click();
      const dialog = page.getByRole('dialog', { name: 'Reconnect Acme files' });
      await dialog.getByRole('radio', { name: 'Access token' }).click();
      await dialog.getByLabel('Token *').fill('fresh');
      await dialog.getByRole('button', { name: 'Reconnect', exact: true }).click();
      await expect.poll(() => sent.length).toBe(1);
    });

    test('opens Reconnect over the record that holds the slot, never one beside it', async ({
      page,
    }) => {
      const beside = record({ connection_id: 'beside', holds_slot: false, state: 'revoked' });
      const holder = record({ connection_id: 'holder', holds_slot: true });
      await stubScene(page, { connections: [beside, holder] });
      const sent = await capture(page, `${CONNECTIONS_PATH}/holder/reconnect`, flowAnswer());
      await page.goto('/connections');
      await page.getByRole('button', { name: 'Connect Acme files' }).click();
      const dialog = page.getByRole('dialog', { name: 'Reconnect Acme files' });
      await dialog.getByRole('radio', { name: 'Access token' }).click();
      await dialog.getByLabel('Token *').fill('fresh');
      await dialog.getByRole('button', { name: 'Reconnect', exact: true }).click();
      await expect.poll(() => sent.length).toBe(1);
    });
  });

  test.describe('the connect page', () => {
    const lines: [string, { ask_held?: string; ask_closed?: string }, string][] = [
      ['an answered ask', {}, 'Connected. Your session continues.'],
      [
        'a closed ask',
        { ask_closed: 'Interaction already answered' },
        'Connected. The question this answered is no longer open: Interaction already answered.',
      ],
      [
        'a held ask',
        { ask_held: 'Pick the number to bind' },
        "Connected. Your session's question is still open: Pick the number to bind.",
      ],
    ];
    for (const [name, ask, line] of lines) {
      test(`ends in its line for ${name}`, async ({ page }) => {
        await stubScene(page, {});
        const sent = await capture(page, `${CONNECTIONS_PATH}/start`, flowAnswer(ask));
        await page.goto('/connections/connect/acme_files?ask=ask-9');
        const dialog = page.getByRole('dialog', { name: 'Connect Acme files' });
        await dialog.getByRole('radio', { name: 'Access token' }).click();
        await dialog.getByLabel('Token *').fill('k');
        await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
        await expect(page.getByText(line)).toBeVisible();
        expect(sent).toEqual([
          { connector_id: 'acme_files', way: 'token', fields: { token: 'k' }, ask: 'ask-9' },
        ]);
        await expect(page).not.toHaveURL(/ask=/);
      });
    }
  });

  test.describe('the sign-in redirect', () => {
    test('a blocked popup falls back to a full-page redirect and stashes the return path', async ({
      page,
    }) => {
      await stubScene(page, { connectors: [ONE_WAY_CONNECTOR] });
      await page.addInitScript(() => {
        window.open = () => null;
      });
      await page.route(`**${CONNECTIONS_PATH}/start`, async (route) => {
        const origin = new URL(route.request().url()).origin;
        await route.fulfill({
          json: { data: { flow_id: 'flow-1', authorize_url: `${origin}/e2e-oauth-authorize` } },
        });
      });
      await page.route('**/e2e-oauth-authorize', async (route) => {
        await route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><title>authorize</title>',
        });
      });
      await page.goto('/connections');
      await page.getByRole('button', { name: 'Connect Acme mail' }).click();
      await page.getByRole('button', { name: 'Continue to Acme mail' }).click();
      await page.waitForURL('**/e2e-oauth-authorize**');
      const stashed = await page.evaluate(() =>
        window.sessionStorage.getItem('tai:oauth:redirect-return'),
      );
      expect(JSON.parse(stashed ?? 'null')).toEqual({
        path: '/connections',
        flow: { connector: 'acme_mail', ask: null, pendingAct: null },
      });
    });

    test('a sign-in no page awaits is completed by the Connections screen, with its line', async ({
      page,
    }) => {
      await stubScene(page, {});
      await page.route(`**${CONNECTIONS_PATH}/oauth/complete`, async (route) => {
        await route.fulfill({
          json: {
            data: {
              kind: 'success',
              connection_id: 'conn-1',
              return_url: '/',
              ask_held: 'Pick the number to bind',
              ask_closed: null,
            },
          },
        });
      });
      // No opener and no stash: the callback page forwards the result to this screen.
      await page.goto('/oauth-callback.html?code=code-1&state=state-1');
      await page.waitForURL('**/connections**');
      await expect(
        page.getByText(
          "Connected. Your session's question is still open: Pick the number to bind.",
        ),
      ).toBeVisible();
      await expect(page).not.toHaveURL(/tai_oauth_state/);
    });
  });

  test.describe('install and connect', () => {
    const LISTING = {
      ref: 'acme/mail',
      namespace: 'acme',
      name: 'mail',
      display_name: 'Acme mail',
      icon_url: null,
      package: null,
      description: 'Send and read mail.',
      categories: [],
      tags: [],
      trust_tier: 'community',
      pricing: 'free',
      premium: false,
      latest_version: '1.0.0',
      downloads: 0,
      updated_at: '2026-07-01T00:00:00Z',
      kinds: [{ kind: 'mcp-server', count: 1, names: ['acme_mail'] }],
      groups: [],
      connectors: [{ item: 'acme_mail', connector: 'acme_mail' }],
    };
    const DETAIL = {
      namespace: 'acme',
      name: 'mail',
      display_name: 'Acme mail',
      icon_url: null,
      package: null,
      source: 'spec',
      description: 'Send and read mail.',
      readme_md: null,
      license: null,
      homepage_url: null,
      repository_url: null,
      categories: [],
      tags: [],
      trust_tier: 'community',
      pricing: 'free',
      premium: false,
      downloads: 0,
      latest: {
        version: '1.0.0',
        contract_range: '>=1.0',
        status: 'published',
        published_at: '2026-07-01T00:00:00Z',
        delivery: 'descriptor',
        items: [
          {
            kind: 'mcp-server',
            name: 'acme_mail',
            description: '',
            tags: [],
            group: null,
            required_env: [],
            connector: 'acme_mail',
          },
        ],
      },
      versions: [],
    };

    /** The installed service's connector: a `one` connector of one `form` way. */
    const FORM_MAIL = {
      ...ONE_WAY_CONNECTOR,
      ways: [
        {
          id: 'token',
          label: 'Access token',
          kind: 'form',
          fields: [
            { key: 'token', label: 'Token', required: true, secret: true, target: 'header' },
          ],
        },
      ],
    };
    const MADE = record({
      connection_id: 'mail-1',
      connector_id: 'acme_mail',
      way: 'token',
      kind: 'form',
    });

    test("installs, asks who uses it with the replacement's line, connects and shares", async ({
      page,
    }) => {
      let installed = false;
      await signInAsAdmin(page);
      await page.route(
        (url) => url.pathname === CONNECTORS_PATH,
        async (route) => {
          await route.fulfill({
            json: {
              data: { connectors: installed ? [FORM_MAIL] : [], categories: [] },
            },
          });
        },
      );
      await page.route(
        (url) => url.pathname === CONNECTIONS_PATH,
        async (route) => {
          const items = [{ ...THEIRS, connector_id: 'acme_mail' }];
          await route.fulfill({ json: { data: { items, total: 1, unhealthy: 0 } } });
        },
      );
      await page.route('**/api/marketplace/search**', async (route) => {
        await route.fulfill({
          json: { data: { listings: [LISTING], total: 1, page: 1, page_size: 100 } },
        });
      });
      await page.route('**/api/marketplace/installed', async (route) => {
        await route.fulfill({ json: { data: { installed: [] } } });
      });
      await page.route('**/api/marketplace/plugins/acme/mail', async (route) => {
        await route.fulfill({ json: { data: DETAIL } });
      });
      await page.route('**/api/marketplace/install/preview', async (route) => {
        await route.fulfill({
          json: {
            data: {
              ref: 'acme/mail',
              version: '1.0.0',
              items: [],
              collisions: [],
              public_routes: [],
              new_public_routes: [],
              requires_public_acceptance: false,
              required_env: [],
              missing_env: [],
              delivery: 'descriptor',
            },
          },
        });
      });
      await page.route('**/api/marketplace/install', async (route) => {
        installed = true;
        await route.fulfill({
          json: {
            data: installReceipt('acme/mail'),
          },
        });
      });
      const started = await capture(page, `${CONNECTIONS_PATH}/start`, {
        data: { ...MADE, ask_held: null, ask_closed: null },
      });
      const shared = await capture(page, `${CONNECTIONS_PATH}/mail-1/share`, {
        data: { name: 'mail-1', shared_with: '*', visibility: 'shared' },
      });
      await page.goto('/connections');
      await page.getByRole('button', { name: 'Install and connect Acme mail' }).click();
      const dialog = page.getByRole('dialog', { name: 'Install and connect Acme mail' });
      await dialog.getByRole('button', { name: /^Install/ }).click();
      await expect(
        dialog.getByText(
          'Acme mail is already shared with everyone, as bob@acme.example. Sharing yours replaces that connection: it is revoked, and its owner reads why on their Connections screen.',
        ),
      ).toBeVisible();
      await dialog
        .getByRole('radio', { name: 'Everyone in this deployment (shared fallback)' })
        .click();
      await dialog.getByRole('button', { name: 'Continue' }).click();
      await expect(
        dialog.getByText(
          "This connection becomes the deployment's shared fallback: runs of people who have no connection of their own use it.",
        ),
      ).toBeVisible();
      await dialog.getByLabel('Token *').fill('secret');
      await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
      await expect.poll(() => started.length).toBe(1);
      expect(started[0]).toEqual({ connector_id: 'acme_mail', fields: { token: 'secret' } });
      await expect.poll(() => shared.length).toBe(1);
      expect(shared[0]).toEqual({ with: '*' });
      await expect(page.getByText('Connected.', { exact: true })).toBeVisible();
    });
  });

  test.describe('the sign-in words', () => {
    /** An agent kind that signs in through `acme_files`. */
    const KIND = {
      name: 'acme-agent',
      description: 'An agent of Acme.',
      signin_connector: 'acme_files',
      skills_path: '.acme/skills',
      kind_settings_schema: {},
      capabilities: { custom_image: false, images: false, structured_output: false },
    };

    test("a kind's sign-in connector signs in through the chooser, each way's values kept", async ({
      page,
    }) => {
      await stubScene(page, { connectors: [TWO_WAY_CONNECTOR, ONE_WAY_CONNECTOR], kinds: [KIND] });
      const sent = await capture(page, `${CONNECTIONS_PATH}/start`, flowAnswer());
      await page.goto('/connections');
      await expect(
        page.getByText(
          'Your sign-in for sessions of acme-agent. Each session runs the agent as you.',
        ),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Connect Acme mail' })).toBeVisible();
      await page.getByRole('button', { name: 'Sign in to Acme files' }).click();
      const dialog = page.getByRole('dialog', { name: 'Sign in to Acme files' });
      const chooser = dialog.getByRole('radiogroup', { name: 'How do you want to sign in?' });
      await expect(chooser.getByRole('radio', { name: 'Sign in with Acme' })).toBeChecked();
      await expect(dialog.getByRole('button', { name: 'Continue to Acme files' })).toBeVisible();
      await chooser.getByRole('radio', { name: 'Access token' }).click();
      await dialog.getByLabel('Token *').fill('s3cret');
      await chooser.getByRole('radio', { name: 'Sign in with Acme' }).click();
      await expect(dialog.getByLabel('Token *')).toHaveCount(0);
      await chooser.getByRole('radio', { name: 'Access token' }).click();
      await expect(dialog.getByLabel('Token *')).toHaveValue('s3cret');
      await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page.getByText('Signed in.', { exact: true })).toBeVisible();
      expect(sent).toEqual([
        { connector_id: 'acme_files', way: 'token', fields: { token: 's3cret' } },
      ]);
    });

    test("a kind's sign-in connector of one way shows no chooser", async ({ page }) => {
      await stubScene(page, {
        connectors: [ONE_WAY_CONNECTOR],
        kinds: [{ ...KIND, signin_connector: 'acme_mail' }],
      });
      await page.goto('/connections');
      await page.getByRole('button', { name: 'Sign in to Acme mail' }).click();
      const dialog = page.getByRole('dialog', { name: 'Sign in to Acme mail' });
      await expect(dialog.getByRole('button', { name: 'Continue to Acme mail' })).toBeVisible();
      await expect(dialog.getByRole('radiogroup')).toHaveCount(0);
    });

    /** Open the row menu of the caller's sign-in and choose `act`. */
    async function choose(page: Page, act: string): Promise<void> {
      await page
        .getByRole('region', { name: 'Your connections' })
        .getByRole('button', { name: 'Actions for Acme files' })
        .click();
      await page.getByRole('menuitem', { name: act, exact: true }).click();
    }

    test("signing in again preselects the record's way and reconnects", async ({ page }) => {
      await stubScene(page, {
        connections: [record({ way: 'token', kind: 'form', state: 'expired' })],
        kinds: [KIND],
      });
      const sent = await capture(page, `${CONNECTIONS_PATH}/conn-1/reconnect`, flowAnswer());
      await page.goto('/connections');
      await expect(
        page.getByText('Sign-in expired. Sign in again to keep your sessions running.'),
      ).toBeVisible();
      await choose(page, 'Sign in again');
      const dialog = page.getByRole('dialog', { name: 'Sign in again to Acme files' });
      const chooser = dialog.getByRole('radiogroup', { name: 'How do you want to sign in?' });
      await expect(chooser.getByRole('radio', { name: 'Access token' })).toBeChecked();
      await dialog.getByLabel('Token *').fill('fresh');
      await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect.poll(() => sent).toEqual([{ way: 'token', fields: { token: 'fresh' } }]);
    });

    test('signing out confirms in its words and deletes the connection', async ({ page }) => {
      await stubScene(page, { connections: [record()], kinds: [KIND] });
      const deleted: string[] = [];
      await page.route(
        (url) => url.pathname === `${CONNECTIONS_PATH}/conn-1`,
        async (route) => {
          deleted.push(route.request().method());
          await route.fulfill({
            json: {
              data: {
                connection_id: 'conn-1',
                upstream_revoke_outcome: 'success',
                upstream_revoke_status: 200,
              },
            },
          });
        },
      );
      await page.goto('/connections');
      await expect(page.getByText('Signed in as alice@acme.example')).toBeVisible();
      await choose(page, 'Sign out');
      const dialog = page.getByRole('dialog', { name: 'Sign out of Acme files?' });
      await expect(
        dialog.getByText(
          'This removes your sign-in and revokes its grant at the vendor where the vendor allows it.',
        ),
      ).toBeVisible();
      await dialog.getByRole('button', { name: 'Sign out', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      expect(deleted).toEqual(['DELETE']);
    });
  });

  test.describe('a server added by its address', () => {
    const services = (page: Page) => page.getByRole('region', { name: 'Services' });
    const INSTALL_BODY = {
      address: SERVER_ADDRESS,
      name: 'remote_files',
      display_name: SERVER_NAME,
      scopes: ['files.read', 'files.write'],
    };

    test('that registers apps by itself is looked up, added and listed', async ({ page }) => {
      await signInAsAdmin(page);
      const writes = await serveAddedServer(page, { automatic: true });
      const dialog = await openAddServerDialog(page);
      await lookUpServer(dialog);
      await expect(dialog.getByText('login.example.com')).toBeVisible();
      await expect(dialog.getByText('Automatic', { exact: true })).toBeVisible();
      await dialog.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(
        services(page).getByRole('button', { name: `Connect ${SERVER_NAME}` }),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Add MCP server' })).toBeFocused();
      expect(writes.lookUps).toEqual([{ address: SERVER_ADDRESS }]);
      expect(writes.installs).toEqual([INSTALL_BODY]);
      expect(writes.vendorApps).toEqual([]);
    });

    test('that does not is handed on to its client credentials', async ({ page }) => {
      await signInAsAdmin(page);
      const writes = await serveAddedServer(page, { automatic: false });
      const adding = await openAddServerDialog(page);
      await lookUpServer(adding);
      await expect(adding.getByText('Needs client credentials', { exact: true })).toBeVisible();
      await adding.getByRole('button', { name: 'Add', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: `Client credentials for ${SERVER_NAME}` });
      await dialog.getByLabel('Client ID').fill('the-id');
      await dialog.getByLabel('Client secret').fill('s3cret');
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(writes.installs).toEqual([INSTALL_BODY]);
      expect(writes.vendorApps).toEqual([
        { client_id: 'the-id', client_secret: 's3cret', issuer: 'https://login.example.com' },
      ]);
    });

    test("whose look-up is refused shows the server's text under the address", async ({ page }) => {
      await signInAsAdmin(page);
      await serveAddedServer(page, { automatic: true });
      const refusal = 'mcp.example.com publishes no sign-in metadata';
      await page.route('**/api/marketplace/discover', async (route) => {
        await route.fulfill({ status: 400, json: { error: refusal } });
      });
      const dialog = await openAddServerDialog(page);
      await dialog.getByLabel('Server address').fill(SERVER_ADDRESS);
      await dialog.getByRole('button', { name: 'Look up', exact: true }).click();
      await expect(dialog.getByText(refusal)).toBeVisible();
      await expect(dialog.getByLabel('Server address')).toHaveValue(SERVER_ADDRESS);
    });

    test("is removed from its card's menu, a refusal shown in the confirm", async ({ page }) => {
      await signInAsAdmin(page);
      const writes = await serveAddedServer(page, { automatic: true, added: true });
      const refusal = '1 connection of remote_files is still in use';
      let refused = false;
      await page.route('**/api/marketplace/uninstall', async (route) => {
        if (refused) {
          await route.fallback();
          return;
        }
        refused = true;
        await route.fulfill({ status: 409, json: { error: refusal } });
      });
      await page.goto('/connections');
      await services(page)
        .getByRole('button', { name: `Actions for the ${SERVER_NAME} service` })
        .click();
      await expect(page.getByRole('menuitem')).toHaveText(['Client credentials', 'Remove']);
      await page.getByRole('menuitem', { name: 'Remove' }).click();
      const dialog = page.getByRole('dialog', { name: 'Remove this server?' });
      await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
      await expect(dialog.getByText(refusal)).toBeVisible();
      await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(services(page).getByText(SERVER_NAME)).toHaveCount(0);
      expect(writes.removals).toEqual([{ ref: 'remote_files' }]);
    });
  });
});
