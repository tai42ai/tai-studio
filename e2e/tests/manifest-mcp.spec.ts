/**
 * MCP-config dirty-edit guard on the Manifest screen, against the LIVE boot skeleton
 * with the MCP config endpoints stubbed via `page.route` so the editor renders a
 * known config; an installed entry that uses a connector rendered read-only in that editor; and
 * the servers connectors mount, each linking to its connector.
 *
 * The MCP config editor lives in the Manifest screen's "MCP servers" block; the guard
 * is the ROUTE one: an unsaved edit in the config editor must
 * confirm before a navigation tears the page down. The editor reports its dirtiness
 * (`useRegisterDirty`) to the `DirtyGuardBoundary` the section mounts, which arms the
 * shell's navigation guard — so leaving via a nav link prompts. Declining (Cancel)
 * keeps the edit; confirming (Discard changes) navigates away.
 */
import { expect, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential, serveConnector } from './helpers';
import { stubRead } from './session-stubs';

/** The dirty-guard discard prompt (the shared ConfirmDialog's body copy). */
const DISCARD_PROMPT = 'This editor has unsaved changes. Leaving now discards them.';

/** The status read of a deployment that mounts no server. */
const NO_SERVERS = { bound: {}, failed: [], health: {}, skipped: {}, custom_connectors: {} };

async function stubMcp(page: Page): Promise<void> {
  await seedCredential(page);
  // The MCP config editor seeds from the PRESERVED read (`!ENV` markers intact).
  await page.route(
    (url) => url.pathname === '/api/manifest/preserved',
    async (route) => {
      await route.fulfill({
        json: {
          data: {
            mcp: [],
            user_tools: [],
            extension_settings: {
              extensions_modules: [],
              backend_module: null,
              tools: [],
              mcp: [],
              api_tools: {},
            },
          },
        },
      });
    },
  );
  await page.route(
    (url) => url.pathname === '/api/mcp-config/schema',
    async (route) => {
      await route.fulfill({ json: { data: { type: 'object', properties: {} } } });
    },
  );
  await page.route(
    (url) => url.pathname === '/api/mcp-status',
    async (route) => {
      await route.fulfill({ json: { data: NO_SERVERS } });
    },
  );
  await page.route(
    (url) => url.pathname === '/api/extensions',
    async (route) => {
      await route.fulfill({ json: { data: [] } });
    },
  );
}

/** Open the config editor's JSON view and dirty its buffer. */
async function dirtyTheEditor(page: Page): Promise<void> {
  await page.goto('/manifest');
  await page
    .getByRole('group', { name: 'Config view' })
    .getByRole('button', { name: 'JSON' })
    .click();
  const editor = page.getByLabel('MCP config');
  await expect(editor).toBeVisible();
  await editor.fill('[{"e2eDirtyMarker":true}]');
}

test.describe('', { tag: needs() }, () => {
  test('navigating away from a dirty MCP editor prompts, and Cancel keeps the edit', async ({
    page,
  }) => {
    await stubMcp(page);
    await dirtyTheEditor(page);

    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Tools' })
      .click();

    // The guard holds the navigation behind the shared confirm; declining keeps us on
    // the Manifest screen with the edit intact.
    await expect(page.getByText(DISCARD_PROMPT)).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/\/manifest/);
    await expect(page.getByLabel('MCP config')).toHaveValue('[{"e2eDirtyMarker":true}]');
  });

  test('confirming the discard navigates away from the dirty MCP editor', async ({ page }) => {
    await stubMcp(page);
    await dirtyTheEditor(page);

    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Tools' })
      .click();

    // Confirming the discard lets the same navigation through to the Tools page.
    await expect(page.getByText(DISCARD_PROMPT)).toBeVisible();
    await page.getByRole('button', { name: 'Discard changes' }).click();
    await expect(page).toHaveURL(/\/tools/);
  });

  test('an installed MCP entry that uses a connector renders read-only in the config form', async ({
    page,
  }) => {
    await seedCredential(page);
    const manifestBody = {
      data: {
        mcp: [
          {
            title: 'acme-search',
            config: { type: 'http', url: 'https://mcp.example.com/mcp' },
            include: ['acme.search'],
            managed: { connector_id: 'acme-oauth' },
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
      },
    };
    await page.route(
      (url) => url.pathname === '/api/manifest',
      async (route) => {
        await route.fulfill({ json: manifestBody });
      },
    );
    // The MCP config editor seeds from the PRESERVED read, a distinct endpoint from
    // the resolved `/api/manifest`; the entry must be present in both.
    await page.route(
      (url) => url.pathname === '/api/manifest/preserved',
      async (route) => {
        await route.fulfill({ json: manifestBody });
      },
    );
    await page.route(
      (url) => url.pathname === '/api/mcp-config/schema',
      async (route) => {
        await route.fulfill({ json: { data: { type: 'object', properties: {} } } });
      },
    );
    // The `mcp-server` item `acme-search` wrote the entry of its name at its install.
    await page.route(
      (url) => url.pathname === '/api/marketplace/installed',
      async (route) => {
        await route.fulfill({
          json: {
            data: {
              installed: [
                {
                  ref: 'acme/acme-search',
                  version: '1.0.0',
                  source: 'marketplace',
                  delivery: 'package',
                  installed_at: '2026-08-01T00:00:00Z',
                  items: [{ kind: 'mcp-server', name: 'acme-search' }],
                  route_mounts: {},
                  compat: { status: 'compatible', reason: null },
                  latest: null,
                  update_available: false,
                  missing_upstream: false,
                  incompatible_newer: null,
                },
              ],
            },
          },
        });
      },
    );
    await page.route(
      (url) => url.pathname === '/api/mcp-status',
      async (route) => {
        await route.fulfill({ json: { data: NO_SERVERS } });
      },
    );
    await page.route(
      (url) => url.pathname === '/api/extensions',
      async (route) => {
        await route.fulfill({ json: { data: [] } });
      },
    );

    await page.goto('/manifest');

    // The entry names its install and its connector, and its Remove control is disabled — the
    // whole entry is read-only (uninstall to remove it).
    await expect(page.getByText('acme-search', { exact: true })).toBeVisible();
    await expect(page.getByText('Uses connector acme-oauth')).toBeVisible();
    await expect(
      page.getByRole('note').filter({
        hasText: 'Installed from acme/acme-search — uninstall to remove',
      }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove server 1' })).toBeDisabled();
  });

  test('a server a connector mounts stands beside the config entries, its tools picked there', async ({
    page,
  }) => {
    await stubMcp(page);
    await serveConnector(page);
    await stubRead(page, '/api/mcp-status', {
      data: { ...NO_SERVERS, bound: { acme_files: ['find'] } },
    });
    await stubRead(page, '/api/mcp-status/acme_files/advertised-tools', {
      data: {
        title: 'acme_files',
        display_name: 'Acme files',
        owner_display_name: null,
        tools: ['find', 'erase'].map((name) => ({
          name,
          title: null,
          description: null,
          bound: name === 'find',
          selected: name === 'find',
          unbound_reason: null,
        })),
        include: ['find'],
        exclude: [],
        unadvertised: [],
      },
    });
    await page.goto('/manifest');

    const card = page.getByRole('group', { name: /^Connector Acme files/ });
    await expect(card.getByText('acme_files', { exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Remove find' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Save tools' })).toBeDisabled();
    await card.getByRole('link', { name: 'Connector Acme files' }).click();
    await expect(page).toHaveURL(/\/connectors\?connector=acme_files$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Acme files' })).toBeVisible();
  });

  test('the block says where a server of one person or a team is added', async ({ page }) => {
    await stubMcp(page);
    await stubRead(page, '/api/connectors', {
      data: { connectors: [], categories: [], types: [], redirect_uris: [] },
    });
    await page.goto('/manifest');
    const block = page.getByRole('region', { name: 'MCP servers' });
    await expect(block.getByText('No connector servers')).toBeVisible();
    await expect(block.getByRole('link', { name: 'custom connector' })).toHaveAttribute(
      'href',
      '/connectors',
    );
  });
});
