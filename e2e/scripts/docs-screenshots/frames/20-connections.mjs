/**
 * The Connectors screen: a forced scene of connectors and connections, since the demo installs no
 * connector.
 *
 * - connections — the screen: the filters over the connectors' table (the caller's connected one,
 *   one whose own connection lapsed beside another administrator's shared one, and a custom one not
 *   connected yet), and the Install and connect card with a listing that ships a connector.
 * - connections-sharing — the same scene's table while a row's share with everyone is in flight,
 *   its actions button reading "Sharing…".
 * - connections-unsharing — the same scene's table while the owner's unshare is in flight, its
 *   row's actions button reading "Unsharing…".
 * - code-tool-type — the "Add custom connector" dialog's first step, the code tool's type picked.
 * - code-tool-server — its second step filled: the module, a package, a connector and a variable
 *   the code uses, the sandbox profile it runs in and the key its calls run as.
 * - code-tool-refused — its third step after a create of a module that does not load (a forced
 *   refusal).
 * - code-tool-connect — its last step, over the code tool a forced create made.
 * - code-tool — the page of that code tool, connected and shared with everyone.
 */
/** @import { Page, Route } from '@playwright/test' */
/** @import { Frame } from '../../docs-screenshots.mjs' */
import { fitPage, WAIT_TIMEOUT } from '../shared/capture-target.mjs';
import { fitInDialogBody, pickRouteOption } from '../shared/form-acts.mjs';
import { stubSessionFields } from '../shared/framed-session.mjs';
import { answerGet, holdPostForPageLife, liveData, stubGet } from '../shared/route-stubs.mjs';

/**
 * Where a connector of the scene comes from.
 *
 * @typedef {{ kind: 'marketplace', item: string, plugin: string }} MarketplaceSource
 * @typedef {{ kind: 'custom', type: string, owner: string, owner_display_name: string } &
 *   Record<string, unknown>} CustomSource
 */

/** @typedef {ReturnType<typeof sceneConnector>} SceneConnector */
/** @typedef {ReturnType<typeof sceneConnection>} SceneConnection */

/** A way of a scene connector that signs in at the service. */
const SIGN_IN_WAY = {
  id: 'oauth',
  label: 'Sign in with Acme',
  kind: 'oauth',
  fields: [],
  issuer: 'https://login.acme.example',
  automatic_client: 'none',
};

/** A way of a scene connector that takes one secret token. */
const TOKEN_WAY = {
  id: 'token',
  label: 'Access token',
  kind: 'form',
  fields: [
    { key: 'token', name: 'X-Token', label: 'Token', required: true, secret: true, prefix: '' },
  ],
  issuer: null,
  automatic_client: null,
};

/**
 * A connector of the scene, with one server of its own name: an installed plugin's unless
 * `overrides` says otherwise.
 *
 * @template {MarketplaceSource | CustomSource} Source
 * @param {string} id
 * @param {string} displayName
 * @param {{ description: string, source: Source } & Record<string, unknown>} overrides
 */
function sceneConnector(id, displayName, overrides) {
  return {
    id,
    name: id,
    display_name: displayName,
    icon_url: null,
    category: 'tools',
    cardinality: 'one',
    noun: { one: 'account', many: 'accounts' },
    ways: [SIGN_IN_WAY],
    client_credentials: 'set',
    sub_services: [
      {
        id: 'default',
        title: id,
        display_name: displayName,
        description: '',
        scopes: [],
        launch: { type: 'stdio', url: null },
      },
    ],
    details_labels: [],
    connection_settings_schema: null,
    exclude_tools: null,
    others_connected: null,
    ...overrides,
  };
}

const CONNECTIONS_SCENE_CONNECTORS = [
  sceneConnector('acme_files', 'Acme files', {
    description: 'Read and write files in an Acme workspace.',
    source: { kind: 'marketplace', item: 'acme-files', plugin: 'acme/files' },
    ways: [SIGN_IN_WAY, TOKEN_WAY],
  }),
  sceneConnector('acme_calendar', 'Acme calendar', {
    description: 'Read and create events in an Acme calendar.',
    source: { kind: 'marketplace', item: 'acme-calendar', plugin: 'acme/calendar' },
  }),
  sceneConnector('acme_wiki', 'Acme wiki', {
    description: 'Search the pages of an Acme wiki.',
    source: {
      kind: 'custom',
      type: 'mcp-url',
      owner: 'alice',
      owner_display_name: 'Alice',
      visibility: 'shared',
      shared_with: '*',
      enabled: true,
      mine: true,
      sandbox_profile: null,
      runs_as: null,
      session_ttl_seconds: null,
    },
    ways: [TOKEN_WAY],
    client_credentials: null,
  }),
];

const WORD_COUNT = `def word_count(text: str) -> dict[str, int]:
    """Count the words of a text.

    Args:
        text: The text to count.
    """
    return {"words": len(text.split())}
`;

/**
 * The types a custom connector is of as the live skeleton declares them, each offered: the demo's
 * sandbox may offer no command server.
 *
 * @param {Route} route
 */
async function offeredTypes(route) {
  /** @type {{ types: object[] }} */
  const { types } = await liveData(route, '/api/connectors');
  return types.map((type) => ({ ...type, unavailable_reason: null }));
}

/** The scene's uninstalled marketplace listing: a descriptor-only server shipping a connector. */
const CONNECTIONS_SCENE_LISTING = {
  ref: 'acme/notes',
  namespace: 'acme',
  name: 'notes',
  display_name: 'Acme notes',
  icon_url: null,
  package: null,
  description: 'Read and write notes in an Acme notebook.',
  categories: ['tools'],
  tags: ['notes'],
  trust_tier: 'community',
  pricing: 'free',
  premium: false,
  latest_version: '1.0.0',
  downloads: 64,
  updated_at: '2026-08-01T00:00:00.000Z',
  kinds: [{ kind: 'mcp-server', count: 1, names: ['acme-notes'] }],
  groups: [],
  connectors: [{ item: 'acme-notes', connector: 'acme_notes' }],
};

/**
 * A connection record of the scene.
 *
 * @param {string} id
 * @param {{ owner?: string, visibility?: string, state?: string } &
 *   Record<string, unknown>} overrides
 */
function sceneConnection(id, overrides) {
  return {
    connection_id: id,
    connector_id: 'acme_files',
    connector_display_name: 'Acme files',
    owner: 'alice',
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
    account_identity: 'alice@example.com',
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

const CONNECTIONS_SCENE_CONNECTIONS = [
  sceneConnection('conn-files', { way: 'token', kind: 'form' }),
  sceneConnection('conn-calendar-replaced', {
    connector_id: 'acme_calendar',
    connector_display_name: 'Acme calendar',
    state: 'revoked',
    state_text: "replaced by Bob's shared connection on 2026-08-02",
    holds_slot: false,
  }),
  sceneConnection('conn-calendar-shared', {
    connector_id: 'acme_calendar',
    connector_display_name: 'Acme calendar',
    owner: 'bob',
    owner_display_name: 'Bob',
    visibility: 'shared',
    account_identity: 'bob@example.com',
  }),
];

/**
 * Stub the scene's connectors, its uninstalled listing and its connections, read by the person
 * `userId`, signed in: a key shares nothing with everyone. `added` stand beside the scene's own.
 *
 * @param {Page} page
 * @param {string} userId
 * @param {string} displayName
 * @param {{ connectors: SceneConnector[], connections: SceneConnection[] }} [added]
 */
async function stubConnectionsScene(
  page,
  userId,
  displayName,
  added = { connectors: [], connections: [] },
) {
  await answerGet(page, '/api/connectors', async (route) => ({
    connectors: [...CONNECTIONS_SCENE_CONNECTORS, ...added.connectors].map((connector) =>
      connector.source.kind === 'custom'
        ? {
            ...connector,
            source: { ...connector.source, mine: connector.source.owner === userId },
          }
        : connector,
    ),
    categories: [{ id: 'tools', display_name: 'Tools', sort_order: 1 }],
    types: await offeredTypes(route),
    redirect_uris: [],
  }));
  await stubGet(page, '/api/marketplace/search', {
    listings: [CONNECTIONS_SCENE_LISTING],
    total: 1,
    page: 1,
    page_size: 100,
  });
  const connections = [...CONNECTIONS_SCENE_CONNECTIONS, ...added.connections].filter(
    ({ owner, visibility }) => owner === userId || visibility === 'shared',
  );
  await stubGet(page, '/api/connections', {
    items: connections,
    total: connections.length,
    unhealthy: connections.filter(({ state }) => state !== 'connected').length,
  });
  await stubSessionFields(page, {
    user_id: userId,
    owner_user_id: null,
    principal: { user_id: userId, display_name: displayName, kind: 'human' },
  });
}

/**
 * The connectors' table.
 *
 * @param {Page} page
 */
const connectorsTable = (page) => page.getByRole('table', { name: 'Connectors' });

/**
 * Pick `item` from `connector`'s row's actions, then wait for the row's button to read `word`
 * while its write is held in flight.
 *
 * @param {Page} page
 * @param {string} connector
 * @param {string} item
 * @param {string} word
 */
async function makeHeldRowWrite(page, connector, item, word) {
  const table = connectorsTable(page);
  await table.getByRole('button', { name: `Actions for ${connector}` }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
  await table
    .getByRole('button', { name: word })
    .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
  await page.mouse.move(0, 0);
}

/** The module of the scene's code tool: a function of its text alone, and one that uses all it is
 * given. */
const CODE_TOOL_MODULE = `import httpx
from tai42_code_tool import call, connections, variables


${WORD_COUNT}

def file_word_count(path: str) -> dict[str, int]:
    """Count the words of a file and note the count.

    Args:
        path: The file's path in Acme files.
    """
    answer = httpx.get(
        f"https://files.acme.example/{path}",
        headers={
            "X-Api-Key": variables["ACME_API_KEY"],
            "X-Token": connections["acme_files"].fields["token"],
        },
    )
    count = word_count(answer.raise_for_status().text)
    call("add_note", text=f"{path}: {count['words']} words")
    return count
`;

/** Alice's code tool, shared with everyone, as the server answers its create. */
const CODE_TOOL = sceneConnector('word_count_3f9a1c20', 'Word count', {
  name: 'word_count',
  description: 'Count the words of a text or a file.',
  source: {
    kind: 'custom',
    type: 'code-python',
    owner: 'alice',
    owner_display_name: 'Alice',
    visibility: 'shared',
    shared_with: '*',
    enabled: true,
    mine: true,
    sandbox_profile: 'web-tools',
    runs_as: 'alice-tools',
    session_ttl_seconds: null,
  },
  noun: { one: 'connection', many: 'connections' },
  ways: [
    {
      id: 'connect',
      label: 'Connect',
      kind: 'none',
      fields: [],
      issuer: null,
      automatic_client: null,
    },
  ],
  client_credentials: null,
  sub_services: [
    {
      id: 'default',
      title: 'word_count_3f9a1c20',
      display_name: 'Word count',
      description: '',
      scopes: [],
      launch: { type: 'sandbox', url: null },
    },
  ],
  exclude_tools: [],
  others_connected: 0,
});

/** What a type's lines hold in the place of the connector's owner. */
const OWNER_PLACE = '<owner display name>';

/** What the code tool's page reads beside the connector itself, less its type's `lines`. */
const CODE_TOOL_DETAIL = {
  ...CODE_TOOL,
  tools: ['word_count', 'file_word_count'].map((name) => ({
    sub_service: 'default',
    name,
    served_name: `word_count__${name}`,
    offered: true,
    skipped: null,
  })),
  definition: {
    code: CODE_TOOL_MODULE,
    packages: ['httpx==0.28.1'],
    connections: [{ id: 'acme_files', display_name: 'Acme files', owner_display_name: null }],
    variables: [{ name: 'ACME_API_KEY', secret: true, owner_display_name: 'Alice' }],
  },
  credential: { kind: 'none', client: null },
};

/**
 * The detail of the code tool: its type's lines, as the live skeleton declares them, name Alice.
 *
 * @param {Route} route
 */
async function codeToolDetail(route) {
  /** @type {{ types: { id: string, lines: { about: string, connect: string } }[] }} */
  const { types } = await liveData(route, '/api/connectors');
  const type = types.find(({ id }) => id === CODE_TOOL.source.type);
  if (type === undefined) {
    throw new Error(`GET /api/connectors declares no type ${CODE_TOOL.source.type}`);
  }
  const { lines } = type;
  const named = (/** @type {string} */ line) =>
    line.replaceAll(OWNER_PLACE, CODE_TOOL.source.owner_display_name);
  return {
    ...CODE_TOOL_DETAIL,
    lines: { about: named(lines.about), connect: named(lines.connect) },
  };
}

/** Alice's connection of her code tool, which takes no credential. */
const CODE_TOOL_CONNECTION = sceneConnection('conn-word-count', {
  connector_id: CODE_TOOL.id,
  connector_display_name: CODE_TOOL.display_name,
  way: 'connect',
  kind: 'none',
  account_identity: null,
});

/** What Alice's record of a kind her code tool picks from says of whose it is. */
const ALICES_OWN = {
  owner: 'alice',
  visibility: 'private',
  shared_with: null,
  enabled: true,
  created_at: '2026-08-01T00:00:00.000Z',
  updated_at: '2026-08-01T00:00:00.000Z',
  transferred_at: null,
  transferred_by: null,
};

/**
 * Stub the scene for Alice, with the variables, the sandbox profile and the key her code tool
 * picks from.
 *
 * @param {Page} page
 */
async function stubCodeToolDialog(page) {
  await stubConnectionsScene(page, 'alice', 'Alice');
  await stubGet(page, '/api/variables', {
    items: [
      { name: 'ACME_API_KEY', secret: true, value: null },
      { name: 'REPORT_REGION', secret: false, value: 'eu-west-1' },
    ].map((variable) => ({
      ...ALICES_OWN,
      ...variable,
      owner_display_name: 'Alice',
      has_value: true,
    })),
  });
  await stubGet(page, '/api/sandbox/profiles', {
    items: [
      {
        ...ALICES_OWN,
        name: 'web-tools',
        description: 'Tools that call services on the web',
        network: 'egress',
        cpu: 1,
        memory_mb: 1024,
        disk_class: null,
        idle_seconds: 600,
      },
    ],
  });
  await stubGet(page, '/api/auth/tokens-payload', [
    {
      user_id: 'alice-tools',
      description: 'The calls of my tools',
      scopes: null,
      condition: null,
      policy_data: { owner_user_id: 'alice' },
      principal: { user_id: 'alice', display_name: 'Alice', kind: 'human' },
      orphaned: false,
    },
  ]);
}

/**
 * Answer the create of a connector with `answer`; other methods fall through to the scene.
 *
 * @param {Page} page
 * @param {Parameters<Route['fulfill']>[0]} answer
 */
async function answerCreate(page, answer) {
  await page.route(
    (url) => url.pathname === '/api/connectors',
    async (route) => {
      if (route.request().method() !== 'POST') {
        await route.fallback();
        return;
      }
      await route.fulfill(answer);
    },
  );
}

/**
 * The dialog that adds a custom connector.
 *
 * @param {Page} page
 */
const addConnectorDialog = (page) => page.getByRole('dialog', { name: 'Add custom connector' });

/**
 * Open the dialog that adds a custom connector and pick the code tool's type.
 *
 * @param {Page} page
 */
async function pickCodeToolType(page) {
  await page.getByRole('button', { name: 'Add custom connector' }).click();
  const dialog = addConnectorDialog(page);
  await dialog.getByRole('radio', { name: 'Code tool (Python)' }).click();
  await page.mouse.move(0, 0);
  return dialog;
}

/**
 * Go on to the dialog's second step and fill it with the scene's code tool, its module `code`.
 *
 * @param {Page} page
 * @param {string} code
 */
async function fillCodeTool(page, code) {
  const dialog = await pickCodeToolType(page);
  await dialog.getByRole('button', { name: 'Next' }).click();
  const field = (/** @type {string} */ name) => dialog.getByRole('textbox', { name, exact: true });
  await field('Code').fill(code);
  await field('Packages (optional)').fill('httpx==0.28.1');
  await dialog.getByRole('checkbox', { name: 'Acme files' }).click();
  await dialog.getByRole('checkbox', { name: 'ACME_API_KEY' }).click();
  await pickRouteOption(page, dialog, 'Sandbox profile', /^web-tools /);
  await field('Display name').fill(CODE_TOOL.display_name);
  await field('Description (optional)').fill(CODE_TOOL.description);
  await pickRouteOption(page, dialog, 'Category', 'Tools');
  await pickRouteOption(page, dialog, 'Runs as', /^alice-tools /);
  await page.mouse.move(0, 0);
  return dialog;
}

/**
 * Fill the dialog with a code tool of the module `code`, share it with everyone and create it.
 *
 * @param {Page} page
 * @param {string} code
 */
async function createCodeTool(page, code) {
  const dialog = await fillCodeTool(page, code);
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('radio', { name: 'Everyone in this deployment' }).click();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await page.mouse.move(0, 0);
  return dialog;
}

/** @type {Frame[]} */
export const AUTHED_FRAMES = [
  {
    // Alice's screen: Acme files is connected, her Acme calendar connection gave way to Bob's
    // shared one, and her own custom connector is not connected yet, so each row offers another
    // first act. The shared account, the three acts and the listing's button are the settled
    // signals.
    name: 'connections',
    path: '/connectors',
    wait: 'role=table[name="Connectors"]',
    setup: (page) => stubConnectionsScene(page, 'alice', 'Alice'),
    action: async (page) => {
      const table = connectorsTable(page);
      for (const settled of [
        table.getByText('Shared · bob@example.com'),
        table.getByRole('link', { name: 'Manage: Acme files' }),
        table.getByRole('button', { name: 'Reconnect Acme calendar' }),
        table.getByRole('button', { name: 'Connect Acme wiki' }),
        page.getByRole('button', { name: 'Install and connect Acme notes' }),
      ]) {
        await settled.waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      }
    },
  },
  {
    // The table while Alice's share of her connection is in flight: the share is held
    // unanswered, and her row's actions button reads "Sharing…".
    name: 'connections-sharing',
    path: '/connectors',
    wait: 'role=table[name="Connectors"]',
    setup: async (page) => {
      await stubConnectionsScene(page, 'alice', 'Alice');
      await holdPostForPageLife(page, '/api/connections/conn-files/share');
    },
    action: (page) => makeHeldRowWrite(page, 'Acme files', 'Share with everyone', 'Sharing…'),
    frame: connectorsTable,
  },
  {
    // The table while Bob, who owns the shared connection, takes it back: the unshare is held
    // unanswered, and his row's actions button reads "Unsharing…".
    name: 'connections-unsharing',
    path: '/connectors',
    wait: 'role=table[name="Connectors"]',
    setup: async (page) => {
      await stubConnectionsScene(page, 'bob', 'Bob');
      await holdPostForPageLife(page, '/api/connections/conn-calendar-shared/unshare');
    },
    action: (page) => makeHeldRowWrite(page, 'Acme calendar', 'Unshare', 'Unsharing…'),
    frame: connectorsTable,
  },
  {
    // The dialog's first step: a card per type, the code tool's picked.
    name: 'code-tool-type',
    path: '/connectors',
    wait: 'role=table[name="Connectors"]',
    setup: stubCodeToolDialog,
    action: async (page) => {
      const dialog = await pickCodeToolType(page);
      await dialog
        .getByRole('radio', { name: 'Code tool (Python)', checked: true })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: addConnectorDialog,
  },
  {
    // The dialog's second step, whole and filled; the viewport grows to hold it.
    name: 'code-tool-server',
    path: '/connectors',
    wait: 'role=table[name="Connectors"]',
    setup: stubCodeToolDialog,
    action: async (page) => {
      const dialog = await fillCodeTool(page, CODE_TOOL_MODULE);
      await fitInDialogBody(
        page,
        dialog.getByRole('heading', { name: 'Add custom connector' }),
        dialog.getByRole('button', { name: 'Next' }),
      );
    },
    frame: addConnectorDialog,
  },
  {
    // The dialog's third step after a create the server refused: the module misses a colon, so
    // its server did not start, and the cause it gave stands over the buttons.
    name: 'code-tool-refused',
    path: '/connectors',
    wait: 'role=table[name="Connectors"]',
    setup: async (page) => {
      await stubCodeToolDialog(page);
      await answerCreate(page, {
        status: 400,
        json: {
          error: "Word count did not start: SyntaxError: expected ':' (tool.py, line 5)",
        },
      });
    },
    action: async (page) => {
      const dialog = await createCodeTool(page, CODE_TOOL_MODULE.replace('int]:', 'int]'));
      await dialog
        .getByRole('alert')
        .getByText('SyntaxError')
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: addConnectorDialog,
  },
  {
    // The dialog's last step: the code tool is there, and connecting it asks for nothing. The
    // connect is not pressed.
    name: 'code-tool-connect',
    path: '/connectors',
    wait: 'role=table[name="Connectors"]',
    setup: async (page) => {
      await stubCodeToolDialog(page);
      await answerCreate(page, { status: 201, json: { data: CODE_TOOL } });
    },
    action: async (page) => {
      const dialog = await createCodeTool(page, CODE_TOOL_MODULE);
      await dialog
        .getByRole('button', { name: 'Skip for now' })
        .waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
    },
    frame: addConnectorDialog,
  },
  {
    // The code tool's page, whole, as its owner reads it: her connection, the tools under their
    // served names, and what the tool is made of.
    name: 'code-tool',
    path: `/connectors?connector=${CODE_TOOL.id}`,
    wait: 'text=word_count__file_word_count',
    setup: async (page) => {
      await stubConnectionsScene(page, 'alice', 'Alice', {
        connectors: [CODE_TOOL],
        connections: [CODE_TOOL_CONNECTION],
      });
      await answerGet(page, `/api/connectors/${CODE_TOOL.id}`, codeToolDetail);
      await stubGet(
        page,
        `/api/connections/${CODE_TOOL_CONNECTION.connection_id}`,
        CODE_TOOL_CONNECTION,
      );
    },
    action: async (page) => {
      // The definition is drawn once the types are read, the connection once the connections are.
      for (const settled of [
        page.getByText("Calls read these as Alice's values."),
        page.getByText('Connected', { exact: true }).first(),
      ]) {
        await settled.waitFor({ state: 'visible', timeout: WAIT_TIMEOUT });
      }
      await fitPage(page);
    },
  },
];

/** @type {Frame[]} */
export const PUBLIC_FRAMES = [];
