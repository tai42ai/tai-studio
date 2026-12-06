/**
 * The Connections page under test: rendered for an administrator, or for a session
 * reaching the connections routes and the marketplace search alone, and the parts it
 * draws looked up by name.
 */
import { screen } from '@testing-library/react';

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

/** One of the page's parts, by its heading. */
export function part(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}
