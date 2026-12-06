/**
 * The Connections page under test: rendered for an administrator, or for a session
 * reaching the connections routes and the marketplace search alone; or routed, its
 * search moved by every navigation to the screen; and the parts it draws looked up
 * by name.
 */
import type { RouteSearch } from '@tai42/studio-sdk';
import { NavigationProvider } from '@tai42/studio-sdk';
import { screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { vi } from 'vitest';

import { ConnectionsPage } from './connections-page';
import {
  connection,
  fullProjection,
  makeClient,
  renderWithProviders,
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

/** The page under a navigation whose `navigate` to the screen moves its search, as the shell's router does. */
function RoutedPage({ initial }: { readonly initial: RouteSearch<'connections'> }): ReactNode {
  const [search, setSearch] = useState(initial);
  return (
    <NavigationProvider
      value={{
        resolvePath: () => '/x',
        navigatePlugin: vi.fn(),
        resolvePluginPath: () => '/x',
        navigate: (token, next) => {
          if (token === 'connections') setSearch((next ?? {}) as RouteSearch<'connections'>);
        },
      }}
    >
      <ConnectionsPage search={search} />
    </NavigationProvider>
  );
}

/** The routed page for an administrator, opened at `initial`. */
export function renderRoutedPage(
  overrides: Parameters<typeof makeClient>[0],
  initial: RouteSearch<'connections'> = {},
) {
  return renderWithProviders(<RoutedPage initial={initial} />, {
    client: makeClient(overrides),
    projection: fullProjection(),
  });
}

/** One of the page's parts, by its heading. */
export function part(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}
