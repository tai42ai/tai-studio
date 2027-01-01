/**
 * Test harness for the agents feature: the shell provider stack plus a stub
 * `ApiClient`. `stubClient` defaults EVERY method the `AgentsPage` touches to a benign
 * empty response, so a test overrides only what it exercises.
 */
import type {
  AgentDefaults,
  AgentKind,
  AgentSummary,
  AgentTemplate,
  ApiClient,
  InstalledSkill,
  KindStatus,
  MeLimits,
  MeProjection,
  StoredFileRow,
} from '@tai42/api-client';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  type HandedTab,
  NavigationProvider,
  PageHeader,
  SystemKindsProvider,
  ThemeProvider,
  WriteFailure,
} from '@tai42/studio-sdk';
import { sandboxProfile } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { type Mock, vi } from 'vitest';

import { AgentsPage as Page, type AgentsPageProps } from './agents';

/** The session key `AuthProvider` seeds from, set so `CapabilityProvider` fetches. */
const SESSION_KEY = 'tai-studio.apiKey';

/** A tab another feature hands the page, each of its pieces named by `name`. */
export function handedTab(name: string, over: Partial<HandedTab> = {}): HandedTab {
  return {
    Description: () => `${name} limit line`,
    Actions: () => <button type="button">{`${name} action`}</button>,
    Content: () => <p>{`${name} content`}</p>,
    Page: ({ titleRef, refusalLine }) => (
      <>
        <PageHeader title={`${name} item`} titleRef={titleRef} />
        {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      </>
    ),
    ...over,
  };
}

const SESSIONS = handedTab('sessions');
const APPS = handedTab('apps');

/** The page as the shell mounts it, with stand-ins for the tabs a test does not hand it. */
export function AgentsPage({
  search,
  sessions = SESSIONS,
  apps = APPS,
}: Pick<AgentsPageProps, 'search'> & Partial<AgentsPageProps>): ReactNode {
  return <Page search={search} sessions={sessions} apps={apps} />;
}

export function renderWithProviders(
  ui: ReactNode,
  client: ApiClient,
  {
    projection = fullProjection(),
    systemKinds = [],
  }: { projection?: MeProjection; systemKinds?: readonly KindStatus[] } = {},
): RenderResult & { navigate: Mock } {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // Hoisted so a test can assert a route-token write (e.g. a whole-row open).
  const navigate = vi.fn();

  // The session key authenticates `AuthProvider`, so the capability and kind-status
  // providers both fetch: a total projection and an empty kind table unless the test
  // drives them.
  globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  const apiClient = {
    ...client,
    getMe: () => Promise.resolve(projection),
    getSystemKinds: () => Promise.resolve<KindStatus[]>([...systemKinds]),
  };

  function Wrapper({ children }: { children: ReactNode }): ReactNode {
    return (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ApiProvider value={apiClient}>
            <CapabilityProvider>
              <SystemKindsProvider>
                <ThemeProvider>
                  <NavigationProvider
                    value={{
                      navigate,
                      // Encode the token + search so a test can assert a link's target.
                      resolvePath: (to, search) => {
                        const qs = search
                          ? new URLSearchParams(search as Record<string, string>).toString()
                          : '';
                        return qs ? `/${to}?${qs}` : `/${to}`;
                      },
                      navigatePlugin: vi.fn(),
                      resolvePluginPath: () => '/x',
                    }}
                  >
                    {children}
                  </NavigationProvider>
                </ThemeProvider>
              </SystemKindsProvider>
            </CapabilityProvider>
          </ApiProvider>
        </AuthProvider>
      </QueryClientProvider>
    );
  }

  // Attach via Object.assign (not a spread): a spread of Testing Library's
  // mapped `BoundFunctions` query type drops those methods from the inferred
  // return, and the annotation would then not hold.
  return Object.assign(render(ui as ReactElement, { wrapper: Wrapper }), { navigate });
}

/** A total (admin) projection: every surface reachable. */
export function fullProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return { ...baseProjection, admin: true, ...overrides };
}

/** A scoped (non-admin) projection restricted to the given slice. */
export function scopedProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return { ...baseProjection, ...overrides };
}

const baseProjection: MeProjection = {
  access_control_enabled: true,
  user_id: 'u-test',
  owner_user_id: null,
  principal: null,
  admin: false,
  public_resource_id: 'public',
  scopes: [],
  routes: [],
  route_patterns: [],
  sub_mcp: [],
  tools: [],
  mintable: false,
};

/** One agent template as the list returns it. */
export function agent(overrides: Partial<AgentSummary> = {}): AgentSummary {
  return {
    name: 'faker',
    kind: 'claude-code',
    version: 1,
    owner: 'u-test',
    visibility: 'private',
    shared_with: null,
    enabled: true,
    ...overrides,
  };
}

/** The default agent file's two lines, as `GET /api/agent-defaults` serves them in these tests. */
export const DEFAULT_AGENT_FILE = 'First default line.\nSecond default line.';

export function defaults(overrides: Partial<AgentDefaults> = {}): AgentDefaults {
  return { tools: ['docs_search'], instructions: DEFAULT_AGENT_FILE, ...overrides };
}

/** One installed kind as `GET /api/agent-kinds` lists it: no settings, no custom image. */
export function kind(overrides: Partial<AgentKind> = {}): AgentKind {
  return {
    name: 'claude-code',
    description: 'A coding agent.',
    capabilities: { custom_image: false, images: false, structured_output: false },
    kind_settings_schema: {},
    skills_path: '.claude/skills',
    signin_connector: null,
    ...overrides,
  };
}

/** One template's active version as `GET /api/agents/{name}` returns it. */
export function template(overrides: Partial<AgentTemplate> = {}): AgentTemplate {
  return {
    name: 'writer',
    kind: 'claude-code',
    version: 2,
    instructions: 'Write the notes.',
    environment: { image: null, packages: null },
    skills: [],
    kind_folders: [],
    tools: null,
    retry: 'never_reached',
    sandbox_profile: null,
    keep_running: false,
    retention_seconds: null,
    kind_settings: {},
    conversions: [],
    owner: 'u-test',
    visibility: 'private',
    shared_with: null,
    enabled: true,
    transferred_at: null,
    transferred_by: null,
    ...overrides,
  };
}

/** One installed skill as `GET /api/skills` lists it. */
export function installedSkill(overrides: Partial<InstalledSkill> = {}): InstalledSkill {
  return { name: 'helper', version: '1.0.0', description: 'Helps with the notes.', ...overrides };
}

/** One of the caller's own stored files, private. */
export function storedFile(id: string): StoredFileRow {
  return {
    id,
    owner: 'u-test',
    visibility: 'private',
    shared_with: null,
    enabled: true,
    runs_as: null,
    runs_as_fingerprint: null,
    transferred_at: null,
    transferred_by: null,
  };
}

export function limits(used = 12, limit = 20): MeLimits {
  return {
    max_open_sessions: { limit: 5, used: 0 },
    max_agents: { limit, used },
    max_lifetime_seconds: 86400,
    network_reach: 'open',
    environment_reach: 'custom',
    share_with_everyone: true,
    max_publications: { limit: 20, used: 0 },
    max_apps: { limit: 5, used: 0 },
    max_publication_version_bytes: 104857600,
    publish_not_live: true,
  };
}

/** The one sandbox profile the stub client lists. */
export const SANDBOX_PROFILE = sandboxProfile({
  network: 'internal',
  cpu: 2,
  memory_mb: 512,
  idle_seconds: 600,
});

/**
 * A stub client defaulting every method the agents surface reads. Overrides are spread
 * last, so a test supplies only the methods it exercises.
 */
export function stubClient(parts: Partial<ApiClient> = {}): ApiClient {
  return {
    // What a write's failure reads of the client: no listing refusal, no roll.
    isMcpStartingError: () => false,
    isMcpNotLoadedError: () => false,
    failedReplyRoll: () => null,
    listAgents: () => Promise.resolve({ items: [], total: 0 }),
    listToolMeta: () => Promise.resolve({ folders: [], meta: [] }),
    getMyLimits: () => Promise.resolve(limits()),
    listAgentKinds: () => Promise.resolve({ items: [kind()], total: 1 }),
    getAgentDefaults: () => Promise.resolve(defaults()),
    listSandboxProfiles: () => Promise.resolve({ items: [SANDBOX_PROFILE], total: 1 }),
    listSkills: () => Promise.resolve([]),
    listStorageResources: () => Promise.resolve({ resources: [] }),
    listTools: () => Promise.resolve(['docs_search', 'notes_write']),
    listPrincipals: () => Promise.resolve([]),
    getAgent: (name: string) => Promise.resolve(template({ name })),
    listAgentVersions: () =>
      Promise.resolve([
        {
          version: 2,
          body: { kind: 'claude-code', instructions: 'Write the notes.' },
          is_current: true,
          created_at: '2026-01-02T00:00:00Z',
          tags: [],
        },
      ]),
    ...parts,
  } as unknown as ApiClient;
}

/** Every agents-explorer entry name, in list order. */
export async function findAgentNames(): Promise<string[]> {
  const names = await screen.findAllByTestId('agent-name');
  return names.map((node) => node.dataset.agent ?? '');
}
