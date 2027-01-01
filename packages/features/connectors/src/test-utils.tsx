/**
 * Test harness for the Connectors screen. `renderWithProviders` wraps the UI in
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
  ConnectorDetail,
  ConnectorView,
  ConnectorWayView,
  ListedConnector,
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
import { connectionView, connectorView, refusalReaders } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { RenderResult } from '@testing-library/react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { expect, vi } from 'vitest';

import { OAUTH_MESSAGE_TYPE } from './oauth-callback';
import type { CustomConnector } from './services';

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
 * no agent kind, nothing installed, no listing); a connector's own read answers a plugin's,
 * by its id, a connection's own the caller's, its sign-in registers a client by itself, and the caller may share with everyone; a caller
 * overrides any of them.
 */
export function makeClient(overrides: Partial<ApiClient>): ApiClient {
  const quietDefaults: Partial<ApiClient> = {
    ...refusalReaders,
    listConnectors: vi
      .fn()
      .mockResolvedValue({ connectors: [], categories: [], types: [], redirect_uris: [] }),
    listConnections: vi.fn().mockResolvedValue({ items: [], total: 0, unhealthy: 0 }),
    getConnector: vi.fn((id: string) => Promise.resolve(connectorDetail({ id }))),
    getConnection: vi.fn().mockResolvedValue(connection()),
    getVendorAppDiscovery: vi.fn().mockResolvedValue({
      authorization_servers: ['https://login.acme.example'],
      automatic_client: 'document',
      client_set: false,
      redirect_uris: [],
    }),
    getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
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
  { path: '/api/connectors', methods: ['GET'] },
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
  extras: null,
};

/** The completion of a sign-in that made the connection `connectionId`, begun for the session's question `ask`. */
export function signedIn(connectionId: string, ask: string | null = null): OAuthCompleteResult {
  return {
    kind: 'success',
    connection_id: connectionId,
    return_url: '/',
    ask,
    ask_held: null,
    ask_closed: null,
    ask_confirm: null,
  };
}

/** Whether `later` comes after `earlier` in the document. */
export function follows(earlier: HTMLElement, later: HTMLElement): boolean {
  return (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

/** A connector's facts to set: a way's sign-in service and automatic client may stay unsaid. */
type ConnectorFacts = Partial<Omit<ConnectorView, 'ways'>> & {
  readonly ways?: readonly (Omit<ConnectorWayView, 'issuer' | 'automatic_client'> &
    Partial<Pick<ConnectorWayView, 'issuer' | 'automatic_client'>>)[];
};

export const OAUTH_WAY = {
  id: 'oauth',
  label: 'Sign in with Acme',
  kind: 'oauth' as const,
  fields: [],
};

/** A plugin's `one` connector of one `oauth` way, with two sub-services. */
export function connector({ ways = [OAUTH_WAY], ...facts }: ConnectorFacts = {}): ConnectorView {
  const launch = { type: 'stdio' as const, url: null };
  return connectorView({
    description: 'Files at Acme.',
    ways: ways.map((way) => ({
      issuer: null,
      automatic_client: way.kind === 'oauth' ? 'none' : null,
      ...way,
    })),
    sub_services: [
      {
        id: 'read',
        title: 'read',
        display_name: 'Read',
        description: '',
        scopes: ['read'],
        launch,
      },
      {
        id: 'write',
        title: 'write',
        display_name: 'Write',
        description: '',
        scopes: ['write'],
        launch,
      },
    ],
    ...facts,
  });
}

/** The detail of {@link connector}: its facts, no tool listed, and no definition. */
export function connectorDetail({
  tools = [],
  definition = null,
  credential = null,
  lines = null,
  ...facts
}: ConnectorFacts &
  Partial<
    Pick<ConnectorDetail, 'tools' | 'definition' | 'credential' | 'lines'>
  > = {}): ConnectorDetail {
  return { ...connector(facts), tools, definition, credential, lines };
}

/** A connector `u-test` made, private to them, of the type `remote`. */
export function customSource(
  overrides: Partial<CustomConnector['source']> = {},
): CustomConnector['source'] {
  return {
    kind: 'custom',
    type: 'remote',
    owner: 'u-test',
    owner_display_name: 'Alice',
    visibility: 'private',
    shared_with: null,
    enabled: true,
    mine: true,
    sandbox_profile: null,
    runs_as: null,
    session_ttl_seconds: null,
    ...overrides,
  };
}

/** A connector of two ways: an `oauth` one, then a `form` one of a secret token and a plain label. */
export function twoWayConnector(overrides: ConnectorFacts = {}): ConnectorView {
  return connector({
    ways: [
      OAUTH_WAY,
      {
        id: 'token',
        label: 'Access token',
        kind: 'form',
        fields: [
          {
            key: 'token',
            label: 'Token',
            name: 'token',
            prefix: '',
            required: true,
            secret: true,
          },
          {
            key: 'workspace',
            label: 'Workspace',
            name: 'workspace',
            prefix: '',
            required: false,
            secret: false,
          },
        ],
      },
    ],
    ...overrides,
  });
}

/** A private, connected record of `acme_files` owned by `u-test`, its `read` sub-service on. */
export function connection(overrides: Partial<ConnectionView> = {}): ConnectionView {
  return connectionView({
    enabled_sub_services: ['read'],
    granted_scopes: ['read'],
    ...overrides,
  });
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
export function connectorsAnswer(connectors: ListedConnector[]) {
  return { connectors, categories: [], types: [], redirect_uris: [] };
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

/** Presses Install in Install and connect once it takes a press: it is held until the install is previewed. */
export async function pressInstall(dialog: HTMLElement): Promise<void> {
  const install = await within(dialog).findByRole('button', { name: 'Install' });
  await waitFor(() => {
    expect(install).toBeEnabled();
  });
  fireEvent.click(install);
}

/** Closes `dialog` by the Escape key, whatever its Cancel stands for at the moment. */
export async function escapeDialog(dialog: HTMLElement): Promise<void> {
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() => {
    expect(dialog).not.toBeInTheDocument();
  });
}
