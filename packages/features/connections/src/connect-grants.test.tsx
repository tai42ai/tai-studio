/**
 * Connect and Reconnect are offered where the session's access reaches the route each sends: by
 * the connect page's link, and by the service's card.
 */
import { apiRoutes, type ConnectionView } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ConnectionsPage } from './connections-page';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  makeClient,
  READ_ONLY_ROUTES,
  readsDelivered,
  renderWithProviders,
  scopedProjection,
} from './test-utils';
import { returnSignIn, signInFailed, stashSignIn } from './test-utils-page';

const START = apiRoutes.post_api_connections_start;
const RECONNECT = apiRoutes.post_api_connections_connection_id_reconnect;

const CONNECTING =
  'Connecting Acme Files is outside your access — it needs write access to connections.';
const RECONNECTING =
  'Reconnecting Acme Files is outside your access — it needs write access to connections.';

interface Route {
  readonly path: string;
  readonly method: string;
}

/** The page at `search`, for a session reading connections, admitting `admitted` and owning `owned`. */
async function renderFor(
  admitted: readonly Route[],
  owned: readonly ConnectionView[],
  search: { readonly connect?: string } = {},
): Promise<void> {
  renderWithProviders(<ConnectionsPage search={search} />, {
    client: makeClient({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections: vi.fn().mockResolvedValue(connectionsAnswer([...owned])),
      completeOAuth: signInFailed(),
    }),
    projection: scopedProjection({
      routes: [
        ...READ_ONLY_ROUTES,
        ...admitted.map(({ path, method }) => ({ path, methods: [method] })),
      ],
    }),
  });
  // An open dialog hides the page behind it from the roles.
  await screen.findByRole('list', { name: 'Services', hidden: true });
  await readsDelivered();
}

afterEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('the connect page of a session', () => {
  it.each([
    ['reading only, owning the connection', [], [connection()], RECONNECTING],
    ['reading only, owning none', [], [], CONNECTING],
    ['admitting the start alone, owning the connection', [START], [connection()], RECONNECTING],
    ['admitting the reconnect alone, owning none', [RECONNECT], [], CONNECTING],
  ] as const)('%s says so and opens no dialog', async (_name, admitted, owned, line) => {
    await renderFor(admitted, owned, { connect: 'acme_files' });
    expect(screen.getByText(line)).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['reconnect', [RECONNECT], [connection()], 'Reconnect Acme Files'],
    ['start', [START], [], 'Connect Acme Files'],
  ] as const)(
    'admitting the %s alone opens the dialog that sends it',
    async (_name, admitted, owned, title) => {
      await renderFor(admitted, owned, { connect: 'acme_files' });
      expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
      expect(screen.queryByText(/is outside your access/)).not.toBeInTheDocument();
    },
  );

  it('keeps the notice of a failed sign-in as its line where no dialog opens to take it', async () => {
    stashSignIn('/connections?connect=acme_files', 'acme_files', null);
    returnSignIn('connect=acme_files');
    await renderFor([], [connection()], { connect: 'acme_files' });
    expect(await screen.findByText(RECONNECTING)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe("a service card's Connect", () => {
  it.each([
    ['the start alone, owning none', [START], [], true],
    ['the start alone, owning the connection', [START], [connection()], false],
    ['the reconnect alone, owning the connection', [RECONNECT], [connection()], true],
    ['the reconnect alone, owning none', [RECONNECT], [], false],
  ] as const)('of a session admitting %s', async (_name, admitted, owned, offered) => {
    await renderFor(admitted, owned);
    const services = screen.getByRole('list', { name: 'Services' });
    expect(within(services).getByText('Acme Files')).toBeInTheDocument();
    expect(within(services).queryAllByRole('button', { name: 'Connect Acme Files' })).toHaveLength(
      offered ? 1 : 0,
    );
  });
});
