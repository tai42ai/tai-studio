/**
 * What the suites serve for a connector a person adds: the receipt of a plugin's install, and
 * the custom connector a member makes by its server's address, with the type it is made of.
 * Neither is seedable: an install and a custom connector's save both reach their server over
 * the network.
 */
import { expect, type Page } from '@playwright/test';

import { connectionRecord, REDIRECT_URI, TWO_WAY_CONNECTOR } from './helpers';
import { actingAsSession, serveWrite, stubRead, stubSession } from './session-stubs';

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

/** The categories a connector is grouped under. */
export const CATEGORIES = [
  { id: 'tools', display_name: 'Tools', sort_order: 1 },
  { id: 'mail', display_name: 'Mail', sort_order: 2 },
  { id: 'other', display_name: 'Other', sort_order: 3 },
];

/** The address of the server a {@link customConnector} is made of. */
export const SERVER_URL = 'https://mcp.example.com/mcp';

/** What the look-up of {@link SERVER_URL} answers where the server publishes a sign-in. */
export const SIGN_IN_FOUND = {
  sign_in: {
    issuer: 'https://login.acme.example',
    resource: SERVER_URL,
    scopes: [],
    automatic_client: 'dynamic',
  },
  name_hint: 'Acme tools',
};

/** The type of a connector made by its server's address. */
export const BY_ADDRESS_TYPE = {
  id: 'mcp-url',
  label: 'MCP server by URL',
  description: 'A server you reach over https. Sign in, a key, or no credential.',
  launch: 'http',
  session: 'connection',
  runs_as: 'none',
  lines: { about: null, connect: null },
  listing: 'connect',
  definition: [
    {
      field: 'url',
      label: 'URL',
      kind: 'url',
      language: null,
      required: true,
      help: "The server's MCP endpoint.",
      example: null,
      ends_connections: true,
      starts: false,
    },
  ],
  credential: {
    kinds: ['none', 'oauth', 'form'],
    field_name: '^[A-Za-z][A-Za-z0-9-]*$',
    prefix: true,
  },
  unavailable_reason: null,
};

/** A connector of {@link BY_ADDRESS_TYPE} that `owner` made and reads as theirs, of one key each person enters. */
export function customConnector(owner: string) {
  return {
    id: 'acme_tools',
    name: 'acme_tools',
    display_name: 'Acme tools',
    description: 'Look things up at Acme.',
    icon_url: null,
    category: 'tools',
    source: {
      kind: 'custom',
      type: BY_ADDRESS_TYPE.id,
      owner,
      owner_display_name: 'Alice',
      visibility: 'private',
      shared_with: null,
      enabled: true,
      mine: true,
      sandbox_profile: null,
      runs_as: null,
      session_ttl_seconds: null,
    },
    cardinality: 'one',
    noun: { one: 'account', many: 'accounts' },
    ways: [
      {
        id: 'credentials',
        label: 'Enter credentials',
        kind: 'form',
        fields: [
          {
            key: 'x_key',
            name: 'X-Key',
            label: 'API key',
            required: true,
            secret: true,
            prefix: '',
          },
        ],
        issuer: null,
        automatic_client: null,
      },
    ],
    sub_services: [
      {
        id: 'default',
        title: 'acme_tools',
        display_name: 'Acme tools',
        description: '',
        scopes: [],
        launch: { type: 'http', url: SERVER_URL },
      },
    ],
    client_credentials: null,
    details_labels: [],
    connection_settings_schema: null,
    exclude_tools: null as string[] | null,
    others_connected: 0,
  };
}

/** What the page of a {@link customConnector} reads beside the connector itself. */
export const CUSTOM_CONNECTOR_DETAIL = {
  definition: { url: SERVER_URL },
  credential: {
    kind: 'form',
    fields: [{ name: 'X-Key', label: 'API key', prefix: '', secret: true, required: true }],
    client: null,
  },
  lines: { about: null, connect: null },
  tools: ['find', 'erase'].map((name) => ({
    name,
    served_name: `acme_tools__${name}`,
    sub_service: 'default',
    offered: true,
    skipped: null,
  })),
};

/**
 * Walk the Connectors list with rows and the steps of its add dialog, `onView` seeing each: a
 * plugin's connector with an expired account and a shared one, a custom connector, then the type,
 * the server with its sign-in found, the server with a field to fill, and whom it is for. The
 * reads are served here and nothing is written; the session acts as the custom connector's maker
 * from here on.
 */
export async function walkAddConnector(
  page: Page,
  onView: (view: string) => Promise<void>,
): Promise<void> {
  const owner = 'e2e-maker';
  await stubSession(page, actingAsSession(owner));
  await stubRead(page, '/api/connectors', {
    data: {
      connectors: [TWO_WAY_CONNECTOR, customConnector(owner)],
      categories: CATEGORIES,
      types: [BY_ADDRESS_TYPE],
      redirect_uris: [REDIRECT_URI],
    },
  });
  const connections = [
    connectionRecord(owner, { state: 'expired' }),
    connectionRecord('someone-else', {
      connection_id: 'theirs',
      owner_display_name: 'Bob',
      visibility: 'shared',
      shared_with: '*',
      account_identity: 'bob@acme.example',
    }),
  ];
  await stubRead(page, '/api/connections', {
    data: { items: connections, total: connections.length, unhealthy: 1 },
  });
  await serveWrite(page, 'POST', (path) => path === '/api/connectors/discover', {
    data: SIGN_IN_FOUND,
  });

  await page.goto('/connectors');
  await expect(page.getByText('Shared · bob@acme.example')).toBeVisible();
  await onView('the list');

  await page.getByRole('button', { name: 'Add custom connector' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add custom connector' });
  const next = dialog.getByRole('button', { name: 'Next' });
  await expect(dialog.getByRole('radio', { name: BY_ADDRESS_TYPE.label })).toBeChecked();
  await onView('a new connector, its type');

  await next.click();
  await dialog.getByRole('textbox', { name: 'URL' }).fill(SERVER_URL);
  await dialog.getByRole('textbox', { name: 'URL' }).blur();
  await expect(dialog.getByText('Sign-in found at https://login.acme.example')).toBeVisible();
  await expect(dialog.getByText(REDIRECT_URI)).toBeVisible();
  await onView('a new connector, its server and sign-in');

  await dialog.getByRole('radio', { name: 'Fields' }).click();
  await dialog
    .getByRole('group', { name: 'Field 1' })
    .getByRole('textbox', { name: 'Label' })
    .fill('API key');
  await onView('a new connector, its server and fields');

  await next.click();
  await expect(dialog.getByRole('radio', { name: 'Only me' })).toBeChecked();
  await onView('a new connector, who can use it');
}
