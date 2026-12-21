/**
 * Shared test harness: render a feature tree inside the exact provider stack the
 * shell supplies at runtime — a fresh QueryClient (retries off so a rejected query
 * surfaces the error state immediately), the typed API client carrying the served
 * client's refusal readers, the theme, a stub navigation context, and the Settings screen's
 * line of a failed re-read that every tab and its dialogs render under.
 */
import type { ApiClient, MeProjection, StorageInfo } from '@tai42/api-client';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  FailedRefreshBoundary,
  NavigationProvider,
  storageInfoKey,
  ThemeProvider,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { refusalReaders } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderOptions, type RenderResult, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { expect, vi } from 'vitest';

export interface ProviderOptions extends Omit<RenderOptions, 'wrapper'> {
  readonly client: ApiClient;
  readonly projection?: MeProjection;
  /** Supply a client to spy on invalidations; otherwise a fresh retry-free one is used. */
  readonly queryClient?: QueryClient;
}

/** The session key `AuthProvider` seeds from, set so `CapabilityProvider` fetches. */
const SESSION_KEY = 'tai-studio.apiKey';

export function renderWithProviders(ui: ReactNode, options: ProviderOptions): RenderResult {
  const { client, projection, queryClient: providedQueryClient, ...renderOptions } = options;
  const queryClient =
    providedQueryClient ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });

  // Storage present by default (the warm-cache path the shell gives at runtime), so a
  // field gating on the storage-presence signal — the templated-text condition control —
  // renders its editor synchronously rather than the presence-loading placeholder, and its
  // re-read answers the same. A test needing the absent path overrides `getStorageInfo` on
  // its client.
  const storagePresent: StorageInfo = {
    present: true,
    provider: 'test',
    module: 'test',
    surfaces: [],
  };
  queryClient.setQueryData(storageInfoKey, storagePresent);

  // A projection drives the capability context to `ready`: seed a session key so
  // `AuthProvider` is authenticated and `CapabilityProvider` fetches `getMe`. With
  // no projection the context stays `loading` and mint gating / plugin-tab gating
  // fall open to their pre-capability behaviour — the shape every existing test
  // expects.
  if (projection !== undefined) {
    globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  } else {
    globalThis.sessionStorage.removeItem(SESSION_KEY);
  }
  // Test clients are partial stubs typed as the whole client.
  const given: Partial<ApiClient> = client;
  const readingClient = {
    ...refusalReaders,
    ...client,
    getStorageInfo: given.getStorageInfo ?? (() => Promise.resolve(storagePresent)),
  };
  const apiClient =
    projection !== undefined
      ? { ...readingClient, getMe: () => Promise.resolve(projection) }
      : readingClient;

  function Wrapper({ children }: { children: ReactNode }): ReactNode {
    return (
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
                  <FailedRefreshBoundary noun="settings">{children}</FailedRefreshBoundary>
                </NavigationProvider>
              </ThemeProvider>
            </CapabilityProvider>
          </ApiProvider>
        </AuthProvider>
      </QueryClientProvider>
    );
  }

  return render(ui as ReactElement, { wrapper: Wrapper, ...renderOptions });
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
  principal: { user_id: 'u-test', kind: 'human', display_name: 'Test User' },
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

/**
 * The nearest concrete `pointer-events` declaration blocks interaction — walking
 * from `element` up, the first ancestor that declares a real value decides, and
 * `none` there means blocked. This is the exact gate user-event asserts before a
 * pointer interaction, so a control that clears it here cannot then throw.
 */
function pointerEventsBlocked(element: Element): boolean {
  const view = element.ownerDocument.defaultView ?? globalThis;
  for (let el: Element | null = element; el?.ownerDocument; el = el.parentElement) {
    const declared = view.getComputedStyle(el).pointerEvents;
    if (declared && declared !== 'inherit' && declared !== 'unset') {
      return declared === 'none';
    }
  }
  return false;
}

/**
 * Clicks a control once it is truly interactable. A Radix Dialog marks the rest of
 * the page inert the moment it opens — `pointer-events: none` on `document.body` —
 * and re-enables its own panel on a following commit; a click fired in that gap
 * lands on a control that still inherits `pointer-events: none`, which user-event
 * refuses. Awaiting both the enabled state and a cleared pointer-events gate closes
 * that window, so a dialog button clicked right after the dialog opens (or right
 * after a mutation re-enables it) is deterministic rather than timing-dependent.
 */
export async function clickWhenInteractable(
  user: ReturnType<typeof userEvent.setup>,
  element: HTMLElement,
): Promise<void> {
  await waitFor(() => {
    expect(element).toBeEnabled();
    expect(pointerEventsBlocked(element)).toBe(false);
  });
  await user.click(element);
}

/** The page's line for a test that renders a tab without its page. */
export const unheldLineEnds: WriteLineEnds = {
  opened: () => undefined,
  failed: () => undefined,
};
