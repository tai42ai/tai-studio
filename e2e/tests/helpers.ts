/**
 * Shared helpers for the live suites. The suites drive the Studio SERVED BY
 * THE SKELETON (the boot recipe) — real login, real server-injected import map,
 * real plugin bundles.
 */
import { type APIResponse, expect, type Locator, type Page } from '@playwright/test';

import { STUDIO_API_KEY } from '../playwright.config';
import { actingAsSession, stubRead, stubSession } from './session-stubs';

/** The login key: the target's key on a `TAI_E2E_TARGET` run, else the seeded test-only
 * key (matches boot.sh's default). Resolved once in the config so every path agrees. */
export const API_KEY = STUDIO_API_KEY;

/** The `user_id` behind {@link API_KEY}. */
export const EXECUTION_KEY_ID = process.env.STUDIO_USER_ID ?? 'studio-e2e';

/** The page of {@link TWO_WAY_CONNECTOR}, which {@link serveConnector} serves. */
export const CONNECTOR_ROUTE = '/connectors/acme_files';

/**
 * Every authed feature route the shell mounts, in nav order: the Dashboard row, each
 * section's pages, one connector's page under the list it is reached from, the Doors
 * group's registry pages. Login has no shell.
 */
export const FEATURE_ROUTES = [
  '/observability',
  '/tools',
  '/agents',
  '/sessions',
  '/presets',
  '/variables',
  '/my-things',
  '/connectors',
  CONNECTOR_ROUTE,
  '/doors',
  '/conversations',
  '/scheduling',
  '/served-endpoints',
  '/hooks',
  '/interactions',
  '/notifications',
  '/states',
  '/members',
  '/settings',
  '/storage',
  '/marketplace',
  '/manifest',
  '/system',
] as const;

/** The document's horizontal overflow in CSS px (<= 0 means it does not scroll
 * sideways). `clientWidth` already excludes the vertical scrollbar, so a page
 * that only scrolls DOWN reports 0 here. */
export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
}

/** Raise unless `res` is a 2xx, naming the step `what`, the status and the body. */
export async function ok(res: APIResponse, what: string): Promise<void> {
  if (!res.ok()) throw new Error(`${what} failed (${String(res.status())}): ${await res.text()}`);
}

/** Accept a delete that succeeded or found nothing (404); raise on anything else, as {@link ok}. */
export async function gone(res: APIResponse, what: string): Promise<void> {
  if (res.status() === 404) return;
  await ok(res, what);
}

/** The sessionStorage key `useAuth` reads/writes for the "remember" opt-in. */
const SESSION_KEY = 'tai-studio.apiKey';

/**
 * Pre-seed the credential into sessionStorage BEFORE any page script runs, so the
 * shell's `AuthProvider` boots authenticated and survives full-page navigations
 * (each `page.goto` is a real reload — an in-memory-only token would be lost). Used
 * by the suites that are not specifically exercising the login UI.
 */
export async function seedCredential(page: Page, key: string = API_KEY): Promise<void> {
  await page.addInitScript(
    ([storageKey, value]) => {
      window.sessionStorage.setItem(storageKey, value);
    },
    [SESSION_KEY, key] as const,
  );
}

/** Log in through the real credential screen (paste key + remember + submit). */
export async function loginViaUi(page: Page, key: string = API_KEY): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('API key').fill(key);
  // "Remember on this device" persists to sessionStorage so later navigations in
  // this tab stay authenticated.
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Sign in' }).click();
  // No explicit returnTo, so the login default is `/` and the landing route lands
  // the full-access session on the Dashboard.
  await page.waitForURL('**/observability');
}

/** Escape a value for literal use inside a `RegExp`. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Pick an execution key in `scope`'s picker. The portalled listbox matches at page
 * level; the id is escaped and boundary-anchored — a bare prefix fails strict mode.
 */
export async function pickExecutionKey(
  page: Page,
  scope: Locator,
  keyId: string = EXECUTION_KEY_ID,
): Promise<void> {
  await scope.getByRole('combobox', { name: 'Runs as' }).click();
  await page.getByRole('option', { name: new RegExp(`^${escapeRegExp(keyId)}(?:\\s|$)`) }).click();
}

/**
 * Choose `tool` in the Tool picker inside `scope`: type `search` (the raw name unless
 * given) into the picker's search, then take the option that reads the raw name bare
 * or as the `Display (raw)` suffix. The portalled listbox matches at page level.
 */
export async function pickTool(
  page: Page,
  scope: Locator,
  tool: string,
  search: string = tool,
): Promise<void> {
  await scope.getByRole('combobox', { name: 'Tool', exact: true }).click();
  await page.getByRole('combobox', { name: 'Search tools' }).fill(search);
  await page.getByRole('option', { name: new RegExp(`(^|\\()${escapeRegExp(tool)}\\)?$`) }).click();
}

/** The loud plugin/registry error card is an `alert` role carrying this copy. */
export async function expectPluginErrorCard(page: Page, contains: RegExp): Promise<void> {
  const alert = page.getByRole('alert').filter({ hasText: contains });
  await expect(alert).toBeVisible();
}

/**
 * Open the tools list's row for `name`, paging the explorer forward until it is on
 * screen. The explorer paginates CLIENT-SIDE (24 entries per page by default) and
 * this boot projects well over a page of tools. Paging is local state — never a
 * route change or a reload — so a just-registered plugin panel stays in module
 * state.
 */
export async function openToolRow(page: Page, name: string): Promise<void> {
  const link = page.getByRole('link', { name: `Open tool ${name}`, exact: true });
  const pager = page.getByRole('navigation', { name: 'Tools pagination' });
  const next = pager.getByRole('button', { name: 'Next page' });
  const previous = pager.getByRole('button', { name: 'Previous page' });
  // The pager renders for any non-empty list, so this also gates on the list itself
  // having painted.
  await expect(next, 'the tools explorer never painted a non-empty list').toBeVisible();
  // Late tag and folder reads can refile entries after the first paint, shifting rows
  // across pages, so a sweep that ended without the target is rewound and repeated once.
  for (let sweep = 0; sweep < 2; sweep += 1) {
    if (sweep > 0) {
      while ((await previous.getAttribute('aria-disabled')) !== 'true') await previous.click();
    }
    for (;;) {
      if ((await link.count()) > 0) {
        await link.click();
        return;
      }
      // The last page marks Next `aria-disabled` rather than dropping it from the tab
      // order, and its click handler is inert there — so that attribute is the bound.
      if ((await next.getAttribute('aria-disabled')) === 'true') break;
      await next.click();
    }
  }
  throw new Error(`no "Open tool ${name}" row on any page of the tools explorer`);
}

/**
 * Page the authed pending door (`GET /api/interactions`) in the browser and resolve
 * the `interaction_id` of the pending question whose text equals `question`.
 * Matching on a UNIQUE question makes this robust. Polls until the question appears
 * (the asking tool run may still be in flight) or a deadline. Runs in-page so it
 * uses the same-origin credential path the app uses.
 */
export async function findInteractionId(
  page: Page,
  question: string,
  key: string = API_KEY,
): Promise<string> {
  const id = await page.evaluate(
    async ({ apiKey, target }) => {
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        let cursor: string | null = null;
        for (let pages = 0; pages < 100; pages += 1) {
          const query = new URLSearchParams({ page_size: '50' });
          if (cursor !== null) query.set('cursor', cursor);
          const res = await fetch(`/api/interactions?${query.toString()}`, {
            headers: { 'x-api-key': apiKey, accept: 'application/json' },
          });
          if (!res.ok) return null;
          const body = (await res.json()) as {
            data?: { items?: unknown; next_cursor?: unknown };
          };
          const items = Array.isArray(body.data?.items) ? body.data.items : [];
          for (const item of items) {
            const obj = item as { question?: unknown; interaction_id?: unknown };
            if (obj.question === target && typeof obj.interaction_id === 'string') {
              return obj.interaction_id;
            }
          }
          if (typeof body.data?.next_cursor !== 'string') break;
          cursor = body.data.next_cursor;
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return null;
    },
    { apiKey: key, target: question },
  );
  if (id === null) throw new Error(`no pending interaction found for question: ${question}`);
  return id;
}

/** Answer a pending interaction through the real authed /answer door. */
export async function answerInteraction(
  page: Page,
  interactionId: string,
  answer: unknown,
  key: string = API_KEY,
): Promise<void> {
  const res = await page.request.post(`/api/interactions/${interactionId}/answer`, {
    headers: { 'x-api-key': key, 'content-type': 'application/json' },
    data: { answer },
  });
  expect(res.status()).toBe(200);
}

/** One of `owner`'s presets, as `GET /api/presets` lists it. */
export function presetRecord(name: string, owner: string): Record<string, unknown> {
  return {
    name,
    owner,
    shared_with: null,
    enabled: true,
    base_tool: 'studio_demo_echo',
    description: 'Echoes a fixed message.',
    active_version: 1,
    state_binding: null,
    conflicted: false,
    conflicted_reason: null,
    displaced_from: null,
    extensions: [],
    input_schema: null,
    input_map: null,
    output_schema: null,
    output_map: null,
    used_by: [],
    uses: [],
  };
}

/** The preset the held-delete frame shows, the route that holds it, and its owner. */
const HELD_PRESET = 'relay-echo';
const HELD_ROUTE = 'chat-line';
const HELD_PRESET_OWNER = 'p-e2e';

/**
 * Open the owner's delete confirm for a preset a conversation route still holds, its
 * holder list drawn. The session acts as the preset's owner from here on; the preset
 * list, its detail and its delete-holder read are served here, so the frame needs no
 * seeded preset and writes nothing; every other read falls through to the live skeleton.
 */
export async function openHeldPresetDelete(page: Page): Promise<Locator> {
  const record = presetRecord(HELD_PRESET, HELD_PRESET_OWNER);
  const served: Record<string, unknown> = {
    '/api/presets': [record],
    [`/api/presets/${HELD_PRESET}`]: { ...record, fixed_kwargs: {} },
    [`/api/presets/${HELD_PRESET}/referees`]: {
      action: 'delete',
      holders: [
        {
          kind: 'conversation route',
          tag: 'conversations',
          name: HELD_ROUTE,
          locator: {},
          summary: `conversation route '${HELD_ROUTE}'`,
        },
      ],
    },
  };
  await page.route(
    (url) => Object.hasOwn(served, url.pathname),
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      const pathname = new URL(route.request().url()).pathname;
      await route.fulfill({ json: { data: served[pathname] } });
    },
  );
  await stubSession(page, actingAsSession(HELD_PRESET_OWNER));
  await page.goto(`/presets?preset=${HELD_PRESET}`);
  await page.getByRole('button', { name: `Delete preset ${HELD_PRESET}` }).click();
  const dialog = page.getByRole('dialog', { name: `Delete preset — ${HELD_PRESET}` });
  await expect(
    dialog.getByRole('link', { name: `conversation route '${HELD_ROUTE}'` }),
  ).toBeVisible();
  return dialog;
}

/** A `one` connector of two ways — an OAuth sign-in and a form of one secret token. */
export const TWO_WAY_CONNECTOR = {
  id: 'acme_files',
  name: 'acme_files',
  display_name: 'Acme files',
  description: 'Read and write files in an Acme workspace.',
  icon_url: null,
  category: 'tools',
  source: { kind: 'marketplace', item: 'acme-files', plugin: 'acme/files' },
  cardinality: 'one',
  noun: { one: 'account', many: 'accounts' },
  ways: [
    {
      id: 'oauth',
      label: 'Sign in with Acme',
      kind: 'oauth',
      fields: [],
      issuer: 'https://login.acme.example',
      automatic_client: 'none',
    },
    {
      id: 'token',
      label: 'Access token',
      kind: 'form',
      fields: [
        { key: 'token', name: 'X-Token', label: 'Token', required: true, secret: true, prefix: '' },
      ],
      issuer: null,
      automatic_client: null,
    },
  ],
  sub_services: [
    {
      id: 'default',
      title: 'acme_files',
      display_name: 'Files',
      description: '',
      scopes: [],
      launch: { type: 'stdio', url: null },
    },
  ],
  client_credentials: 'not set',
  details_labels: [],
  connection_settings_schema: null,
  exclude_tools: null,
  others_connected: null,
};

/** The tools of {@link TWO_WAY_CONNECTOR}: one offered, one left out. */
export const CONNECTOR_TOOLS = [
  {
    name: 'find',
    served_name: 'acme_files__find',
    sub_service: 'default',
    offered: true,
    skipped: null,
  },
  {
    name: 'erase',
    served_name: 'acme_files__erase',
    sub_service: 'default',
    offered: false,
    skipped: null,
  },
];

/** Where a sign-in returns to. */
export const REDIRECT_URI = 'https://studio.example.com/oauth-callback.html';

/** What a sign-in needs whose service registers no client by itself, with none set. */
export const NO_CLIENT_DISCOVERY = {
  authorization_servers: ['https://login.acme.example'],
  automatic_client: 'none',
  client_set: false,
  redirect_uris: [REDIRECT_URI],
};

/** `owner`'s connection of {@link TWO_WAY_CONNECTOR}: a private one holding its slot. */
export function connectionRecord(owner: string, overrides: Record<string, unknown> = {}) {
  return {
    connection_id: 'conn-1',
    connector_id: 'acme_files',
    connector_display_name: 'Acme files',
    owner,
    owner_display_name: 'Alice',
    way: 'oauth',
    kind: 'oauth',
    visibility: 'private',
    shared_with: null,
    unavailable: null,
    state: 'connected',
    state_text: null,
    holds_slot: true,
    vendor_revocation: null,
    account_identity: 'alice@acme.example',
    enabled_sub_services: ['default'],
    granted_scopes: [],
    scopes_wanted: [],
    unreachable_sub_services: [],
    details: {},
    settings: {},
    values: {},
    grant: null,
    access_token_expires_at: null,
    credential_written_at: '2026-08-01T00:00:00.000Z',
    created_at: '2026-08-01T00:00:00.000Z',
    ...overrides,
  };
}

/**
 * Serve {@link TWO_WAY_CONNECTOR} as the one connector in the caller's reach, with no connection
 * of it: the list, its own page and what its sign-in needs. Nothing is installed or written;
 * every other read falls through to the live skeleton.
 */
export async function serveConnector(page: Page): Promise<void> {
  await stubRead(page, '/api/connectors', {
    data: { connectors: [TWO_WAY_CONNECTOR], categories: [], types: [], redirect_uris: [] },
  });
  await stubRead(page, '/api/connectors/acme_files', {
    data: { ...TWO_WAY_CONNECTOR, tools: CONNECTOR_TOOLS },
  });
  await stubRead(page, '/api/connectors/acme_files/vendor-app/discovery', {
    data: NO_CLIENT_DISCOVERY,
  });
  await stubRead(page, '/api/connections', { data: { items: [], total: 0, unhealthy: 0 } });
}

/**
 * Open the connect dialog of {@link TWO_WAY_CONNECTOR} from its connect link: the ways'
 * chooser above the chosen way's body.
 */
export async function openConnectDialog(page: Page): Promise<Locator> {
  await serveConnector(page);
  await page.goto(`${CONNECTOR_ROUTE}?connect=1`);
  const dialog = page.getByRole('dialog', { name: 'Connect Acme files' });
  await expect(
    dialog.getByRole('radiogroup', { name: 'How do you want to connect?' }),
  ).toBeVisible();
  return dialog;
}

/** Open the Settings page's Sandbox profiles tab, its table drawn over the live skeleton's list. */
export async function openSandboxProfiles(page: Page): Promise<void> {
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Sandbox profiles', exact: true }).click();
  await expect(page.getByRole('rowheader', { name: 'default', exact: true })).toBeVisible();
}

/** Open the dialog that adds a sandbox profile from its tab, every field drawn. */
export async function openSandboxProfileDialog(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Add profile…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a sandbox profile' });
  await expect(dialog.getByRole('combobox', { name: 'Network' })).toBeEnabled();
  return dialog;
}

/**
 * Open the dialog that adds a variable, its fields drawn. The page's own button comes before
 * the one an empty list repeats.
 */
export async function openVariableDialog(page: Page): Promise<Locator> {
  await page.goto('/variables');
  await page.getByRole('button', { name: 'Add variable…', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Value' })).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: 'Secret' })).toBeVisible();
  return dialog;
}

/**
 * Open the conversation route create dialog with every binding field drawn: the target
 * kind set to Agent and the door to Channel, so the agent and channel pickers, the
 * address field and the execution key show. The lists are the live skeleton's.
 */
export async function openRouteDialog(page: Page): Promise<Locator> {
  await page.goto('/conversations');
  await page.getByRole('button', { name: 'Create route' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create route' });
  for (const [name, option] of [
    ['Target kind', 'Agent'],
    ['Door', 'Channel'],
  ] as const) {
    await dialog.getByRole('combobox', { name, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  }
  await expect(dialog.getByRole('combobox', { name: 'Channel', exact: true })).toBeVisible();
  return dialog;
}
