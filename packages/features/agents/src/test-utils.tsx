/**
 * Test harness for the agents feature: the shell provider stack plus a stub
 * `ApiClient`. `stubClient` defaults EVERY method the `AgentsPage` touches to a benign
 * empty response, so a test overrides only what it exercises.
 */
import type { AgentSummary, ApiClient, KindStatus, MeProjection } from '@tai42/api-client';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  NavigationProvider,
  SystemKindsProvider,
  ThemeProvider,
} from '@tai42/studio-sdk';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { type Mock, vi } from 'vitest';

/** The session key `AuthProvider` seeds from, set so `CapabilityProvider` fetches. */
const SESSION_KEY = 'tai-studio.apiKey';

export function renderWithProviders(
  ui: ReactNode,
  client: ApiClient,
  {
    projection,
    systemKinds,
  }: { projection?: MeProjection; systemKinds?: readonly KindStatus[] } = {},
): RenderResult & { navigate: Mock } {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // Hoisted so a test can assert a route-token write (e.g. a whole-row open).
  const navigate = vi.fn();

  // A projection drives the capability context to `ready`, and a `systemKinds` table
  // drives the kind-status context to `ready`: either seeds a session key so
  // `AuthProvider` is authenticated and the providers fetch. With neither the two
  // contexts stay `loading` and the page renders unfiltered / every feature not-off.
  if (projection !== undefined || systemKinds !== undefined) {
    globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  } else {
    globalThis.sessionStorage.removeItem(SESSION_KEY);
  }
  // Once a session key is seeded BOTH providers fetch, so give each a benign default
  // (a full projection / an empty kind table) unless the test drives it explicitly —
  // otherwise the un-driven provider calls a stub method that is not defined.
  const apiClient = {
    ...client,
    getMe: () => Promise.resolve(projection ?? fullProjection()),
    getSystemKinds: () => Promise.resolve<KindStatus[]>(systemKinds ? [...systemKinds] : []),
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

/**
 * A stub client defaulting every method `AgentsPage` reads. Overrides are spread
 * last, so a test supplies only the methods it exercises.
 */
export function stubClient(parts: Partial<ApiClient> = {}): ApiClient {
  return {
    listAgents: () => Promise.resolve({ items: [], total: 0 }),
    listToolMeta: () => Promise.resolve({ folders: [], meta: [] }),
    ...parts,
  } as unknown as ApiClient;
}

/** Every agents-explorer entry name, in list order. */
export async function findAgentNames(): Promise<string[]> {
  const names = await screen.findAllByTestId('agent-name');
  return names.map((node) => node.dataset.agent ?? '');
}
