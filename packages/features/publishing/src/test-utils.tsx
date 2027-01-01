/**
 * Test harness for the publishing feature: a unit in the provider stack the shell supplies, over
 * a stub client and a `navigate` spy, the callers it is rendered for
 * and the records its reads answer.
 */
import type {
  ApiClient,
  MeProjection,
  Publication,
  PublicationEntry,
  PublicationVersion,
  PublicationVersionBody,
  PublishingFacts,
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

/** A member who reads and writes publications, under access control. */
export const EDITOR: MeProjection = {
  access_control_enabled: true,
  user_id: 'u-alice',
  owner_user_id: null,
  principal: null,
  admin: false,
  public_resource_id: 'public',
  scopes: [],
  routes: [
    { path: '/api/publications', methods: ['GET', 'POST'] },
    { path: '/api/publications/{name}', methods: ['GET', 'DELETE'] },
    { path: '/api/publications/{name}/app', methods: ['GET'] },
    { path: '/api/publications/{name}/live', methods: ['POST'] },
    { path: '/api/publications/{name}/rename', methods: ['POST'] },
    { path: '/api/publications/{name}/settings', methods: ['PUT'] },
    { path: '/api/publications/{name}/share', methods: ['POST'] },
    { path: '/api/publications/{name}/unshare', methods: ['POST'] },
    { path: '/api/publications/{name}/versions', methods: ['GET', 'POST'] },
    { path: '/api/publishing', methods: ['GET'] },
  ],
  route_patterns: [],
  sub_mcp: [],
  tools: [],
  mintable: false,
};

/** A member who reads publications alone. */
export const VIEWER: MeProjection = {
  ...EDITOR,
  routes: EDITOR.routes
    .filter(({ methods }) => methods.includes('GET'))
    .map(({ path }) => ({ path, methods: ['GET'] })),
};

export interface RenderOptions {
  /** Only the methods the unit under test calls. */
  readonly client: Partial<ApiClient>;
  readonly projection?: MeProjection;
}

export function renderWithProviders(
  ui: ReactElement,
  { client, projection = EDITOR }: RenderOptions,
): RenderResult & { readonly navigate: Mock; readonly queryClient: QueryClient } {
  globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const navigate = vi.fn();
  const apiClient = {
    ...refusalReaders,
    getMe: () => Promise.resolve(projection),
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

/** What a version of uploaded files holds. */
const UPLOADED: PublicationVersionBody = {
  kind: 'files',
  store: 'k3m9x2p7',
  preview: 'a1b2c3d4',
  files: { count: 2, bytes: 640 },
  source: { kind: 'upload' },
  environment: null,
  start: null,
  port: null,
};

/** What every answer about the caller's publication "notes" says of it. */
const NOTES = {
  name: 'notes',
  kind: 'files',
  owner: 'u-alice',
  owner_display_name: 'Alice',
  visibility: 'private',
  shared_with: null,
  enabled: true,
  address: 'https://notes.example.com',
} as const;

/** A row of the list: a files publication of the caller's, serving its second version. */
export function publicationEntry(overrides: Partial<PublicationEntry> = {}): PublicationEntry {
  return {
    ...NOTES,
    domain: null,
    live_version: 2,
    files: { count: 2, bytes: 640 },
    test_version: null,
    app_state: null,
    ...overrides,
  };
}

/** The same publication, as its own read answers it. */
export function publication(overrides: Partial<Publication> = {}): Publication {
  return {
    ...NOTES,
    live: { version: 2, body: UPLOADED },
    test: null,
    settings: { tools: [], sandbox_profile: null, target: null, domain: null },
    runs_as: 'u-alice',
    ...overrides,
  };
}

/** Its live version, as the versions' read answers it; `body` names the fields that differ. */
export function publicationVersion({
  body,
  ...overrides
}: Partial<Omit<PublicationVersion, 'body'>> & {
  readonly body?: Partial<PublicationVersionBody>;
} = {}): PublicationVersion {
  return {
    version: 2,
    created_at: '2026-12-01T10:00:00Z',
    is_live: true,
    is_test: false,
    preview_answers: true,
    preview_address: 'https://notes--a1b2c3d4.example.com',
    ...overrides,
    body: { ...UPLOADED, ...body },
  };
}

/** The publishing facts: a domain of the deployment's own, and one page kind. */
export function publishingFacts(overrides: Partial<PublishingFacts> = {}): PublishingFacts {
  return {
    domain: 'example.com',
    source: 'setting',
    scheme: 'https',
    platform_host: 'platform.example.com',
    base_url: 'https://platform.example.com',
    kinds: [
      {
        name: 'chat',
        label: 'Chat',
        target_help: 'The identity of one of your web routes. The chat answers at the new address.',
      },
    ],
    ...overrides,
  };
}
