/**
 * Test harness for the Connections screen. `renderWithProviders` wraps the UI in
 * the exact provider stack the shell supplies: a retry-disabled QueryClient, the raw
 * `ApiProvider`, the auth + capability contexts, the ThemeProvider, and a
 * NavigationProvider with spy-able `navigate` / `resolvePath`.
 *
 * The reads and write controls gate on the capability projection. A test that passes
 * no projection seeds no session key, so `CapabilityProvider` stays unauthenticated
 * and every gate falls closed; `fullProjection` and `scopedProjection` build the
 * projection a test passes to open them.
 */
import type {
  AgentKind,
  ApiClient,
  ConnectionView,
  ConnectorView,
  DiscoveredServer,
  MarketplaceInstalledPlugin,
  MarketplaceInstallResult,
  MarketplacePluginDetail,
  MarketplaceSearchPage,
  MarketplaceSearchRow,
  MeProjection,
  OAuthCompleteResult,
} from '@tai42/api-client';
import type { NavigationContextValue } from '@tai42/studio-sdk';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  NavigationProvider,
  ThemeProvider,
} from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import { refusalReaders } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { RenderResult } from '@testing-library/react';
import { act, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';

import { OAUTH_MESSAGE_TYPE } from './oauth';

export interface RenderOptions {
  readonly client: ApiClient;
  /**
   * The caller's capability projection. Given, a session key is seeded and `getMe`
   * answers it, so the write gates resolve against it; omitted, no key is seeded and
   * every write gate stays closed.
   */
  readonly projection?: MeProjection;
}

export type RenderWithProvidersResult = RenderResult & {
  readonly nav: NavigationContextValue;
  readonly queryClient: QueryClient;
};

export function renderWithProviders(
  ui: ReactElement,
  { client, projection }: RenderOptions,
): RenderWithProvidersResult {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const nav: NavigationContextValue = {
    navigate: vi.fn(),
    resolvePath: () => '/x',
    navigatePlugin: vi.fn(),
    resolvePluginPath: () => '/x',
  };
  // Without a projection no session key is seeded, so `CapabilityProvider` stays
  // unauthenticated and never fetches `getMe`: every write gate falls closed. With one,
  // the key is seeded and `getMe` answers the projection.
  let resolvedClient = client;
  if (projection === undefined) {
    globalThis.sessionStorage.removeItem('tai-studio.apiKey');
  } else {
    globalThis.sessionStorage.setItem('tai-studio.apiKey', 'sk-test');
    resolvedClient = { ...client, getMe: () => Promise.resolve(projection) };
  }
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={resolvedClient}>
          <CapabilityProvider>
            <ThemeProvider>
              <NavigationProvider value={nav}>{ui}</NavigationProvider>
            </ThemeProvider>
          </CapabilityProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { ...utils, nav, queryClient };
}

/**
 * Build a mock `ApiClient` from a partial set of methods; unused ones throw if hit.
 * The screen's reads default to QUIET empty answers (no connector, no connection,
 * no agent kind, nothing installed, no listing); a caller overrides any of them.
 */
export function makeClient(overrides: Partial<ApiClient>): ApiClient {
  const quietDefaults: Partial<ApiClient> = {
    ...refusalReaders,
    listConnectors: vi.fn().mockResolvedValue({ connectors: [], categories: [] }),
    listConnections: vi.fn().mockResolvedValue({ items: [], total: 0, unhealthy: 0 }),
    listAgentKinds: vi.fn().mockResolvedValue(kindsAnswer([])),
    listInstalledMarketplacePlugins: vi.fn().mockResolvedValue({ installed: [] }),
    searchMarketplace: vi.fn().mockResolvedValue(searchPage([])),
  };
  return { ...quietDefaults, ...overrides } as ApiClient;
}

const baseProjection: MeProjection = {
  access_control_enabled: true,
  user_id: 'u-test',
  owner_user_id: null,
  principal: { user_id: 'u-test', kind: 'human', display_name: 'Test Person' },
  admin: false,
  public_resource_id: 'public',
  scopes: [],
  routes: [],
  route_patterns: [],
  sub_mcp: [],
  tools: [],
  mintable: false,
};

/** An administrator's projection: every route is reached. */
export function fullProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return { ...baseProjection, admin: true, ...overrides };
}

/** A scoped (non-admin) projection restricted to the given routes and patterns. */
export function scopedProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return { ...baseProjection, ...overrides };
}

/** The routes of a role that only reads connections. */
export const READ_ONLY_ROUTES: MeProjection['routes'] = [
  { path: '/api/connections/connectors', methods: ['GET'] },
  { path: '/api/connections', methods: ['GET'] },
  { path: '/api/connections/{connection_id}', methods: ['GET'] },
];

/** A fake popup window matching the surface `useOAuthPopup` touches. */
export interface FakePopup {
  closed: boolean;
  close: ReturnType<typeof vi.fn>;
}

export function makeFakePopup(): FakePopup {
  return { closed: false, close: vi.fn() };
}

/** Dispatch a `message` event as the browser would, with a chosen origin + source. */
export function postMessageFrom(
  source: unknown,
  data: unknown,
  origin: string = window.location.origin,
): void {
  window.dispatchEvent(new MessageEvent('message', { data, origin, source: source as Window }));
}

/** The callback message the deployment's callback page posts for a sign-in the provider granted. */
export const trustedCallback = {
  type: OAUTH_MESSAGE_TYPE,
  code: 'the-code',
  state: 'the-state',
  error: null,
  iss: null,
};

/** The completion of a sign-in that made the connection `connectionId`. */
export function signedIn(connectionId: string): OAuthCompleteResult {
  return {
    kind: 'success',
    connection_id: connectionId,
    return_url: '/',
    ask_held: null,
    ask_closed: null,
  };
}

/** Whether `later` comes after `earlier` in the document. */
export function follows(earlier: HTMLElement, later: HTMLElement): boolean {
  return (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

/** A `one` connector of one `oauth` way, with two sub-services. */
export function connector(overrides: Partial<ConnectorView> = {}): ConnectorView {
  return {
    id: 'acme_files',
    item: 'acme-files',
    display_name: 'Acme Files',
    description: 'Files at Acme.',
    icon_url: null,
    category: 'dev',
    cardinality: 'one',
    ways: [{ id: 'oauth', label: 'Sign in with Acme', kind: 'oauth', fields: [] }],
    sub_services: [
      { id: 'read', display_name: 'Read', description: '', scopes: ['read'] },
      { id: 'write', display_name: 'Write', description: '', scopes: ['write'] },
    ],
    ...overrides,
  };
}

/** A connector of two ways: an `oauth` one, then a `form` one of a secret token and a plain label. */
export function twoWayConnector(overrides: Partial<ConnectorView> = {}): ConnectorView {
  return connector({
    ways: [
      { id: 'oauth', label: 'Sign in with Acme', kind: 'oauth', fields: [] },
      {
        id: 'token',
        label: 'Access token',
        kind: 'form',
        fields: [
          { key: 'token', label: 'Token', required: true, secret: true, target: 'header' },
          { key: 'workspace', label: 'Workspace', required: false, secret: false, target: 'env' },
        ],
      },
    ],
    ...overrides,
  });
}

/** A private, connected record of `acme_files` owned by `u-test`. */
export function connection(overrides: Partial<ConnectionView> = {}): ConnectionView {
  return {
    connection_id: 'conn-1',
    connector_id: 'acme_files',
    owner: 'u-test',
    way: 'oauth',
    kind: 'oauth',
    visibility: 'private',
    state: 'connected',
    state_text: null,
    holds_slot: true,
    vendor_revocation: null,
    account_identity: 'alice@acme.example',
    enabled_sub_services: ['read'],
    granted_scopes: ['read'],
    scopes_wanted: [],
    unreachable_sub_services: [],
    created_at: '2026-07-04T00:00:00Z',
    ...overrides,
  };
}

/**
 * Resolves once every read answered so far is delivered and rendered: the query client
 * notifies on a timer it sets after the answer, so a second turn follows the first.
 */
export async function readsDelivered(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/**
 * A server read whose every call takes `load`'s value as it is made, the first one's answer
 * held until `release`, which resolves once that answer is delivered.
 */
export function firstAnswerHeld<T>(load: () => T) {
  const held = deferred<undefined>();
  let first = true;
  const read = vi.fn((): Promise<T> => {
    const loaded = load();
    if (!first) return Promise.resolve(loaded);
    first = false;
    return held.promise.then(() => loaded);
  });
  const release = (): Promise<void> => {
    held.resolve(undefined);
    return readsDelivered();
  };
  return { read, release };
}

/** An agent kind that signs in through the connector `acme_files`. */
export function agentKind(overrides: Partial<AgentKind> = {}): AgentKind {
  return {
    name: 'acme-agent',
    description: 'An agent of Acme.',
    signin_connector: 'acme_files',
    skills_path: '.acme/skills',
    kind_settings_schema: {},
    capabilities: { custom_image: false, images: false, structured_output: false },
    ...overrides,
  };
}

/** The agent kinds read's answer. */
export function kindsAnswer(items: AgentKind[]) {
  return { items, total: items.length };
}

/** The connectors read's answer. */
export function connectorsAnswer(connectors: ConnectorView[]) {
  return { connectors, categories: [] };
}

/** The connections read's answer. */
export function connectionsAnswer(items: ConnectionView[]) {
  return {
    items,
    total: items.length,
    unhealthy: items.filter((item) => item.state !== 'connected').length,
  };
}

/** A marketplace search row whose one item ships the connector `acme_mail`. */
export function listing(overrides: Partial<MarketplaceSearchRow> = {}): MarketplaceSearchRow {
  return {
    ref: 'acme/mail',
    namespace: 'acme',
    name: 'mail',
    display_name: 'Acme Mail',
    icon_url: null,
    package: 'acme-mail',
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
    ...overrides,
  };
}

/** One search page; `total` defaults to the rows given, so there is no next page. */
export function searchPage(
  listings: MarketplaceSearchRow[],
  { page = 1, total = listings.length, pageSize = 100 } = {},
): MarketplaceSearchPage {
  return { listings, total, page, page_size: pageSize };
}

/** A listing's detail whose latest version holds `items`. */
export function listingDetail(
  items: { kind: string; name: string; connector: string | null }[],
  overrides: Partial<MarketplacePluginDetail> = {},
): MarketplacePluginDetail {
  return {
    namespace: 'acme',
    name: 'mail',
    display_name: 'Acme Mail',
    icon_url: null,
    package: 'acme-mail',
    source: 'pypi',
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
      delivery: 'package',
      items: items.map((item) => ({
        ...item,
        description: '',
        tags: [],
        group: null,
        required_env: [],
      })),
    },
    versions: [],
    ...overrides,
  };
}

/** An install receipt whose reload is a local-only one. */
export function installReceipt(): MarketplaceInstallResult {
  return {
    ref: 'acme/mail',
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

/** What the look-up of `https://mcp.example.com/mcp` answers: a server that registers apps by itself. */
export function discovered(overrides: Partial<DiscoveredServer> = {}): DiscoveredServer {
  return {
    url: 'https://mcp.example.com/mcp',
    resource: 'https://mcp.example.com/mcp',
    resource_name: 'Remote files',
    issuer: 'https://login.example.com',
    authorization_servers: ['https://login.example.com'],
    registration_supported: true,
    automatic_client: true,
    scopes_supported: ['files.read', 'files.write'],
    suggested_id: 'remote_files',
    suggested_display_name: 'Remote files',
    redirect_uri: null,
    ...overrides,
  };
}

/** The installed row of the server added by its address as `remote_files`. */
export function installedServer(
  overrides: Partial<MarketplaceInstalledPlugin> = {},
): MarketplaceInstalledPlugin {
  return {
    ref: 'remote_files',
    version: '1',
    source: 'address',
    delivery: 'descriptor',
    installed_at: '2026-07-01T00:00:00Z',
    items: [{ kind: 'mcp-server', name: 'remote_files' }],
    route_mounts: {},
    compat: { status: 'compatible', reason: null },
    latest: null,
    update_available: false,
    missing_upstream: false,
    incompatible_newer: null,
    ...overrides,
  };
}
