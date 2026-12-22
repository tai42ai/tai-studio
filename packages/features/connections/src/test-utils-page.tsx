/**
 * The Connections page under test: rendered for an administrator, or for a session
 * reaching the connections routes and the marketplace search alone; or routed, its
 * search moved by every navigation to the screen; a redirect sign-in returning to it;
 * and the parts it draws looked up by name.
 */
import type { RouteSearch } from '@tai42/studio-sdk';
import { NavigationProvider } from '@tai42/studio-sdk';
import { act, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useSyncExternalStore } from 'react';
import { type Mock, vi } from 'vitest';

import { ConnectionsPage } from './connections-page';
import type { PendingAct } from './finish-flow';
import { OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS } from './oauth';
import {
  connection,
  fullProjection,
  makeClient,
  renderWithProviders,
  type RenderWithProvidersResult,
  scopedProjection,
} from './test-utils';

/** Another administrator's connection, the deployment's shared one. */
export const theirs = connection({
  connection_id: 'theirs',
  owner: 'u-other',
  visibility: 'shared',
  account_identity: 'bob@acme.example',
});

export function renderPage(
  overrides: Parameters<typeof makeClient>[0],
  { search = {}, admin = true }: { search?: Record<string, string>; admin?: boolean } = {},
) {
  return renderWithProviders(<ConnectionsPage search={search} />, {
    client: makeClient(overrides),
    projection: admin
      ? fullProjection()
      : scopedProjection({
          routes: [
            { path: '/api/connections/connectors', methods: ['GET'] },
            { path: '/api/connections', methods: ['GET'] },
            { path: '/api/connections/start', methods: ['POST'] },
            { path: '/api/connections/{connection_id}', methods: ['GET', 'DELETE'] },
            { path: '/api/connections/{connection_id}/reconnect', methods: ['POST'] },
            { path: '/api/marketplace/search', methods: ['GET'] },
          ],
        }),
  });
}

/** The screen's search as the shell's router holds it: read by the page, moved by every navigation to the screen. */
function routeOf(initial: RouteSearch<'connections'>) {
  let search = initial;
  const listeners = new Set<() => void>();
  return {
    read: (): RouteSearch<'connections'> => search,
    move: (next: RouteSearch<'connections'>): void => {
      search = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

type Route = ReturnType<typeof routeOf>;

/** The page under a navigation whose `navigate` to the screen moves its search, as the shell's router does. */
function RoutedPage({ route }: { readonly route: Route }): ReactNode {
  const search = useSyncExternalStore(route.subscribe, route.read);
  return (
    <NavigationProvider
      value={{
        resolvePath: () => '/x',
        navigatePlugin: vi.fn(),
        resolvePluginPath: () => '/x',
        navigate: (token, next) => {
          if (token === 'connections') route.move((next ?? {}) as RouteSearch<'connections'>);
        },
      }}
    >
      <ConnectionsPage search={search} />
    </NavigationProvider>
  );
}

/**
 * The routed page for an administrator, opened at `initial`; `visit` moves it to the
 * screen at `search`, as a link of the shell's does; `search` reads where it stands.
 */
export function renderRoutedPage(
  overrides: Parameters<typeof makeClient>[0],
  initial: RouteSearch<'connections'> = {},
): RenderWithProvidersResult & {
  readonly visit: (search: RouteSearch<'connections'>) => void;
  readonly search: () => RouteSearch<'connections'>;
} {
  const route = routeOf(initial);
  const rendered = renderWithProviders(<RoutedPage route={route} />, {
    client: makeClient(overrides),
    projection: fullProjection(),
  });
  const visit = (search: RouteSearch<'connections'>): void => {
    act(() => {
      route.move(search);
    });
  };
  return { ...rendered, visit, search: route.read };
}

/** One of the page's parts, by its heading. */
export function part(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

/** The URL a sign-in returns on, its result forwarded: on `query`'s view, or the list. */
export function returnSignIn(query = ''): void {
  window.history.replaceState(
    null,
    '',
    `/connections?${query === '' ? '' : `${query}&`}${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
  );
}

/** The redirect stash of a sign-in to `connector` returning to `path`, its call naming `ask`. */
export function stashSignIn(
  path: string,
  connector: string,
  ask: string | null,
  pendingAct: PendingAct | null = null,
): void {
  window.sessionStorage.setItem(
    OAUTH_REDIRECT_STORAGE_KEY,
    JSON.stringify({ path, flow: { connector, ask, pendingAct } }),
  );
}

/** The completion of a sign-in the provider refused. */
export const signInFailed = (): Mock =>
  vi.fn().mockResolvedValue({ kind: 'failed', reason: 'denied' });
