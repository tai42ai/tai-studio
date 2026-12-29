/**
 * Connect and Reconnect are offered where the session's access reaches the route each sends: by
 * the connect page's link, and by the connector's row.
 */
import { apiRoutes, type ConnectionView, type ListedConnector } from '@tai42/api-client';
import type { RouteSearch } from '@tai42/studio-sdk';
import { screen } from '@testing-library/react';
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

const lapsed = connection({ state: 'expired' });

const CONNECTING =
  'Connecting Acme Files is outside your access — it needs write access to connections.';
const RECONNECTING =
  'Reconnecting Acme Files is outside your access — it needs write access to connections.';
const CONNECTING_ANY =
  'Connecting a service is outside your access — it needs write access to connections.';

interface Route {
  readonly path: string;
  readonly method: string;
}

/** The page at `search`, for a session reading connections, admitting `admitted` and owning `owned`. */
async function renderFor(
  admitted: readonly Route[],
  owned: readonly ConnectionView[],
  search: RouteSearch<'connectors'> = {},
  services: readonly ListedConnector[] = [connector()],
): Promise<void> {
  renderWithProviders(<ConnectionsPage search={search} />, {
    client: makeClient({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([...services])),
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
  await (services.length === 0
    ? screen.findByText('No connectors yet.')
    : search.connector === undefined
      ? screen.findByRole('table', { name: 'Connectors', hidden: true })
      : screen.findByRole('heading', { level: 1, name: 'Acme Files', hidden: true }));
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
    await renderFor(admitted, owned, { connector: 'acme_files', connect: 1 });
    expect(screen.getByText(line)).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['reconnect', [RECONNECT], [connection()], 'Reconnect Acme Files'],
    ['start', [START], [], 'Connect Acme Files'],
  ] as const)(
    'admitting the %s alone opens the dialog that sends it',
    async (_name, admitted, owned, title) => {
      await renderFor(admitted, owned, { connector: 'acme_files', connect: 1 });
      expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
      expect(screen.queryByText(/necting .* is outside your access/)).not.toBeInTheDocument();
    },
  );

  it('keeps the notice of a failed sign-in as its line where no dialog opens to take it', async () => {
    stashSignIn('/connectors?connector=acme_files&connect=1', 'acme_files', null);
    returnSignIn('connector=acme_files&connect=1');
    await renderFor([], [connection()], { connector: 'acme_files', connect: 1 });
    expect(await screen.findByText(RECONNECTING)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe("a row's Connect", () => {
  it.each([
    ['the start alone, owning none', [START], [], 'Connect Acme Files'],
    ['the start alone, owning a lapsed connection', [START], [lapsed], null],
    [
      'the reconnect alone, owning a lapsed connection',
      [RECONNECT],
      [lapsed],
      'Reconnect Acme Files',
    ],
    ['the reconnect alone, owning none', [RECONNECT], [], null],
  ] as const)('of a session admitting %s', async (_name, admitted, owned, offered) => {
    await renderFor(admitted, owned);
    expect(
      screen
        .queryAllByRole('button', { name: /^(Connect|Reconnect) / })
        .map((act) => act.getAttribute('aria-label')),
    ).toEqual(offered === null ? [] : [offered]);
    expect(screen.queryAllByText(CONNECTING_ANY)).toHaveLength(offered === null ? 1 : 0);
    expect(screen.queryAllByRole('link', { name: /^(Details|Manage): Acme Files$/ })).toHaveLength(
      offered === null ? 1 : 0,
    );
  });

  it('is one of several connectors a session may connect: no line stands for the others', async () => {
    await renderFor([START], [connection()], {}, [
      connector(),
      connector({ id: 'acme_mail', display_name: 'Acme Mail' }),
    ]);
    expect(screen.getAllByRole('button', { name: /^Connect / })).toHaveLength(1);
    expect(screen.queryByText(CONNECTING_ANY)).not.toBeInTheDocument();
  });

  it('missing from every connector leaves one line for them all', async () => {
    await renderFor([], [], {}, [
      connector(),
      connector({ id: 'acme_mail', display_name: 'Acme Mail' }),
    ]);
    expect(screen.getAllByText(CONNECTING_ANY)).toHaveLength(1);
  });

  it('is not spoken of where no connector is listed', async () => {
    await renderFor([], [], {}, []);
    expect(screen.getByText('No connectors yet.')).toBeInTheDocument();
    expect(screen.queryByText(CONNECTING_ANY)).not.toBeInTheDocument();
  });
});
