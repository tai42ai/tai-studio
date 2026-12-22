/**
 * Test harness for the tools feature. `renderWithProviders` wraps the unit under
 * test in the exact provider stack the shell supplies at runtime — a
 * retry-disabled TanStack Query client, the SDK's raw `ApiProvider` (a stub
 * client, passed via `value=`), the auth, capability and kind-status providers,
 * `ThemeProvider`, and a `NavigationProvider` whose
 * `navigate` is a spy so navigation can be asserted. Only test dependencies are
 * imported here; no production module is stubbed.
 *
 * Every unit renders under the Tools screen's line of a failed re-read, as in the shell.
 */
import type { ApiClient, MeProjection } from '@tai42/api-client';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  FailedRefreshBoundary,
  NavigationProvider,
  SystemKindsProvider,
  ThemeProvider,
} from '@tai42/studio-sdk';
import type { PluginLoaderState } from '@tai42/studio-sdk/host';
import { refusalReaders } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { type Mock, vi } from 'vitest';

/** A stub client: only the methods the unit under test calls need to be present. */
export type StubApiClient = Partial<ApiClient>;

export interface RenderWithProvidersResult extends RenderResult {
  readonly navigate: Mock;
  readonly queryClient: QueryClient;
}

/** The session key `AuthProvider` seeds from, set so `CapabilityProvider` fetches. */
const SESSION_KEY = 'tai-studio.apiKey';

export function renderWithProviders(
  ui: ReactElement,
  {
    client,
    projection,
    navigate: providedNavigate,
  }: { client: StubApiClient; projection?: MeProjection; navigate?: Mock },
): RenderWithProvidersResult {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // A test that drives selection through the URL supplies its own navigate spy (one
  // that updates the search param it renders with); otherwise a bare spy records calls.
  const navigate = providedNavigate ?? vi.fn();
  // A projection drives the capability context to `ready`: seed a session key so
  // `AuthProvider` is authenticated and `CapabilityProvider` fetches `getMe`. With
  // no projection the context stays `loading` and the page renders unfiltered — the
  // shape every pre-capability test expects.
  if (projection !== undefined) {
    globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  } else {
    globalThis.sessionStorage.removeItem(SESSION_KEY);
  }
  // The stub only implements the methods exercised by a given test; the cast
  // asserts the shape the SDK context expects.
  // The kind-status table defaults to empty (every kind not off) unless the test
  // supplies its own read.
  const apiClient = {
    ...refusalReaders,
    getSystemKinds: () => Promise.resolve([]),
    ...client,
    ...(projection !== undefined ? { getMe: () => Promise.resolve(projection) } : {}),
  } as ApiClient;

  const result = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={apiClient}>
          <CapabilityProvider>
            <SystemKindsProvider>
              <ThemeProvider>
                <NavigationProvider
                  value={{
                    navigate,
                    resolvePath: () => '/x',
                    navigatePlugin: vi.fn(),
                    resolvePluginPath: () => '/x',
                  }}
                >
                  <FailedRefreshBoundary noun="tools">{ui}</FailedRefreshBoundary>
                </NavigationProvider>
              </ThemeProvider>
            </SystemKindsProvider>
          </CapabilityProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );

  return { ...result, navigate, queryClient };
}

/** The plugin load pass's state at `status`, with no plugin loaded and no failure. */
export function passAt(status: PluginLoaderState['status']): PluginLoaderState {
  return { status, loaded: [], plugins: [], errors: {}, registryError: null };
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

/**
 * Every rendered CONTROL whose only boundary is the DECORATIVE border token.
 *
 * `tokens.css` states the rule this reads: `--tai-color-border` sits below 3:1
 * and "may never be a control's only boundary" — `--tai-color-control-border` is
 * the contrast-safe edge. Derived from the rendered DOM rather than from a list
 * of call sites, so a control added later is judged by the same rule. The
 * selector is the ARIA widget-role set plus the native form controls, not a
 * repo-specific enumeration.
 */
const CONTROL_SELECTOR = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="option"]',
  '[role="menuitem"]',
  '[role="combobox"]',
].join(', ');

export function decorBorderedControls(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)]
    .filter((node) => controlBoundary(node).includes('var(--tai-color-border)'))
    .map((node) => `${node.tagName.toLowerCase()}: ${node.textContent}`);
}

/**
 * The boundary a control actually draws. `borderColor` comes FIRST: it is what a
 * `border-color` declaration and the `border` shorthand both resolve to, so a
 * control naming the decorative token either way is seen. Matching the raw
 * `style` attribute against `border:` alone let every longhand through.
 */
export function controlBoundary(node: HTMLElement): string {
  return node.style.borderColor || node.style.border;
}
