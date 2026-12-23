/**
 * Test harness for the members feature: the shell's provider stack around a stub
 * `ApiClient`. A `projection` drives the capability context to `ready` (a session key
 * is seeded so it fetches); with none the context stays `loading`.
 */
import type { ApiClient, MeProjection } from '@tai42/api-client';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  NavigationProvider,
  ThemeProvider,
} from '@tai42/studio-sdk';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import { vi } from 'vitest';

const SESSION_KEY = 'tai-studio.apiKey';

/** An administrator acting as principal `p-admin`. */
export function adminProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return {
    access_control_enabled: true,
    user_id: 'p-admin',
    owner_user_id: null,
    principal: null,
    admin: true,
    public_resource_id: 'public',
    scopes: [],
    routes: [],
    route_patterns: [],
    sub_mcp: [],
    tools: [],
    mintable: false,
    ...overrides,
  };
}

/** The provider stack, a retry-disabled QueryClient so an error lands on the first rejection. */
export function wrapper(
  client: ApiClient,
  projection?: MeProjection,
): (props: { children: ReactNode }) => ReactElement {
  if (projection === undefined) globalThis.sessionStorage.removeItem(SESSION_KEY);
  else globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  const writeFailureReaders: Pick<
    ApiClient,
    'isMcpStartingError' | 'isMcpNotLoadedError' | 'failedReplyRoll'
  > = {
    isMcpStartingError: () => false,
    isMcpNotLoadedError: () => false,
    failedReplyRoll: () => null,
  };
  const apiClient: ApiClient = {
    ...writeFailureReaders,
    ...client,
    getMe: () => Promise.resolve(projection ?? adminProjection()),
  };
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={apiClient}>
          <CapabilityProvider>
            <ThemeProvider>
              <NavigationProvider
                value={{
                  navigate: vi.fn(),
                  resolvePath: () => '/x',
                  navigatePlugin: vi.fn(),
                  resolvePluginPath: () => '/x',
                }}
              >
                {children}
              </NavigationProvider>
            </ThemeProvider>
          </CapabilityProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
