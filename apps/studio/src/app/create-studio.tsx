/**
 * Composition root. Wires the provider stack, the API client (with the global
 * 401→`/login` handler), the TanStack Query client, the router, and the
 * Studio-plugin loader into one `App`. Kept injectable so the shell tests drive the
 * real tree: `createClient` receives the live token getter and the 401 handler,
 * `importModule` resolves plugin bundles, and `history` supplies a memory history.
 *
 * Provider order (outermost→inner): ThemeProvider ▸ AuthProvider ▸
 * QueryClientProvider ▸ ApiProvider ▸ CapabilityProvider ▸ SystemKindsProvider ▸
 * ToolDisplayNamesProvider ▸ ShellNavigationProvider ▸ JqPrimitivesProvider ▸
 * ExpressionFieldContext ▸ TemplatedTextCatalogContext ▸ RouterProvider.
 */
import type { ApiClient, ApiConfig } from '@tai42/api-client';
import { type AuthState, type NavigationContextValue } from '@tai42/studio-sdk';
import { QueryClient } from '@tanstack/react-query';
import { type RouterHistory } from '@tanstack/react-router';
import { type ReactNode } from 'react';
import { flushSync } from 'react-dom';

import { createNavigation } from './navigation';
import {
  createPluginLoader,
  type ImportModule,
  type LoadStylesheet,
  type PluginLoader,
} from './plugin-loader';
import { nativeImport, nativeLoadStylesheet } from './plugin-loader-native';
import { type AppRouter, buildRouter } from './router';
import { PATH } from './routes';
import { createStudioApp } from './studio-app';

export interface StudioDeps {
  /** Build the typed client around the shell's live token getter and its 401 handler. */
  readonly createClient: (config: Pick<ApiConfig, 'getToken' | 'onUnauthorized'>) => ApiClient;
  /** Resolve a Studio-plugin bundle URL to a module (defaults to native import). */
  readonly importModule?: ImportModule;
  /** Inject a plugin stylesheet link (defaults to the real DOM implementation). */
  readonly loadStylesheet?: LoadStylesheet;
  /** A memory history for tests; production uses the browser history. */
  readonly history?: RouterHistory;
}

export interface Studio {
  readonly App: () => ReactNode;
  readonly router: AppRouter;
  readonly queryClient: QueryClient;
  readonly pluginLoader: PluginLoader;
  readonly apiClient: ApiClient;
  /** The runtime navigation surface, exposed so a caller (and tests) can drive
   * token and plugin-page navigation directly. */
  readonly navigation: NavigationContextValue;
}

export function createStudio(deps: StudioDeps): Studio {
  const LOGGED_OUT: AuthState = {
    token: null,
    isAuthenticated: false,
    login: () => undefined,
    logout: () => undefined,
  };

  // Holders the router/api-client read lazily; `Inner` mirrors the live React auth
  // into them every render, so `getToken` carries the latest key and the auth guard
  // sees the credential the instant it changes (no post-login redirect loop).
  const tokenHolder: { current: string | null } = { current: null };
  const authHolder: { current: AuthState } = { current: LOGGED_OUT };

  let routerRef: AppRouter | null = null;

  /** A 401 anywhere routes back to `/login`, capturing the current location as the
   * returnTo. During the post-login plugin load this is a login redirect,
   * never a plugin error card.
   *
   * A 401 means the stored credential is invalid/expired, so it is CLEARED first
   * (synchronously, before the navigation) — otherwise the login screen, still
   * seeing an "authenticated" state, would bounce straight back to the guarded
   * route and 401 again in a loop. The operator re-enters a key and returns.
   *
   * The navigation REPLACES the failing location, as the auth guard's own redirect
   * does: a push would leave the guarded route one step back, and Back would hit the
   * guard and be redirected straight to `/login` again. */
  const handleUnauthorized = (): void => {
    const router = routerRef;
    if (router === null) return;
    flushSync(() => {
      authHolder.current.logout();
    });
    const location = router.state.location;
    if (location.pathname === PATH.login) return;
    void router.navigate({ to: '/login', search: { redirect: location.href }, replace: true });
  };

  const apiClient = deps.createClient({
    getToken: () => tokenHolder.current,
    onUnauthorized: handleUnauthorized,
  });

  const pluginLoader = createPluginLoader({
    api: apiClient,
    importModule: deps.importModule ?? nativeImport,
    loadStylesheet: deps.loadStylesheet ?? nativeLoadStylesheet,
  });

  const router = buildRouter({
    plugins: pluginLoader,
    getAuth: () => authHolder.current,
    history: deps.history,
  });
  routerRef = router;

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const navigation = createNavigation(router);

  const App = createStudioApp({
    apiClient,
    queryClient,
    router,
    pluginLoader,
    navigation,
    tokenHolder,
    authHolder,
  });

  return { App, router, queryClient, pluginLoader, apiClient, navigation };
}
