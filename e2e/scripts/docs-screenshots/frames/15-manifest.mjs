/**
 * The Manifest screen: the docs-demo manifest itself, with its non-empty `user_tools` and its
 * extensions. The entries that use a connector are forced.
 *
 * - manifest — the manifest document, its "MCP servers" block and its Extensions section
 *   (non-empty `user_tools`, the loaded `ask_external`, the manifest's extension settings), the
 *   viewport grown down to that section's end.
 * - manifest-managed-entries — the "MCP servers" block's Configuration card over two entries
 *   that use a connector (`GET /api/manifest/preserved`, the connectors, the installed listing
 *   and the env refs, forced: the demo installs no connector): one an install wrote, read-only
 *   with its env checklist, and one written by hand, editable.
 */
/** @import { Page } from '@playwright/test' */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { VIEWPORT, WAIT_TIMEOUT } from '../shared/capture-target.mjs';
import { stubGet } from '../shared/route-stubs.mjs';

/** The manifest MCP section the frame shows: an mcp-server item's entry and a hand-written one,
 * both using one connector. */
const MANAGED_MANIFEST = {
  mcp: [
    {
      title: 'relay',
      config: { command: 'relay-server', env: { RELAY_REGION: '!ENV ${RELAY_REGION}' } },
      managed: { connector_id: 'tracker-oauth' },
    },
    {
      title: 'archive',
      config: { type: 'http', url: 'https://mcp.example.com/files' },
      managed: { connector_id: 'tracker-oauth' },
    },
  ],
  user_tools: [],
  extension_settings: {
    extensions_modules: [],
    backend_module: null,
    tools: [],
    mcp: [],
    api_tools: {},
  },
};

/** The connector both entries use. */
const TRACKER = {
  id: 'tracker-oauth',
  name: 'tracker-oauth',
  display_name: 'Tracker',
  description: 'Issues and their comments.',
  icon_url: null,
  category: 'dev',
  source: { kind: 'marketplace', item: 'tracker', plugin: 'acme/tracker' },
  cardinality: 'one',
  noun: { one: 'account', many: 'accounts' },
  ways: [],
  client_credentials: null,
  sub_services: [],
  details_labels: [],
  connection_settings_schema: null,
  exclude_tools: null,
  others_connected: null,
};

/**
 * One installed-listing row of `ref` holding `items`.
 *
 * @param {string} ref
 * @param {{ kind: string, name: string }[]} items
 */
function installedListingRow(ref, items) {
  return {
    ref,
    version: '1.0.0',
    source: 'marketplace',
    delivery: 'package',
    installed_at: '2026-01-01T00:00:00Z',
    items,
    route_mounts: {},
    compat: { status: 'compatible', reason: null },
    latest: null,
    update_available: false,
    missing_upstream: false,
    incompatible_newer: null,
  };
}

/**
 * The "MCP servers" block's Configuration card, which holds the config editor's entries.
 *
 * @param {Page} page
 */
function managedEntriesCard(page) {
  return page
    .getByRole('region', { name: 'MCP servers' })
    .locator('.tai-card')
    .filter({ has: page.getByRole('heading', { name: 'Configuration', level: 3 }) });
}

/**
 * Serve the config editor's two entries, the connector they use, the install that wrote the
 * first, and its env ref.
 *
 * @param {Page} page
 */
async function stubManagedEntries(page) {
  await stubGet(page, '/api/manifest/preserved', MANAGED_MANIFEST);
  await stubGet(page, '/api/connectors', {
    connectors: [TRACKER],
    categories: [{ id: 'dev', display_name: 'Developer tools', sort_order: 1 }],
    types: [],
    redirect_uris: [],
  });
  await stubGet(page, '/api/marketplace/installed', {
    installed: [installedListingRow('acme/relay-mcp', [{ kind: 'mcp-server', name: 'relay' }])],
  });
  await stubGet(page, '/api/manifest/mcp-env-refs', [
    {
      var: 'RELAY_REGION',
      pointer: '/mcp/0/config/env/RELAY_REGION',
      has_default: false,
      set: false,
    },
  ]);
}

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  // A non-empty `user_tools` renders the manifest JSON tree with that key; the "MCP
  // servers" block holds the mounted servers, the config editor and the connectors' servers,
  // each empty in the demo; the Extensions section lists the loaded `ask_external` and the
  // manifest's extension settings. The page is taller than the viewport, which grows to that
  // section's end once every read above it has landed.
  {
    name: 'manifest',
    path: '/manifest',
    wait: 'text=user_tools',
    action: async (page) => {
      const servers = page.getByRole('region', { name: 'MCP servers' });
      for (const empty of [
        'No MCP servers are bound',
        'No MCP servers configured',
        'No connector servers',
      ]) {
        await servers.getByText(empty).waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      }
      const section = page.getByRole('region', { name: 'Extensions' });
      await section.getByText('Loaded extensions').waitFor({ state: 'visible', timeout: 8000 });
      await section.getByText('ask_external').first().waitFor({ state: 'visible', timeout: 8000 });
      await section
        .getByRole('heading', { name: 'In the manifest' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      const end = await section.evaluate(
        (el) => el.getBoundingClientRect().bottom + globalThis.scrollY,
      );
      await page.setViewportSize({
        width: VIEWPORT.width,
        height: Math.max(VIEWPORT.height, Math.ceil(end) + 48),
      });
    },
  },
  {
    // The MCP configuration over two entries that use a connector, each linking to it: one
    // naming its install, with its env checklist, and one written by hand in its form.
    // Framed as the Configuration card alone: the block's
    // Mounted servers card reads the live MCP status, where the demo mounts none of them.
    name: 'manifest-managed-entries',
    path: '/manifest',
    wait: 'text=Installed from acme/relay-mcp — uninstall to remove',
    setup: stubManagedEntries,
    action: async (page) => {
      const section = managedEntriesCard(page);
      await section
        .getByRole('link', { name: 'Tracker' })
        .nth(1)
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      await section.getByText('RELAY_REGION').waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: managedEntriesCard,
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
