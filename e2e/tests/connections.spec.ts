/**
 * The Connectors screen, against the LIVE boot skeleton with the connectors' and connections'
 * reads and acts stubbed via `page.route` (a sign-in, a vendor and a second administrator have
 * no seedable fixture).
 *
 * Legs, on one connector's page: connect and reconnect through the ways' chooser (the way sent)
 * and with no chooser for a connector of one way; at 320 px, the page inside the screen and its
 * menu whole; share — plain, replacing the deployment's shared one of a `one` connector through
 * its dialog, a `many` connector's with no dialog, refused to a key —; the owner's shared
 * connection, with its owner's acts, and its reconnect keeping it shared; the Reconnect over a
 * replaced record listed alone, and over the one of several records that holds the slot; the
 * disconnect; the sub-services, one that needs a consent among them; the client credentials set
 * and removed; a custom connector's tools, its share and its delete; and a page that is not
 * there. On the list: each row's source, accounts and first act, and what stands for a client
 * that is not set; the search, the chips and the categories, and what an empty list and an empty
 * match say; at 320 px, the cards and a menu whole; what a session that may not connect reads;
 * the connections no listed connector stands for; and a custom connector added step by step and
 * edited. Beside them: the connect page's lines, the question that waits on the person's word
 * among them; a popup-blocked sign-in's redirect and its completion; a sign-in no page awaits,
 * completed by the screen; install and connect with its "Everyone" line, and with the client
 * credentials nobody can sign in without; and the sign-in words of a connector an agent kind
 * signs in through, its chooser's among them.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import {
  BY_ADDRESS_TYPE,
  CATEGORIES,
  CUSTOM_CONNECTOR_DETAIL,
  customConnector,
  installReceipt,
  SERVER_URL,
  SIGN_IN_FOUND,
} from './added-server-stubs';
import { stubOpenSessionsLimit } from './agent-session-stubs';
import {
  connectionRecord,
  CONNECTOR_ROUTE,
  CONNECTOR_TOOLS,
  horizontalOverflow,
  NO_CLIENT_DISCOVERY,
  REDIRECT_URI,
  seedCredential,
  TWO_WAY_CONNECTOR,
} from './helpers';
import {
  actingAsSession,
  onlyReachSession,
  serveWrite,
  signedInSession,
  stubRead,
  stubSession,
} from './session-stubs';

const CONNECTORS_PATH = '/api/connectors';
/** The administrator the sessions here act as, and so the owner of the caller's records. */
const ADMIN = 'e2e-admin';
const CONNECTIONS_PATH = '/api/connections';

const ONE_WAY_CONNECTOR = {
  ...TWO_WAY_CONNECTOR,
  id: 'acme_mail',
  name: 'acme_mail',
  display_name: 'Acme mail',
  source: { kind: 'marketplace', item: 'acme-mail', plugin: 'acme/mail' },
  ways: TWO_WAY_CONNECTOR.ways.filter(({ kind }) => kind === 'oauth'),
};

/** A connector whose connection picks among two sub-services. */
const SUITE_CONNECTOR = {
  ...TWO_WAY_CONNECTOR,
  sub_services: ['Files', 'Calendar'].map((name) => ({
    id: name.toLowerCase(),
    title: `acme_files_${name.toLowerCase()}`,
    display_name: name,
    description: '',
    scopes: [],
    launch: { type: 'stdio', url: null },
  })),
};

/** A connection of the caller's own, a private one of `acme_files` holding its slot. */
const record = (overrides: Record<string, unknown> = {}) => connectionRecord(ADMIN, overrides);

/** The caller's connection, shared with everyone. */
const MINE_SHARED = record({ visibility: 'shared', shared_with: '*' });

/** Another administrator's connection, the deployment's shared one. */
const THEIRS = record({
  connection_id: 'theirs',
  owner: 'someone-else',
  owner_display_name: 'Bob',
  visibility: 'shared',
  shared_with: '*',
  account_identity: 'bob@acme.example',
});

/** The line of a share that replaces {@link THEIRS}. */
const REPLACE_LINE =
  'This replaces the shared account bob@acme.example, owned by Bob: it is revoked, and its owner reads why on their Connectors screen. Everyone without their own account switches to yours.';

/** What a flow's answer says of a question of a session: nothing. */
const NO_ASK = { ask: null, ask_held: null, ask_closed: null, ask_confirm: null };

/** What the reads answer, at the moment of each read. */
interface Scene {
  readonly connectors?: readonly unknown[];
  /** The types a custom connector is made of. */
  readonly types?: readonly unknown[];
  readonly connections?: readonly unknown[];
  /** The agent kinds listed; the live skeleton's where a scene names none. */
  readonly kinds?: readonly unknown[];
}

/** Sign in as the administrator {@link ADMIN}, so the rows served as {@link ADMIN}'s are its own. */
async function signInAsAdmin(page: Page): Promise<void> {
  await seedCredential(page);
  await stubSession(page, (live) => ({ ...signedInSession(ADMIN)(live), admin: true }));
  await stubOpenSessionsLimit(page, 0, 5);
}

/** Answer the reads under `base`: its list from `list`, and one of its records from `one`. */
async function serveReads(
  page: Page,
  base: string,
  list: () => unknown,
  one: (id: string) => unknown,
): Promise<void> {
  await page.route(
    (url) => url.pathname === base || url.pathname.startsWith(`${base}/`),
    async (route) => {
      const [id, ...deeper] = new URL(route.request().url()).pathname
        .slice(base.length + 1)
        .split('/');
      if (route.request().method() !== 'GET' || deeper.length > 0) {
        await route.fallback();
        return;
      }
      const data = id === undefined || id === '' ? list() : one(id);
      if (data === undefined) await route.fulfill({ status: 404, json: { error: 'not found' } });
      else await route.fulfill({ json: { data } });
    },
  );
}

/** Serve the connectors' and connections' reads from `scene`; every write falls through to a stub the test adds. */
async function stubScene(page: Page, scene: Scene): Promise<void> {
  await signInAsAdmin(page);
  const connectors = scene.connectors ?? [TWO_WAY_CONNECTOR];
  const connections = scene.connections ?? [];
  await serveReads(
    page,
    CONNECTORS_PATH,
    () => ({
      connectors,
      categories: CATEGORIES,
      types: scene.types ?? [],
      redirect_uris: [REDIRECT_URI],
    }),
    (id) => {
      const read = (connectors as readonly { id: string }[]).find((each) => each.id === id);
      return read && { tools: CONNECTOR_TOOLS, ...read };
    },
  );
  await stubRead(page, `${CONNECTORS_PATH}/acme_files/vendor-app/discovery`, {
    data: NO_CLIENT_DISCOVERY,
  });
  await stubRead(page, `${CONNECTORS_PATH}/acme_mail/vendor-app/discovery`, {
    data: NO_CLIENT_DISCOVERY,
  });
  await serveReads(
    page,
    CONNECTIONS_PATH,
    () => ({ items: connections, total: connections.length, unhealthy: 0 }),
    (id) =>
      (connections as readonly { connection_id: string }[]).find(
        (each) => each.connection_id === id,
      ),
  );
  const { kinds } = scene;
  if (kinds === undefined) return;
  await stubRead(page, '/api/agent-kinds', { data: { items: kinds, total: kinds.length } });
}

/** What a `form` way's flow answers: the record, and what it says of a question. */
function flowAnswer(ask: Partial<Record<keyof typeof NO_ASK, string>> = {}) {
  return { ...record({ way: 'token', kind: 'form' }), ...NO_ASK, ...ask };
}

/** Record the body of each `method` request to `path`, answering `data`. */
async function capture(
  page: Page,
  method: string,
  path: string,
  data: unknown,
  onSent: () => void = () => undefined,
): Promise<unknown[]> {
  const bodies: unknown[] = [];
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== method) {
        await route.fallback();
        return;
      }
      bodies.push(route.request().postDataJSON());
      onSent();
      await route.fulfill({ json: { data } });
    },
  );
  return bodies;
}

const yours = (page: Page): Locator => page.getByRole('region', { name: 'Your account' });
const shared = (page: Page): Locator => page.getByRole('region', { name: 'Shared account' });
/** The caller's connection of `account` on its connector's page. */
const connectionOf = (page: Page, account = 'alice@acme.example'): Locator =>
  yours(page).getByRole('group', { name: account });
const act = (scope: Locator, name: string): Locator =>
  scope.getByRole('button', { name, exact: true });
const token = (dialog: Locator): Locator => dialog.getByLabel('Token', { exact: true });

/** Give `value` to the open dialog's form way and press `submit`. */
async function sendToken(dialog: Locator, value: string, submit: string): Promise<void> {
  await dialog.getByRole('radio', { name: 'Access token' }).click();
  await token(dialog).fill(value);
  await act(dialog, submit).click();
}

test.describe('', { tag: needs() }, () => {
  test.describe('connect and reconnect', () => {
    test('a connector of several ways connects through the chooser, the way sent', async ({
      page,
    }) => {
      await stubScene(page, {});
      const sent = await capture(page, 'POST', `${CONNECTIONS_PATH}/start`, flowAnswer());
      await page.goto(CONNECTOR_ROUTE);
      await expect(page.getByRole('heading', { level: 1, name: 'Acme files' })).toBeVisible();
      await expect(yours(page).getByText('You have no account for Acme files.')).toBeVisible();
      await act(yours(page), 'Connect').click();
      const dialog = page.getByRole('dialog', { name: 'Connect Acme files' });
      await expect(dialog.getByText('Your account, used by your agents.')).toBeVisible();
      await expect(dialog.getByRole('radio', { name: 'Sign in with Acme' })).toBeChecked();
      await expect(
        dialog.getByText('You will sign in at https://login.acme.example in a new window.'),
      ).toBeVisible();
      await sendToken(dialog, 's3cret', 'Connect');
      await expect(page.getByText('Connected.', { exact: true })).toBeVisible();
      expect(sent).toEqual([
        { connector_id: 'acme_files', way: 'token', fields: { token: 's3cret' } },
      ]);
    });

    test('a connector of one way shows no chooser and sends its way', async ({ page }) => {
      await stubScene(page, { connectors: [ONE_WAY_CONNECTOR] });
      await page.addInitScript(() => {
        window.open = () => null;
      });
      const sent = await capture(page, 'POST', `${CONNECTIONS_PATH}/start`, {
        flow_id: 'flow-1',
        authorize_url: 'about:blank#authorize',
      });
      await page.goto('/connectors/acme_mail');
      await act(yours(page), 'Connect').click();
      const dialog = page.getByRole('dialog', { name: 'Connect Acme mail' });
      await expect(act(dialog, 'Continue')).toBeVisible();
      await expect(dialog.getByRole('radiogroup')).toHaveCount(0);
      await act(dialog, 'Continue').click();
      await expect.poll(() => sent).toEqual([{ connector_id: 'acme_mail', way: 'oauth' }]);
    });

    test("a reconnect preselects the connection's own way and sends it", async ({ page }) => {
      await stubScene(page, { connections: [record({ way: 'token', kind: 'form' })] });
      const sent = await capture(
        page,
        'POST',
        `${CONNECTIONS_PATH}/conn-1/reconnect`,
        flowAnswer(),
      );
      await page.goto(CONNECTOR_ROUTE);
      await act(connectionOf(page), 'Reconnect').click();
      const dialog = page.getByRole('dialog', { name: 'Reconnect Acme files' });
      await expect(dialog.getByRole('radio', { name: 'Access token' })).toBeChecked();
      await token(dialog).fill('fresh');
      await act(dialog, 'Reconnect').click();
      await expect.poll(() => sent).toEqual([{ way: 'token', fields: { token: 'fresh' } }]);
    });
  });

  test.describe('at 320 px', () => {
    test.use({ viewport: { width: 320, height: 800 } });

    test("a connector's page keeps inside the screen, its menu uncut", async ({ page }) => {
      await stubScene(page, { connections: [record(), THEIRS] });
      await page.goto(CONNECTOR_ROUTE);
      await expect(connectionOf(page)).toBeVisible();
      expect(
        await horizontalOverflow(page),
        "the connector's page pushed the document sideways",
      ).toBeLessThanOrEqual(0);

      await page.getByRole('button', { name: 'Actions for Acme files' }).click();
      const items = page.getByRole('menuitem');
      await expect(items).toHaveText([
        'Reconnect',
        'Disconnect',
        'Share with everyone',
        'Client credentials…',
      ]);
      for (const item of await items.all()) await expect(item).toBeInViewport({ ratio: 1 });
      await items.filter({ hasText: 'Share with everyone' }).click();
      await expect(page.getByRole('dialog', { name: 'Replace the shared account?' })).toBeVisible();
    });
  });

  test.describe('share', () => {
    const SHARED = {
      name: 'conn-1',
      shared_with: '*',
      visibility: 'shared',
      replaced_connection_id: null,
    };

    test('shares at once where no shared connection of the service is listed', async ({ page }) => {
      await stubScene(page, { connections: [record()] });
      const sent = await capture(page, 'POST', `${CONNECTIONS_PATH}/conn-1/share`, SHARED);
      await page.goto(CONNECTOR_ROUTE);
      await expect(shared(page).getByText('No shared account.')).toBeVisible();
      await act(shared(page), 'Share yours with everyone').click();
      await expect.poll(() => sent).toEqual([{ with: '*' }]);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test("replaces the deployment's shared one of a one connector through the dialog", async ({
      page,
    }) => {
      await stubScene(page, { connections: [record(), THEIRS] });
      const sent = await capture(page, 'POST', `${CONNECTIONS_PATH}/conn-1/share`, {
        ...SHARED,
        replaced_connection_id: 'theirs',
      });
      await page.goto(CONNECTOR_ROUTE);
      const theirs = shared(page).getByRole('group', { name: 'bob@acme.example' });
      await expect(theirs.getByText('Shared by Bob')).toBeVisible();
      await expect(theirs.getByText('Used when you have no account of your own.')).toBeVisible();
      await act(connectionOf(page), 'Share with everyone').click();
      const dialog = page.getByRole('dialog', { name: 'Replace the shared account?' });
      await expect(dialog.getByText(REPLACE_LINE)).toBeVisible();
      expect(sent).toEqual([]);
      await act(dialog, 'Share and replace').click();
      await expect.poll(() => sent).toEqual([{ with: '*' }]);
    });

    test("shares a many connector's connection with no dialog", async ({ page }) => {
      await stubScene(page, {
        connectors: [{ ...TWO_WAY_CONNECTOR, cardinality: 'many' }],
        connections: [record({ holds_slot: null }), { ...THEIRS, holds_slot: null }],
      });
      const sent = await capture(page, 'POST', `${CONNECTIONS_PATH}/conn-1/share`, SHARED);
      await page.goto(CONNECTOR_ROUTE);
      const mine = page.getByRole('region', { name: 'Your accounts' });
      await act(mine, 'Share with everyone').click();
      await expect.poll(() => sent).toEqual([{ with: '*' }]);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test('is refused to a key, saying why', async ({ page }) => {
      await stubScene(page, { connections: [record()] });
      await stubSession(page, () => ({ ...actingAsSession(ADMIN)(), admin: true }));
      await page.goto(CONNECTOR_ROUTE);
      const share = act(connectionOf(page), 'Share with everyone');
      await expect(share).toHaveAttribute('aria-disabled', 'true');
      await expect(share).toHaveAccessibleDescription(
        'sharing with everyone is done signed in, not with a key',
      );
    });
  });

  test.describe("the owner's shared connection", () => {
    test('stands with their own, with Reconnect / Disconnect / Unshare', async ({ page }) => {
      await stubScene(page, { connections: [MINE_SHARED] });
      const unshared = await capture(page, 'POST', `${CONNECTIONS_PATH}/conn-1/unshare`, {
        name: 'conn-1',
        shared_with: null,
        visibility: 'private',
      });
      await page.goto(CONNECTOR_ROUTE);
      const mine = connectionOf(page);
      await expect(mine.getByText('Shared', { exact: true })).toBeVisible();
      for (const name of ['Reconnect', 'Disconnect', 'Unshare']) {
        await expect(act(mine, name)).toBeVisible();
      }
      await expect(act(yours(page), 'Connect a private account')).toBeVisible();
      await expect(shared(page).getByText('Yours is the shared account.')).toBeVisible();
      await act(mine, 'Unshare').click();
      await expect.poll(() => unshared.length).toBe(1);
    });

    test('its reconnect goes over the record and leaves it shared', async ({ page }) => {
      await stubScene(page, { connections: [MINE_SHARED] });
      const sent = await capture(page, 'POST', `${CONNECTIONS_PATH}/conn-1/reconnect`, {
        ...MINE_SHARED,
        ...NO_ASK,
      });
      const unshared = await capture(page, 'POST', `${CONNECTIONS_PATH}/conn-1/unshare`, {
        name: 'conn-1',
        shared_with: null,
        visibility: 'private',
      });
      await page.goto(CONNECTOR_ROUTE);
      await act(connectionOf(page), 'Reconnect').click();
      const dialog = page.getByRole('dialog', { name: 'Reconnect Acme files' });
      await expect(
        dialog.getByText('Shared: used by everyone without another account and whoever names it.'),
      ).toBeVisible();
      await sendToken(dialog, 'fresh', 'Reconnect');
      await expect.poll(() => sent.length).toBe(1);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(unshared).toHaveLength(0);
      await expect(connectionOf(page).getByText('Shared', { exact: true })).toBeVisible();
    });
  });

  test.describe("the page's first act over the caller's records", () => {
    /** The first Reconnect of the page is its head's; each record has its own below. */
    const headReconnect = (page: Page): Locator =>
      page.getByRole('button', { name: 'Reconnect', exact: true }).first();

    test('opens Reconnect over a replaced record listed alone, and goes through', async ({
      page,
    }) => {
      const replaced = record({
        state: 'revoked',
        holds_slot: false,
        state_text: "replaced by Bob's shared connection on 2026-12-01",
      });
      await stubScene(page, { connections: [replaced] });
      const sent = await capture(
        page,
        'POST',
        `${CONNECTIONS_PATH}/conn-1/reconnect`,
        flowAnswer(),
      );
      await page.goto(CONNECTOR_ROUTE);
      await expect(
        connectionOf(page).getByText("replaced by Bob's shared connection on 2026-12-01"),
      ).toBeVisible();
      await headReconnect(page).click();
      const dialog = page.getByRole('dialog', { name: 'Reconnect Acme files' });
      await sendToken(dialog, 'fresh', 'Reconnect');
      await expect.poll(() => sent.length).toBe(1);
    });

    test('opens Reconnect over the record that holds the slot, never one beside it', async ({
      page,
    }) => {
      const beside = record({ connection_id: 'beside', holds_slot: false, state: 'revoked' });
      const holder = record({ connection_id: 'holder', state: 'expired' });
      await stubScene(page, { connections: [beside, holder] });
      const sent = await capture(
        page,
        'POST',
        `${CONNECTIONS_PATH}/holder/reconnect`,
        flowAnswer(),
      );
      await page.goto(CONNECTOR_ROUTE);
      await headReconnect(page).click();
      const dialog = page.getByRole('dialog', { name: 'Reconnect Acme files' });
      await sendToken(dialog, 'fresh', 'Reconnect');
      await expect.poll(() => sent.length).toBe(1);
    });
  });

  test('the disconnect says what is lost, then leaves the person on the page', async ({ page }) => {
    const connections = [record()];
    await stubScene(page, { connections });
    const sent = await capture(
      page,
      'DELETE',
      `${CONNECTIONS_PATH}/conn-1`,
      { connection_id: 'conn-1', vendor_revocation: 'revoked', vendor_status: 200 },
      () => {
        connections.length = 0;
      },
    );
    await page.goto(CONNECTOR_ROUTE);
    await act(connectionOf(page), 'Disconnect').click();
    const dialog = page.getByRole('dialog', { name: 'Disconnect alice@acme.example?' });
    for (const line of [
      'Without another account, your agents lose its tools.',
      'Acme files is told to revoke the grant where it allows it.',
    ]) {
      await expect(dialog.getByText(line)).toBeVisible();
    }
    await act(dialog, 'Disconnect').click();
    await expect(yours(page).getByText('You have no account for Acme files.')).toBeVisible();
    expect(sent).toHaveLength(1);
  });

  test.describe('the sub-services', () => {
    const PATH = `${CONNECTIONS_PATH}/conn-1/sub-services`;
    const calendar = (page: Page): Locator =>
      connectionOf(page).getByRole('checkbox', { name: 'Calendar' });

    test('a box is saved as it is changed', async ({ page }) => {
      await stubScene(page, {
        connectors: [SUITE_CONNECTOR],
        connections: [record({ enabled_sub_services: ['files', 'calendar'] })],
      });
      const sent = await capture(page, 'PUT', PATH, {
        connection_id: 'conn-1',
        enabled_sub_services: ['files'],
        consent_required: false,
        authorize_url: null,
        flow_id: null,
      });
      await page.goto(CONNECTOR_ROUTE);
      await expect(calendar(page)).toBeChecked();
      await calendar(page).click();
      await expect.poll(() => sent).toEqual([{ enabled_sub_services: ['files'] }]);
    });

    test("one that needs the vendor's consent opens its sign-in and says so", async ({ page }) => {
      await stubScene(page, {
        connectors: [SUITE_CONNECTOR],
        connections: [record({ enabled_sub_services: ['files'] })],
      });
      await page.context().route('**/e2e-oauth-authorize*', async (route) => {
        await route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><title>authorize</title>',
        });
      });
      await page.goto(CONNECTOR_ROUTE);
      const sent = await capture(page, 'PUT', PATH, {
        connection_id: 'conn-1',
        enabled_sub_services: ['files'],
        consent_required: true,
        authorize_url: new URL('/e2e-oauth-authorize?state=state-1', page.url()).href,
        flow_id: 'flow-1',
      });
      const popup = page.waitForEvent('popup');
      await calendar(page).click();
      await expect(page.getByText('Acme files asks your consent for Calendar.')).toBeVisible();
      expect(sent).toEqual([{ enabled_sub_services: ['files', 'calendar'] }]);
      await (await popup).close();
    });
  });

  test.describe('the client credentials', () => {
    const PATH = `${CONNECTORS_PATH}/acme_files/vendor-app`;
    const CLIENT = {
      client_id: 'the-id',
      issuer: 'https://login.acme.example',
      secret_set: true,
      token_endpoint_auth_method: 'client_secret_post',
    };
    const card = (page: Page): Locator => page.getByRole('region', { name: 'Client credentials' });

    test('are set where the sign-in registers no client by itself', async ({ page }) => {
      await stubScene(page, {});
      const sent = await capture(page, 'PUT', PATH, CLIENT);
      await page.goto(CONNECTOR_ROUTE);
      await expect(
        card(page).getByText(
          'The sign-in at https://login.acme.example offers no automatic registration: register a client there with the redirect URLs below and paste its credentials.',
        ),
      ).toBeVisible();
      await act(card(page), 'Set…').click();
      const dialog = page.getByRole('dialog', { name: 'Client credentials for Acme files' });
      await dialog.getByLabel('Client ID').fill('the-id');
      await dialog.getByLabel('Client secret').fill('s3cret');
      await act(dialog, 'Save').click();
      await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(sent).toEqual([
        { client_id: 'the-id', client_secret: 's3cret', issuer: 'https://login.acme.example' },
      ]);
    });

    test('that are set show their ID, never the secret, and are removed', async ({ page }) => {
      await stubScene(page, {
        connectors: [{ ...TWO_WAY_CONNECTOR, client_credentials: 'set' }],
      });
      await stubRead(page, PATH, { data: CLIENT });
      const sent = await capture(page, 'DELETE', PATH, CLIENT);
      await page.goto(CONNECTOR_ROUTE);
      await expect(card(page).getByText('the-id')).toBeVisible();
      await act(card(page), 'Remove').click();
      const dialog = page.getByRole('dialog', {
        name: 'Remove the client credentials of Acme files?',
      });
      await act(dialog, 'Remove').click();
      await expect(page.getByText('Removed.', { exact: true })).toBeVisible();
      expect(sent).toHaveLength(1);
    });
  });

  test.describe('a custom connector, for its maker', () => {
    const PATH = `${CONNECTORS_PATH}/acme_tools`;
    const MADE = customConnector(ADMIN);

    /** The maker's page of {@link MADE}, `connectors` what the reads list. */
    async function openPage(
      page: Page,
      connectors: unknown[],
      connections: readonly unknown[] = [],
    ): Promise<void> {
      await stubScene(page, { connectors, connections, types: [BY_ADDRESS_TYPE] });
      await page.goto('/connectors/acme_tools');
      await expect(page.getByText('Custom · yours')).toBeVisible();
    }

    async function choose(page: Page, name: string): Promise<void> {
      await page.getByRole('button', { name: 'Actions for Acme tools' }).click();
      await page.getByRole('menuitem', { name, exact: true }).click();
    }

    test('leaves a tool out as its box is unchecked', async ({ page }) => {
      const connectors: unknown[] = [{ ...MADE, ...CUSTOM_CONNECTOR_DETAIL }];
      const saved = { ...MADE, exclude_tools: ['erase'] };
      const answer = { connector: saved, revoked_connections: 0 };
      const sent = await capture(page, 'PUT', PATH, answer, () => {
        connectors[0] = { ...CUSTOM_CONNECTOR_DETAIL, ...saved };
      });
      await openPage(page, connectors);
      const erase = page
        .getByRole('region', { name: 'Tools' })
        .getByRole('listitem')
        .filter({ hasText: 'acme_tools__erase' })
        .getByRole('checkbox', { name: 'Offered' });
      await expect(erase).toBeChecked();
      await erase.click();
      await expect(erase).not.toBeChecked();
      expect(sent).toEqual([{ exclude_tools: ['erase'] }]);
    });

    test('is shared with everyone from its menu', async ({ page }) => {
      const sent = await capture(page, 'POST', `${PATH}/share`, {
        ...MADE,
        source: { ...MADE.source, visibility: 'shared', shared_with: '*' },
      });
      await openPage(page, [{ ...MADE, ...CUSTOM_CONNECTOR_DETAIL }]);
      await choose(page, 'Share…');
      const dialog = page.getByRole('dialog', { name: 'Share Acme tools' });
      await dialog.getByRole('radio', { name: 'Everyone in this deployment' }).click();
      await act(dialog, 'Share').click();
      await expect(dialog).toHaveCount(0);
      expect(sent).toEqual([{ with: '*' }]);
    });

    test('is deleted with the connections it ends, a refusal shown in the confirm', async ({
      page,
    }) => {
      const connectors: unknown[] = [{ ...MADE, ...CUSTOM_CONNECTOR_DETAIL, others_connected: 2 }];
      const own = record({ connector_id: 'acme_tools', way: 'credentials', kind: 'form' });
      const refusal = 'the connector acme_tools could not be deleted now';
      await openPage(page, connectors, [own]);
      await serveWrite(page, 'DELETE', (path) => path === PATH, { status: 409, error: refusal });
      await choose(page, 'Delete');
      const dialog = page.getByRole('dialog', { name: 'Delete Acme tools?' });
      await expect(
        dialog.getByText(
          'This removes the connector and revokes its 3 accounts (2 of other people), who read why on their Connectors screen.',
        ),
      ).toBeVisible();
      await expect(dialog.getByText('Agents lose its tools at their next turn.')).toBeVisible();
      await act(dialog, 'Delete').click();
      await expect(dialog.getByText(refusal)).toBeVisible();
      await capture(page, 'DELETE', PATH, { revoked_connections: 3 }, () => {
        connectors.length = 0;
      });
      await act(dialog, 'Delete').click();
      await expect(page.getByText('Deleted. Revoked 3 accounts.')).toBeVisible();
      await expect(page).toHaveURL(/\/connectors$/);
    });
  });

  test.describe('a page that is not there', () => {
    test('says a connector out of reach is not there', async ({ page }) => {
      await stubScene(page, {});
      await page.goto('/connectors/acme_unknown');
      await expect(page.getByText('This connector is not yours or does not exist.')).toBeVisible();
      await page
        .locator('#main-content')
        .getByRole('link', { name: 'Connectors', exact: true })
        .click();
      await expect(page).toHaveURL(/\/connectors$/);
    });

    test('says a shared one is disabled', async ({ page }) => {
      await stubScene(page, {});
      await stubRead(page, `${CONNECTORS_PATH}/acme_files`, { status: 409, error: 'disabled' });
      await page.goto(CONNECTOR_ROUTE);
      await expect(page.getByText('This connector is disabled by an administrator.')).toBeVisible();
    });

    test('says a failed read, and reads again on Retry', async ({ page }) => {
      await stubScene(page, {});
      let down = true;
      await page.route(
        (url) => url.pathname === `${CONNECTORS_PATH}/acme_files`,
        async (route) => {
          if (down) await route.fulfill({ status: 500, json: { error: 'the store is down' } });
          else await route.fallback();
        },
      );
      await page.goto(CONNECTOR_ROUTE);
      await expect(page.getByText('Could not load the connector: the store is down')).toBeVisible();
      down = false;
      await page.getByRole('button', { name: 'Retry' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Acme files' })).toBeVisible();
    });
  });

  test.describe('the list', () => {
    const MANY = {
      ...TWO_WAY_CONNECTOR,
      id: 'acme_alerts',
      name: 'acme_alerts',
      display_name: 'Acme alerts',
      cardinality: 'many',
    };
    const alerts = (id: string, state: string) =>
      record({ connection_id: id, connector_id: 'acme_alerts', holds_slot: null, state });
    const MAIL = { ...ONE_WAY_CONNECTOR, category: 'mail', client_credentials: 'set' };
    const MADE = customConnector(ADMIN);

    const rows = (page: Page): Locator =>
      page.getByRole('table', { name: 'Connectors' }).locator('tbody').getByRole('row');
    /** The row of the connector `name`. */
    const rowOf = (page: Page, name: string): Locator =>
      rows(page).filter({ has: page.getByRole('link', { name, exact: true }) });

    test("a row shows its source, the caller's account, the shared one and its first act", async ({
      page,
    }) => {
      await stubScene(page, {
        connectors: [TWO_WAY_CONNECTOR, MAIL, MANY, MADE],
        connections: [
          THEIRS,
          record({ connection_id: 'mail-1', connector_id: 'acme_mail' }),
          alerts('alerts-1', 'connected'),
          alerts('alerts-2', 'expired'),
        ],
      });
      await page.goto('/connectors');
      const shown: [string, string[], Locator][] = [
        [
          'Acme files',
          ['', 'Marketplace · acme/files', 'Not connected', 'Shared · bob@acme.example', ''],
          rowOf(page, 'Acme files').getByRole('button', { name: 'Connect Acme files' }),
        ],
        [
          'Acme mail',
          ['', 'Marketplace · acme/mail', 'alice@acme.example', '—', ''],
          rowOf(page, 'Acme mail').getByRole('link', { name: 'Manage: Acme mail' }),
        ],
        [
          'Acme alerts',
          ['', 'Marketplace · acme/files', '2 accounts· 1 need attention', '—', ''],
          rowOf(page, 'Acme alerts').getByRole('link', { name: 'Manage: Acme alerts' }),
        ],
        [
          'Acme tools',
          ['Tools: acme_tools__…', 'Custom · yours', 'Not connected', '—', ''],
          rowOf(page, 'Acme tools').getByRole('button', { name: 'Connect Acme tools' }),
        ],
      ];
      await expect(rows(page)).toHaveCount(shown.length);
      for (const [name, cells, first] of shown) {
        await expect(rowOf(page, name).getByRole('cell')).toContainText(cells);
        await expect(first).toBeVisible();
      }
      await rowOf(page, 'Acme files')
        .getByRole('button', { name: 'Actions for Acme files' })
        .click();
      await page.getByRole('menuitem', { name: 'Details' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Acme files' })).toBeVisible();
    });

    test('a connector of many accounts that all serve connects another', async ({ page }) => {
      await stubScene(page, { connectors: [MANY], connections: [alerts('alerts-1', 'connected')] });
      await page.goto('/connectors');
      await page.getByRole('button', { name: 'Connect another: Acme alerts' }).click();
      await expect(page.getByRole('dialog', { name: 'Connect Acme alerts' })).toBeVisible();
    });

    test("a row's connect leaves its line on the list and its account in the row", async ({
      page,
    }) => {
      const connections: unknown[] = [];
      await stubScene(page, { connections });
      const made = flowAnswer();
      await capture(page, 'POST', `${CONNECTIONS_PATH}/start`, made, () => {
        connections.push(record({ way: 'token', kind: 'form' }));
      });
      await page.goto('/connectors');
      await page.getByRole('button', { name: 'Connect Acme files' }).click();
      await sendToken(page.getByRole('dialog', { name: 'Connect Acme files' }), 'k', 'Connect');
      await expect(page.getByText('Connected.', { exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Manage: Acme files' })).toBeVisible();
      await expect(rowOf(page, 'Acme files').getByText('alice@acme.example')).toBeVisible();
      await expect(page).toHaveURL(/\/connectors$/);
    });

    test('is narrowed by the search, the chips and the category', async ({ page }) => {
      await stubScene(page, {
        connectors: [TWO_WAY_CONNECTOR, MAIL, MADE],
        connections: [record()],
      });
      await page.goto('/connectors');
      const names = rows(page).locator('td:first-child').getByRole('link');
      const filters = page.getByRole('group', { name: 'Filter connectors' });
      const search = filters.getByRole('searchbox', { name: 'Search' });
      const chip = (name: string): Locator => filters.getByRole('radio', { name, exact: true });
      const category = async (name: string): Promise<void> => {
        await filters.getByRole('combobox', { name: 'Category' }).click();
        await page.getByRole('option', { name, exact: true }).click();
      };
      await expect(names).toHaveText(['Acme files', 'Acme mail', 'Acme tools']);

      await search.fill('MAIL');
      await expect(names).toHaveText(['Acme mail']);
      await search.fill('');

      await chip('Connected').click();
      await expect(names).toHaveText(['Acme files']);
      await chip('Custom').click();
      await expect(names).toHaveText(['Acme tools']);
      await chip('Not connected').click();
      await expect(names).toHaveText(['Acme mail', 'Acme tools']);

      await category('Mail');
      await expect(names).toHaveText(['Acme mail']);
      await chip('Connected').click();
      await expect(page.getByText('No connectors match.')).toBeVisible();
      await expect(rows(page)).toHaveCount(0);

      await category('All categories');
      await chip('All').click();
      await expect(names).toHaveText(['Acme files', 'Acme mail', 'Acme tools']);
    });

    test('says how a connector comes to it where there is none', async ({ page }) => {
      await stubScene(page, { connectors: [] });
      await page.goto('/connectors');
      await expect(page.getByText('No connectors yet.')).toBeVisible();
      await expect(
        page.getByText(
          'Administrators install connectors from the marketplace; anyone with write access adds a custom connector.',
          { exact: true },
        ),
      ).toBeVisible();
      await expect(page.getByRole('group', { name: 'Filter connectors' })).toHaveCount(0);
    });

    test('leads an administrator to the marketplace', async ({ page }) => {
      await stubScene(page, {});
      await page.goto('/connectors');
      await page.getByRole('link', { name: 'Browse marketplace' }).click();
      await expect(page).toHaveURL(/\/marketplace$/);
    });

    test('says that connecting is outside the access of a session that only reads', async ({
      page,
    }) => {
      await stubScene(page, {});
      await stubSession(
        page,
        onlyReachSession(
          'e2e-reader',
          [CONNECTORS_PATH, CONNECTIONS_PATH].map((path) => ({ path, methods: ['GET'] })),
        ),
      );
      await page.goto('/connectors');
      await expect(
        page.getByText(
          'Connecting a service is outside your access — it needs write access to connections.',
        ),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Details: Acme files' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Connect Acme files' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Add custom connector' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Browse marketplace' })).toHaveCount(0);
    });

    test('keeps apart the connections of a connector the caller may no longer use', async ({
      page,
    }) => {
      const connections = [
        record({
          connector_id: 'acme_notes',
          connector_display_name: 'Acme notes',
          unavailable: 'its connector was unshared',
        }),
      ];
      await stubScene(page, { connections });
      const sent = await capture(
        page,
        'DELETE',
        `${CONNECTIONS_PATH}/conn-1`,
        { connection_id: 'conn-1', vendor_revocation: 'revoked', vendor_status: 200 },
        () => {
          connections.length = 0;
        },
      );
      await page.goto('/connectors');
      const card = page.getByRole('region', { name: 'Connections you cannot use' });
      await expect(card.getByText('Acme notes')).toBeVisible();
      await expect(card.getByText('Not available: its connector was unshared')).toBeVisible();
      await expect(card.getByRole('button')).toHaveText(['Disconnect']);
      await act(card, 'Disconnect').click();
      const dialog = page.getByRole('dialog', { name: 'Disconnect alice@acme.example?' });
      await act(dialog, 'Disconnect').click();
      await expect(card).toHaveCount(0);
      expect(sent).toHaveLength(1);
    });

    test.describe('at 320 px', () => {
      test.use({ viewport: { width: 320, height: 800 } });

      test('is one card a connector inside the screen, its menu uncut', async ({ page }) => {
        await stubScene(page, {
          connectors: [MADE, TWO_WAY_CONNECTOR],
          connections: [record({ connector_id: 'acme_tools', way: 'credentials', kind: 'form' })],
        });
        await page.goto('/connectors');
        const cards = page.getByRole('list', { name: 'Connectors' }).getByRole('listitem');
        await expect(cards).toHaveCount(2);
        await expect(cards.first()).toContainText('Custom · yours');
        await expect(page.getByRole('table', { name: 'Connectors' })).toHaveCount(0);
        expect(
          await horizontalOverflow(page),
          'the list pushed the document sideways',
        ).toBeLessThanOrEqual(0);

        await page.getByRole('button', { name: 'Actions for Acme tools' }).click();
        const items = page.getByRole('menuitem');
        await expect(items).toHaveText([
          'Details',
          'Reconnect',
          'Disconnect',
          'Share with everyone',
          'Edit',
          'Share…',
          'Delete',
        ]);
        for (const item of await items.all()) await expect(item).toBeInViewport({ ratio: 1 });
      });
    });
  });

  test.describe('a custom connector, added and edited', () => {
    const PATH = `${CONNECTORS_PATH}/acme_tools`;
    const MADE = customConnector(ADMIN);
    const box = (scope: Locator, name: string): Locator =>
      scope.getByRole('textbox', { name, exact: true });

    /** The add dialog on its server step, the server's address entered and looked up. */
    async function openServerStep(page: Page, found: unknown): Promise<Locator> {
      const looked = await capture(page, 'POST', `${CONNECTORS_PATH}/discover`, found);
      await page.goto('/connectors');
      await page.getByRole('button', { name: 'Add custom connector' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add custom connector' });
      await expect(dialog.getByRole('radio', { name: BY_ADDRESS_TYPE.label })).toBeChecked();
      await act(dialog, 'Next').click();
      await box(dialog, 'URL').fill(SERVER_URL);
      await box(dialog, 'URL').blur();
      await expect.poll(() => looked).toEqual([{ url: SERVER_URL }]);
      return dialog;
    }

    test('is made of a server that asks a key, then connected', async ({ page }) => {
      const connectors: unknown[] = [];
      await stubScene(page, { connectors, types: [BY_ADDRESS_TYPE] });
      const created = await capture(page, 'POST', CONNECTORS_PATH, MADE, () => {
        connectors.push(MADE);
      });
      const started = await capture(page, 'POST', `${CONNECTIONS_PATH}/start`, {
        ...record({ connector_id: 'acme_tools', way: 'credentials', kind: 'form' }),
        ...NO_ASK,
      });
      const dialog = await openServerStep(page, { sign_in: null, name_hint: 'Acme tools' });
      await expect(
        dialog.getByText('No sign-in published. Connect with a key or no credential.'),
      ).toBeVisible();
      await expect(box(dialog, 'Display name')).toHaveValue('Acme tools');
      await expect(box(dialog, 'Name').first()).toHaveValue('acme_tools');
      const field = dialog.getByRole('group', { name: 'Field 1' });
      await box(field, 'Name').fill('X-Key');
      await box(field, 'Prefix').fill('');
      await act(dialog, 'Next').click();
      await expect(dialog.getByText('Label is required.')).toBeVisible();
      await box(field, 'Label').fill('API key');
      await act(dialog, 'Next').click();
      await expect(dialog.getByRole('radio', { name: 'Only me' })).toBeChecked();
      await act(dialog, 'Create').click();

      await dialog.getByLabel('API key', { exact: true }).fill('s3cret');
      await act(dialog, 'Connect').click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByText('Connected.', { exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Acme tools', exact: true })).toBeVisible();
      expect(created).toEqual([
        {
          name: 'acme_tools',
          display_name: 'Acme tools',
          description: '',
          category: 'other',
          type: BY_ADDRESS_TYPE.id,
          definition: { url: SERVER_URL },
          credential: {
            kind: 'form',
            fields: [{ name: 'X-Key', label: 'API key', secret: true, required: true, prefix: '' }],
          },
        },
      ]);
      expect(started).toEqual([
        { connector_id: 'acme_tools', way: 'credentials', fields: { x_key: 's3cret' } },
      ]);
    });

    test("takes its sign-in from the server, a taken name said at its field, and is everyone's", async ({
      page,
    }) => {
      const connectors: unknown[] = [];
      await stubScene(page, { connectors, types: [BY_ADDRESS_TYPE] });
      const taken = 'acme_tools is taken by connector acme_tools';
      await serveWrite(page, 'POST', (path) => path === CONNECTORS_PATH, {
        status: 409,
        error: taken,
      });
      const dialog = await openServerStep(page, SIGN_IN_FOUND);
      await expect(dialog.getByText('Sign-in found at https://login.acme.example')).toBeVisible();
      await expect(dialog.getByRole('radio', { name: 'Sign in (OAuth)' })).toBeChecked();
      await expect(
        dialog.getByText('People sign in at https://login.acme.example. Automatic registration'),
      ).toBeVisible();
      await act(dialog, 'Next').click();
      await dialog.getByRole('radio', { name: 'Everyone in this deployment' }).click();
      await act(dialog, 'Create').click();
      await expect(dialog.getByText(taken)).toBeVisible();

      const made = { ...MADE, name: 'acme_tools_two' };
      const created = await capture(page, 'POST', CONNECTORS_PATH, made, () => {
        connectors.push(made);
      });
      await box(dialog, 'Name').fill('acme_tools_two');
      await act(dialog, 'Next').click();
      await act(dialog, 'Create').click();
      await act(dialog, 'Skip for now').click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByText('Tools: acme_tools_two__…')).toBeVisible();
      expect(created).toEqual([
        {
          name: 'acme_tools_two',
          display_name: 'Acme tools',
          description: '',
          category: 'other',
          type: BY_ADDRESS_TYPE.id,
          definition: { url: SERVER_URL },
          credential: { kind: 'oauth' },
          with: '*',
        },
      ]);
    });

    test('is edited from its row, the connections the change ends confirmed', async ({ page }) => {
      const made = { ...MADE, ...CUSTOM_CONNECTOR_DETAIL, others_connected: 2 };
      await stubScene(page, {
        connectors: [made],
        connections: [record({ connector_id: 'acme_tools', way: 'credentials', kind: 'form' })],
        types: [BY_ADDRESS_TYPE],
      });
      const moved = 'https://mcp.example.com/next';
      await capture(page, 'POST', `${CONNECTORS_PATH}/discover`, {
        sign_in: null,
        name_hint: 'mcp.example.com',
      });
      const sent = await capture(page, 'PUT', PATH, { connector: MADE, revoked_connections: 3 });
      await page.goto('/connectors');
      await page.getByRole('button', { name: 'Actions for Acme tools' }).click();
      await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Edit Acme tools' });
      await expect(box(dialog, 'URL')).toHaveValue(SERVER_URL);
      await box(dialog, 'URL').fill(moved);
      await act(dialog, 'Save').click();
      const confirm = page.getByRole('dialog', { name: 'Save Acme tools?' });
      await expect(
        confirm.getByText(
          'This changes the server 3 accounts were made for (2 of other people). They are revoked, and their owners connect again.',
        ),
      ).toBeVisible();
      expect(sent).toEqual([]);
      await act(confirm, 'Save and revoke').click();
      await expect(page.getByText('Saved. Revoked 3 accounts.')).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(sent).toEqual([{ definition: { url: moved } }]);
    });

    test('takes from its row the client nobody can sign in without', async ({ page }) => {
      const made = {
        ...MADE,
        ...CUSTOM_CONNECTOR_DETAIL,
        ways: ONE_WAY_CONNECTOR.ways,
        client_credentials: 'not set',
        credential: {
          kind: 'oauth',
          issuer: 'https://login.acme.example',
          resource: SERVER_URL,
          scopes: [],
          registration_published: false,
          client_document_accepted: false,
          client: null,
        },
      };
      await stubScene(page, { connectors: [made], types: [BY_ADDRESS_TYPE] });
      const sent = await capture(page, 'PUT', PATH, {
        connector: { ...MADE, ways: made.ways, client_credentials: 'set' },
        revoked_connections: 0,
      });
      await page.goto('/connectors');
      await expect(
        page.getByText('You set client credentials before anyone can sign in.'),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Set them… for Acme tools' }).click();
      const dialog = page.getByRole('dialog', { name: 'Edit Acme tools' });
      await box(dialog, 'Client ID').fill('the-id');
      await dialog.getByLabel('Client secret').fill('s3cret');
      await act(dialog, 'Save').click();
      await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
      expect(sent).toEqual([
        {
          credential: { kind: 'oauth', client: { client_id: 'the-id', client_secret: 's3cret' } },
        },
      ]);
    });
  });

  test.describe('the connect page', () => {
    const LINK = `${CONNECTOR_ROUTE}?connect=1&ask=ask-9`;
    const lines: [string, Partial<Record<keyof typeof NO_ASK, string>>, string][] = [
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

    /** Connect through the page's dialog, once it opened. */
    async function connect(page: Page): Promise<void> {
      await page.goto(LINK);
      await sendToken(page.getByRole('dialog', { name: 'Connect Acme files' }), 'k', 'Connect');
    }

    for (const [name, ask, line] of lines) {
      test(`ends in its line for ${name}`, async ({ page }) => {
        await stubScene(page, {});
        const answer = flowAnswer({ ask: 'ask-9', ...ask });
        const sent = await capture(page, 'POST', `${CONNECTIONS_PATH}/start`, answer);
        await connect(page);
        await expect(page.getByText(line)).toBeVisible();
        expect(sent).toEqual([
          { connector_id: 'acme_files', way: 'token', fields: { token: 'k' }, ask: 'ask-9' },
        ]);
        await expect(page).not.toHaveURL(/ask=/);
      });
    }

    test("asks the person's word where the session's question needs it", async ({ page }) => {
      await stubScene(page, {});
      const text = 'This session uses the shared account now. Use yours?';
      await capture(
        page,
        'POST',
        `${CONNECTIONS_PATH}/start`,
        flowAnswer({ ask: 'ask-9', ask_confirm: text }),
      );
      const confirmed = await capture(
        page,
        'POST',
        `${CONNECTIONS_PATH}/conn-1/confirm-ask`,
        flowAnswer({ ask: 'ask-9' }),
      );
      await connect(page);
      const notice = page.getByRole('alert').filter({
        hasText: `Connected. Your session's question needs your word: ${text}`,
      });
      await expect(notice).toBeVisible();
      await act(notice, 'Confirm').click();
      await expect(page.getByText('Connected. Your session continues.')).toBeVisible();
      expect(confirmed).toEqual([{ ask: 'ask-9' }]);
    });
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
          json: {
            data: {
              flow_id: 'flow-1',
              authorize_url: `${origin}/e2e-oauth-authorize?state=state-1`,
            },
          },
        });
      });
      await page.route('**/e2e-oauth-authorize*', async (route) => {
        await route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><title>authorize</title>',
        });
      });
      await page.goto('/connectors/acme_mail');
      await act(yours(page), 'Connect').click();
      await act(page.getByRole('dialog', { name: 'Connect Acme mail' }), 'Continue').click();
      await page.waitForURL('**/e2e-oauth-authorize**');
      const stashed = await page.evaluate(() =>
        window.sessionStorage.getItem('tai:oauth:redirect-return'),
      );
      expect(JSON.parse(stashed ?? 'null')).toEqual({
        path: '/connectors?connector=acme_mail',
        state: 'state-1',
        flow: { connector: 'acme_mail', ask: null, pendingAct: null },
      });
    });

    test('a sign-in no page awaits is completed by the Connectors screen, with its line', async ({
      page,
    }) => {
      await stubScene(page, {});
      await capture(page, 'POST', `${CONNECTIONS_PATH}/oauth/complete`, {
        kind: 'success',
        connection_id: 'conn-1',
        return_url: '/',
        ...NO_ASK,
        ask: 'ask-9',
        ask_held: 'Pick the number to bind',
      });
      // No opener and no stash: the callback page forwards the result to this screen.
      await page.goto('/oauth-callback.html?code=code-1&state=state-1');
      await page.waitForURL('**/connectors**');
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
            {
              key: 'token',
              name: 'X-Token',
              label: 'Token',
              required: true,
              secret: true,
              prefix: '',
            },
          ],
          issuer: null,
          automatic_client: null,
        },
      ],
      client_credentials: null,
    };
    const MADE = record({
      connection_id: 'mail-1',
      connector_id: 'acme_mail',
      way: 'token',
      kind: 'form',
    });

    /** Install the listing, `connector` listed from then on; its dialog past the install. */
    async function install(
      page: Page,
      connector: unknown,
      connections: readonly unknown[] = [],
    ): Promise<Locator> {
      const connectors: unknown[] = [];
      await stubScene(page, { connectors, connections });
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
        connectors.push(connector);
        await route.fulfill({
          json: { data: installReceipt('acme/mail') },
        });
      });
      await page.goto('/connectors');
      await page.getByRole('button', { name: 'Install and connect Acme mail' }).click();
      const dialog = page.getByRole('dialog', { name: 'Install and connect Acme mail' });
      await dialog.getByRole('button', { name: /^Install/ }).click();
      return dialog;
    }

    const steps = (dialog: Locator): Locator =>
      dialog.getByRole('navigation', { name: 'Install and connect steps' }).getByRole('listitem');
    const NOBODY = 'No one can sign in until an administrator sets client credentials.';

    test("installs, asks who uses it with the replacement's line, connects and shares", async ({
      page,
    }) => {
      const started = await capture(page, 'POST', `${CONNECTIONS_PATH}/start`, {
        ...MADE,
        ...NO_ASK,
      });
      const shared = await capture(page, 'POST', `${CONNECTIONS_PATH}/mail-1/share`, {
        name: 'mail-1',
        shared_with: '*',
        visibility: 'shared',
        replaced_connection_id: 'theirs',
      });
      const dialog = await install(page, FORM_MAIL, [{ ...THEIRS, connector_id: 'acme_mail' }]);
      await expect(dialog.getByText(REPLACE_LINE)).toBeVisible();
      await expect(steps(dialog)).toContainText(['Install', 'Who uses it', 'Connect']);
      await dialog
        .getByRole('radio', { name: 'Everyone in this deployment (shared fallback)' })
        .click();
      await dialog.getByRole('button', { name: 'Continue' }).click();
      await expect(
        dialog.getByText(
          "This connection becomes the deployment's shared fallback: runs of people who have no connection of their own use it.",
        ),
      ).toBeVisible();
      await dialog.getByLabel('Token', { exact: true }).fill('secret');
      await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
      await expect.poll(() => started.length).toBe(1);
      expect(started[0]).toEqual({
        connector_id: 'acme_mail',
        way: 'token',
        fields: { token: 'secret' },
      });
      await expect.poll(() => shared.length).toBe(1);
      expect(shared[0]).toEqual({ with: '*' });
      await expect(page.getByText('Connected.', { exact: true })).toBeVisible();
    });

    test('asks for the client credentials nobody can sign in without, then who uses it', async ({
      page,
    }) => {
      const sent = await capture(page, 'PUT', `${CONNECTORS_PATH}/acme_mail/vendor-app`, {
        client_id: 'the-id',
        issuer: 'https://login.acme.example',
        secret_set: true,
        token_endpoint_auth_method: null,
      });
      const dialog = await install(page, ONE_WAY_CONNECTOR);
      await expect(dialog.getByText(NOBODY)).toBeVisible();
      await expect(steps(dialog)).toContainText([
        'Install',
        'Client credentials',
        'Who uses it',
        'Connect',
      ]);
      await dialog.getByLabel('Client ID').fill('the-id');
      await dialog.getByLabel('Client secret').fill('s3cret');
      await act(dialog, 'Save').click();
      await expect(dialog.getByRole('radio', { name: 'Only me' })).toBeChecked();
      expect(sent).toEqual([
        { client_id: 'the-id', client_secret: 's3cret', issuer: 'https://login.acme.example' },
      ]);
      await act(dialog, 'Continue').click();
      await expect(
        dialog.getByText('You will sign in at https://login.acme.example in a new window.'),
      ).toBeVisible();
      await expect(act(dialog, 'Install only')).toBeVisible();
    });

    test('left at the client credentials by Install only, lists the connector with who sets them', async ({
      page,
    }) => {
      const dialog = await install(page, ONE_WAY_CONNECTOR);
      await expect(dialog.getByText(NOBODY)).toBeVisible();
      await act(dialog, 'Install only').click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Acme mail', exact: true })).toBeVisible();
      await expect(
        page.getByText('An administrator sets client credentials before anyone can sign in.'),
      ).toBeVisible();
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

    test("a kind's sign-in connector says so on the list, and who sets its client", async ({
      page,
    }) => {
      await stubScene(page, { connectors: [TWO_WAY_CONNECTOR], kinds: [KIND] });
      await page.goto('/connectors');
      const row = page.getByRole('row').filter({ hasText: 'Acme files' });
      await expect(
        row.getByText(
          'Your sign-in for sessions of acme-agent. Each session runs the agent as you.',
        ),
      ).toBeVisible();
      await expect(
        row.getByText('An administrator sets client credentials before anyone can sign in.'),
      ).toBeVisible();
      await expect(row.getByRole('button', { name: /^Set them/ })).toHaveCount(0);
      await row.getByRole('button', { name: 'Sign in to Acme files' }).click();
      await expect(page.getByRole('dialog', { name: 'Sign in to Acme files' })).toBeVisible();
    });

    test("a kind's sign-in connector signs in through the chooser, each way's values kept", async ({
      page,
    }) => {
      await stubScene(page, { kinds: [KIND] });
      const sent = await capture(page, 'POST', `${CONNECTIONS_PATH}/start`, flowAnswer());
      await page.goto(CONNECTOR_ROUTE);
      await act(yours(page), 'Sign in').click();
      const dialog = page.getByRole('dialog', { name: 'Sign in to Acme files' });
      const chooser = dialog.getByRole('radiogroup', { name: 'How do you want to sign in?' });
      await expect(chooser.getByRole('radio', { name: 'Sign in with Acme' })).toBeChecked();
      await expect(act(dialog, 'Continue')).toBeVisible();
      await chooser.getByRole('radio', { name: 'Access token' }).click();
      await token(dialog).fill('s3cret');
      await chooser.getByRole('radio', { name: 'Sign in with Acme' }).click();
      await expect(token(dialog)).toHaveCount(0);
      await chooser.getByRole('radio', { name: 'Access token' }).click();
      await expect(token(dialog)).toHaveValue('s3cret');
      await act(dialog, 'Sign in').click();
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
      await page.goto('/connectors/acme_mail');
      await act(yours(page), 'Sign in').click();
      const dialog = page.getByRole('dialog', { name: 'Sign in to Acme mail' });
      await expect(act(dialog, 'Continue')).toBeVisible();
      await expect(dialog.getByRole('radiogroup')).toHaveCount(0);
    });

    test("signing in again preselects the record's way and reconnects", async ({ page }) => {
      await stubScene(page, {
        connections: [record({ way: 'token', kind: 'form', state: 'expired' })],
        kinds: [KIND],
      });
      const sent = await capture(
        page,
        'POST',
        `${CONNECTIONS_PATH}/conn-1/reconnect`,
        flowAnswer(),
      );
      await page.goto(CONNECTOR_ROUTE);
      await expect(
        page.getByText('Sign-in expired. Sign in again to keep your sessions running.'),
      ).toBeVisible();
      await act(connectionOf(page), 'Sign in again').click();
      const dialog = page.getByRole('dialog', { name: 'Sign in again to Acme files' });
      const chooser = dialog.getByRole('radiogroup', { name: 'How do you want to sign in?' });
      await expect(chooser.getByRole('radio', { name: 'Access token' })).toBeChecked();
      await token(dialog).fill('fresh');
      await act(dialog, 'Sign in').click();
      await expect.poll(() => sent).toEqual([{ way: 'token', fields: { token: 'fresh' } }]);
    });

    test('signing out confirms in its words and deletes the connection', async ({ page }) => {
      await stubScene(page, { connections: [record()], kinds: [KIND] });
      const deleted = await capture(page, 'DELETE', `${CONNECTIONS_PATH}/conn-1`, {
        connection_id: 'conn-1',
        vendor_revocation: 'revoked',
        vendor_status: 200,
      });
      await page.goto(CONNECTOR_ROUTE);
      await expect(page.getByText('Signed in as alice@acme.example')).toBeVisible();
      await act(connectionOf(page), 'Sign out').click();
      const dialog = page.getByRole('dialog', { name: 'Sign out of Acme files?' });
      await expect(
        dialog.getByText(
          'This removes your sign-in and revokes its grant at the vendor where the vendor allows it.',
        ),
      ).toBeVisible();
      await act(dialog, 'Sign out').click();
      await expect(dialog).toHaveCount(0);
      expect(deleted).toHaveLength(1);
    });
  });
});
