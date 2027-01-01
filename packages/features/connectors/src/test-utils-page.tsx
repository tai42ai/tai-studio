/**
 * The Connectors page under test: rendered for an administrator, or for a session
 * reaching the connections routes and the marketplace search alone; or routed, its
 * search moved by every navigation to the screen; a redirect sign-in returning to it;
 * and the parts it draws looked up by name.
 */
import { ApiError } from '@tai42/api-client';
import type { RouteSearch } from '@tai42/studio-sdk';
import { NavigationProvider } from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import { act, fireEvent, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useSyncExternalStore } from 'react';
import { type Mock, vi } from 'vitest';

import { ConnectionsPage } from './connections-page';
import type { PendingAct } from './finish-flow';
import { OAUTH_REDIRECT_STORAGE_KEY, OAUTH_RESUME_PARAMS } from './oauth-callback';
import {
  connection,
  connectorDetail,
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

/**
 * The page's client, whose connector read answers the connectors its list does: none before the
 * list is first asked for, and a 404 for a connector the list leaves out.
 */
function clientOf(overrides: Parameters<typeof makeClient>[0]): ReturnType<typeof makeClient> {
  const client = makeClient(overrides);
  if (overrides.getConnector !== undefined) return client;
  const asked = deferred<undefined>();
  let answer: ReturnType<typeof client.listConnectors>;
  return {
    ...client,
    listConnectors: (...args) => {
      answer = client.listConnectors(...args);
      asked.resolve(undefined);
      return answer;
    },
    getConnector: async (id) => {
      await asked.promise;
      const { connectors } = await answer;
      const listed = connectors.find((each) => each.id === id);
      if (listed === undefined || 'connectable' in listed)
        throw new ApiError('connector not found', 404);
      return connectorDetail(listed);
    },
  };
}

export function renderPage(
  overrides: Parameters<typeof makeClient>[0],
  { search = {}, admin = true }: { search?: RouteSearch<'connectors'>; admin?: boolean } = {},
) {
  return renderWithProviders(<ConnectionsPage search={search} />, {
    client: clientOf(overrides),
    projection: admin
      ? fullProjection()
      : scopedProjection({
          routes: [
            { path: '/api/connectors', methods: ['GET'] },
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
function routeOf(initial: RouteSearch<'connectors'>) {
  let search = initial;
  const listeners = new Set<() => void>();
  return {
    read: (): RouteSearch<'connectors'> => search,
    move: (next: RouteSearch<'connectors'>): void => {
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
          if (token === 'connectors') route.move((next ?? {}) as RouteSearch<'connectors'>);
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
  initial: RouteSearch<'connectors'> = {},
): RenderWithProvidersResult & {
  readonly visit: (search: RouteSearch<'connectors'>) => void;
  readonly search: () => RouteSearch<'connectors'>;
} {
  const route = routeOf(initial);
  const rendered = renderWithProviders(<RoutedPage route={route} />, {
    client: clientOf(overrides),
    projection: fullProjection(),
  });
  const visit = (search: RouteSearch<'connectors'>): void => {
    act(() => {
      route.move(search);
    });
  };
  return { ...rendered, visit, search: route.read };
}

/** The list's table; throws where the list is not drawn as one. */
export function connectorsTable(): HTMLElement {
  return screen.getByRole('table', { name: 'Connectors' });
}

/** Presses the first act of the connector's page, its Connect. */
export async function pressPageConnect(): Promise<void> {
  const [first] = await screen.findAllByRole('button', { name: 'Connect' });
  if (first === undefined) throw new Error('the page offers no Connect');
  fireEvent.click(first);
}

/** One of a page's cards, by its heading. */
export function part(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

/** The URL a sign-in returns on, its result forwarded: on `query`'s view, or the list. */
export function returnSignIn(query = ''): void {
  window.history.replaceState(
    null,
    '',
    `/connectors?${query === '' ? '' : `${query}&`}${OAUTH_RESUME_PARAMS.state}=st&${OAUTH_RESUME_PARAMS.code}=cd`,
  );
}

/**
 * The redirect stash of a sign-in to `connector` returning to `path`, its call naming `ask`:
 * the sign-in {@link returnSignIn} returns, unless `state` names another.
 */
export function stashSignIn(
  path: string,
  connector: string,
  ask: string | null,
  pendingAct: PendingAct | null = null,
  state = 'st',
): void {
  window.sessionStorage.setItem(
    OAUTH_REDIRECT_STORAGE_KEY,
    JSON.stringify({ path, state, flow: { connector, ask, pendingAct } }),
  );
}

/** The completion of a sign-in the provider refused. */
export const signInFailed = (): Mock =>
  vi.fn().mockResolvedValue({ kind: 'failed', reason: 'denied' });
