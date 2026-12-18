/**
 * Route stubs of the marketplace's acts on an MCP server added by its address: the
 * look-up, the install, the installed rows, the removal and the vendor app of its
 * connector, beside the connections reads that list it. No such server is seedable: the
 * look-up reads the server's own sign-in metadata over the network.
 */
import { expect, type Locator, type Page } from '@playwright/test';

/** The address every stub here answers for. */
export const SERVER_ADDRESS = 'https://mcp.example.com/mcp';
const SERVER_ID = 'remote_files';
export const SERVER_NAME = 'Remote files';
const ISSUER = 'https://login.example.com';
const VENDOR_APP_PATH = `/api/marketplace/items/${SERVER_ID}/connectors/${SERVER_ID}/vendor-app`;

/** What the look-up answers; `automatic` is whether the server registers apps by itself. */
function discovered(automatic: boolean) {
  return {
    url: SERVER_ADDRESS,
    resource: SERVER_ADDRESS,
    resource_name: SERVER_NAME,
    issuer: ISSUER,
    authorization_servers: [ISSUER],
    registration_supported: automatic,
    automatic_client: automatic,
    scopes_supported: ['files.read', 'files.write'],
    suggested_id: SERVER_ID,
    suggested_display_name: SERVER_NAME,
    redirect_uri: null,
  };
}

const SERVER_CONNECTOR = {
  id: SERVER_ID,
  item: SERVER_ID,
  display_name: SERVER_NAME,
  description: '',
  icon_url: null,
  category: 'tools',
  cardinality: 'one',
  ways: [{ id: 'oauth', label: 'Sign in', kind: 'oauth', fields: [] }],
  sub_services: [],
};

const INSTALLED_ROW = {
  ref: SERVER_ID,
  version: '1',
  source: 'address',
  delivery: 'descriptor',
  installed_at: '2026-08-01T00:00:00Z',
  items: [{ kind: 'mcp-server', name: SERVER_ID }],
  route_mounts: {},
  compat: { status: 'compatible', reason: null },
  latest: null,
  update_available: false,
  missing_upstream: false,
  incompatible_newer: null,
};

/** The receipt of an install of `ref` whose reload is a local-only one. */
export function installReceipt(ref: string) {
  return {
    ref,
    version: '1.0.0',
    notes: [],
    advisories: [],
    routes: [],
    package: null,
    pip_output: null,
    reload: {
      span_release_error: null,
      status: 'reloaded',
      env_keys: 0,
      recycle: null,
      awaiting_respawn: [],
      roll_deferred: false,
      roll_deferred_to: null,
      fanout: { mode: 'local-only', note: 'only this worker reloaded' },
    },
  };
}

/** The bodies each write was sent, in order. */
export interface ServerWrites {
  readonly lookUps: unknown[];
  readonly installs: unknown[];
  readonly vendorApps: unknown[];
  readonly removals: unknown[];
}

/**
 * Serve the Connections screen's reads and the server's acts: its connector and its
 * installed row are listed from its install, or from the start with `added`, until its
 * removal. A test that refuses one act routes that path again, over this one.
 */
export async function serveAddedServer(
  page: Page,
  { automatic, added = false }: { readonly automatic: boolean; readonly added?: boolean },
): Promise<ServerWrites> {
  let present = added;
  const writes: ServerWrites = { lookUps: [], installs: [], vendorApps: [], removals: [] };
  const answers: Record<string, (body: () => unknown) => unknown> = {
    'GET /api/connections/connectors': () => ({
      connectors: present ? [SERVER_CONNECTOR] : [],
      categories: [],
    }),
    'GET /api/connections': () => ({ items: [], total: 0, unhealthy: 0 }),
    'GET /api/agent-kinds': () => ({ items: [], total: 0 }),
    'GET /api/marketplace/search': () => ({ listings: [], total: 0, page: 1, page_size: 100 }),
    'GET /api/marketplace/installed': () => ({ installed: present ? [INSTALLED_ROW] : [] }),
    'POST /api/marketplace/discover': (body) => {
      writes.lookUps.push(body());
      return discovered(automatic);
    },
    'POST /api/marketplace/install': (body) => {
      writes.installs.push(body());
      present = true;
      return installReceipt(SERVER_ID);
    },
    'POST /api/marketplace/uninstall': (body) => {
      writes.removals.push(body());
      present = false;
      return {
        ref: SERVER_ID,
        uninstalled: true,
        manifest_written: true,
        notes: [],
        reload: null,
      };
    },
    [`GET ${VENDOR_APP_PATH}/discovery`]: () => ({
      authorization_servers: [ISSUER],
      client_set: false,
      redirect_uri: 'https://studio.example.com/oauth-callback.html',
    }),
    [`PUT ${VENDOR_APP_PATH}`]: (body) => {
      writes.vendorApps.push(body());
      return {
        client_id: 'the-id',
        issuer: ISSUER,
        secret_set: true,
        token_endpoint_auth_method: 'client_secret_post',
      };
    },
  };
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const request = route.request();
      const answer = answers[`${request.method()} ${new URL(request.url()).pathname}`];
      if (answer === undefined) {
        await route.fallback();
        return;
      }
      await route.fulfill({ json: { data: answer(() => request.postDataJSON() as unknown) } });
    },
  );
  return writes;
}

/** Open "Add MCP server" from the screen's header, on its first step. */
export async function openAddServerDialog(page: Page): Promise<Locator> {
  await page.goto('/connections');
  await page.getByRole('button', { name: 'Add MCP server' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add MCP server' });
  await expect(dialog.getByLabel('Server address')).toBeFocused();
  return dialog;
}

/** Look {@link SERVER_ADDRESS} up in the open `dialog` with Enter, to its second step. */
export async function lookUpServer(dialog: Locator): Promise<void> {
  await dialog.getByLabel('Server address').fill(SERVER_ADDRESS);
  await dialog.getByLabel('Server address').press('Enter');
  await expect(dialog.getByLabel('Identifier')).toBeFocused();
}

/**
 * Serve the look-up alone, answering for a server that needs client credentials: every
 * other read stays the live skeleton's, for a walk that goes on to other screens.
 */
export async function serveLookUp(page: Page): Promise<void> {
  await page.route('**/api/marketplace/discover', async (route) => {
    await route.fulfill({ json: { data: discovered(false) } });
  });
}
