/**
 * Test harness for the sessions feature: a unit in the provider stack the shell supplies, over a
 * stub client and a `navigate` spy, and the records its reads answer.
 *
 * A write affordance gates on the caller's capability projection: a test passes a `projection`
 * to have one read, and without it the capability context stays loading and hides every write.
 */
import {
  type AgentListing,
  type AgentTemplateVersion,
  agentTemplateVersion,
  type ApiClient,
  type MeProjection,
  schemas,
} from '@tai42/api-client';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  type NavigationContextValue,
  NavigationProvider,
  ThemeProvider,
} from '@tai42/studio-sdk';
import { refusalReaders } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { type Mock, vi } from 'vitest';

/** The session key `AuthProvider` seeds from, set so `CapabilityProvider` fetches. */
const SESSION_KEY = 'tai-studio.apiKey';

export interface RenderOptions {
  /** Only the methods the unit under test calls. */
  readonly client: Partial<ApiClient>;
  readonly projection?: MeProjection;
  /** Fills the query cache before the first render, as another screen's earlier read would. */
  readonly seed?: (queryClient: QueryClient) => void;
}

export function renderWithProviders(
  ui: ReactElement,
  { client, projection, seed }: RenderOptions,
): RenderResult & { readonly navigate: Mock; readonly queryClient: QueryClient } {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  seed?.(queryClient);
  const navigate = vi.fn();
  if (projection === undefined) globalThis.sessionStorage.removeItem(SESSION_KEY);
  else globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  const apiClient = {
    ...refusalReaders,
    ...(projection === undefined ? {} : { getMe: () => Promise.resolve(projection) }),
    ...client,
  } as ApiClient;
  const navigation: NavigationContextValue = {
    navigate,
    resolvePath: (to, search) => {
      // A member that is undefined is left out, as the shell's router leaves it.
      const given = Object.entries(search ?? {}).filter(([, value]) => value !== undefined);
      const query = new URLSearchParams(Object.fromEntries(given)).toString();
      return query === '' ? `/${to}` : `/${to}?${query}`;
    },
    navigatePlugin: vi.fn(),
    resolvePluginPath: () => '/x',
  };
  const wrapper = ({ children }: { readonly children: ReactNode }): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={apiClient}>
          <CapabilityProvider>
            <ThemeProvider>
              <NavigationProvider value={navigation}>{children}</NavigationProvider>
            </ThemeProvider>
          </CapabilityProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
  return Object.assign(render(ui, { wrapper }), { navigate, queryClient });
}

/** A scoped caller's projection that reaches the sessions with `methods`. */
export function sessionsProjection(...methods: string[]): MeProjection {
  return {
    access_control_enabled: true,
    user_id: 'u-test',
    owner_user_id: null,
    principal: null,
    admin: false,
    public_resource_id: 'public',
    scopes: [],
    routes: [{ path: '/api/sessions', methods }],
    route_patterns: [],
    sub_mcp: [],
    tools: [],
    mintable: false,
  };
}

/** One of the caller's sessions, as the listing and the open answer it. */
export function makeSession(overrides: Partial<schemas.Session> = {}): schemas.Session {
  return schemas.session.parse({
    id: 'ses-1',
    agent: 'writer',
    agent_version: 3,
    built_version: null,
    closed_at: null,
    compute: 'running',
    cpu: null,
    disk_class: null,
    expires_at: '2999-01-01T00:00:00Z',
    expiry_cause: 'lifetime',
    forked_from: null,
    holder: null,
    idle_seconds: 600,
    keep_running: false,
    key: null,
    kind: 'demo',
    kind_state_until: null,
    last_files_at: null,
    last_turn_at: null,
    last_work_at: null,
    lease_until: null,
    memory_mb: null,
    network: 'internal',
    open_work: {},
    opened_at: '2026-12-01T09:00:00Z',
    origin: null,
    owner: 'u-test',
    removal_at: null,
    sandbox_profile: 'default',
    sandbox_session_id: null,
    started_builds: [],
    state: 'idle',
    ...overrides,
  });
}

/** The caller's agents, each its name or the fields that differ. */
export function agentListing(
  ...agents: readonly (Partial<AgentListing['items'][number]> & { readonly name: string })[]
): AgentListing {
  return {
    items: agents.map((agent) => ({
      kind: 'demo',
      version: 1,
      owner: 'u-test',
      visibility: 'private',
      shared_with: null,
      enabled: true,
      ...agent,
    })),
    total: agents.length,
  };
}

/** One version of an agent, as the history and the version's own read answer it. */
export function agentVersion(
  version: number,
  {
    tags = [],
    keepRunning = false,
    active = false,
  }: { tags?: string[]; keepRunning?: boolean; active?: boolean } = {},
): AgentTemplateVersion {
  return agentTemplateVersion.parse({
    version,
    body: { kind: 'demo', instructions: 'Write the notes.', keep_running: keepRunning },
    created_at: '2026-12-01T00:00:00Z',
    is_current: active,
    tags,
  });
}
