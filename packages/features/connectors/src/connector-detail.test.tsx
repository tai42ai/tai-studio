/**
 * A connector's page: its head and acts by who reads it, the cards of its connections, its
 * tools, what it is, its client credentials and its delete.
 */
import {
  ApiError,
  type ConnectionView,
  type ConnectorRead,
  type ConnectorTypeView,
} from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { ConnectionsPage } from './connections-page';
import {
  connection,
  connectionsAnswer,
  connector,
  connectorDetail,
  connectorsAnswer,
  customSource,
  fullProjection,
  makeClient,
  READ_ONLY_ROUTES,
  readsDelivered,
  renderWithProviders,
  scopedProjection,
} from './test-utils';
import { codeType, storedCodeTool } from './test-utils-custom-connector';
import { part, renderRoutedPage } from './test-utils-page';

type Overrides = Parameters<typeof makeClient>[0];

const answering = (...items: ConnectionView[]): Mock =>
  vi.fn().mockResolvedValue(connectionsAnswer(items));

function renderDetail(
  read: ConnectorRead,
  overrides: Overrides = {},
  projection = fullProjection(),
) {
  return renderWithProviders(<ConnectionsPage search={{ connector: read.id }} />, {
    client: makeClient({ getConnector: vi.fn().mockResolvedValue(read), ...overrides }),
    projection,
  });
}

/** A signed-in member who may write connections and connectors, and no administrator. */
const member = scopedProjection({
  routes: [
    { path: '/api/connectors', methods: ['GET'] },
    { path: '/api/connectors/{connector_id}', methods: ['GET', 'PUT', 'DELETE'] },
    { path: '/api/connectors/{connector_id}/share', methods: ['POST'] },
    { path: '/api/connections', methods: ['GET'] },
    { path: '/api/connections/start', methods: ['POST'] },
    { path: '/api/connections/{connection_id}', methods: ['GET', 'DELETE'] },
    { path: '/api/connections/{connection_id}/reconnect', methods: ['POST'] },
  ],
});

async function menu(name = 'Acme Files'): Promise<string[]> {
  fireEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
  return screen.getAllByRole('menuitem').map((item) => item.textContent);
}

const card = (name: string) => screen.findByRole('region', { name });

const TOOLS = [
  { sub_service: 'read', name: 'find', served_name: 'acme__find', offered: true, skipped: null },
  { sub_service: 'read', name: 'drop', served_name: 'acme__drop', offered: false, skipped: null },
  {
    sub_service: 'write',
    name: 'put',
    served_name: 'acme__put',
    offered: true,
    skipped: 'its schema is not valid',
  },
];

const REMOTE: ConnectorTypeView = {
  id: 'remote',
  label: 'Remote server',
  description: '',
  launch: 'http',
  session: 'connection',
  runs_as: 'optional',
  lines: { about: null, connect: null },
  listing: 'connect',
  definition: [
    { field: 'url', label: 'URL', kind: 'url' },
    { field: 'headers', label: 'Headers', kind: 'pairs' },
    { field: 'code', label: 'Code', kind: 'code' },
    { field: 'uses', label: 'Connectors', kind: 'connectors' },
    { field: 'reads', label: 'Variables', kind: 'variables' },
    { field: 'notes', label: 'Notes', kind: 'text' },
  ].map((field) => ({
    language: null,
    required: false,
    help: '',
    example: null,
    ends_connections: false,
    starts: false,
    ...field,
  })) as ConnectorTypeView['definition'],
  credential: { kinds: ['oauth'], field_name: null, prefix: false },
  unavailable_reason: null,
};

describe('the page of a connector', () => {
  it('heads with what it is, where it comes from, and its first act', async () => {
    renderDetail(connectorDetail());
    expect(await screen.findByRole('heading', { level: 1, name: 'Acme Files' })).toBeVisible();
    expect(screen.getByText('Files at Acme.')).toBeInTheDocument();
    expect(screen.getByText('Marketplace · acme/files')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connectors' })).toBeInTheDocument();
    const [first] = await screen.findAllByRole('button', { name: 'Connect' });
    if (first === undefined) throw new Error('expected a Connect');
    fireEvent.click(first);
    expect(screen.getByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
  });

  it.each([
    [404, 'This connector is not yours or does not exist.'],
    [409, 'This connector is disabled by an administrator.'],
  ])('says a %s in place of the page', async (status, said) => {
    renderDetail(connectorDetail(), {
      getConnector: vi.fn().mockRejectedValue(new ApiError('refused', status)),
    });
    expect(await screen.findByText(said)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('says another failure, and reads it again on Retry', async () => {
    renderDetail(connectorDetail(), {
      getConnector: vi
        .fn()
        .mockRejectedValueOnce(new ApiError('the store is down', 500))
        .mockResolvedValue(connectorDetail()),
    });
    expect(
      await screen.findByText('Could not load the connector: the store is down'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: 'Acme Files' })).toBeInTheDocument();
  });

  it('shows one the caller may only connect by its head and its connections alone', async () => {
    const { source: _source, details_labels: _labels, ...facts } = connector();
    renderDetail(
      {
        ...facts,
        connectable: true,
        source: { kind: 'custom', owner_display_name: 'Bob' },
        lines: { about: null, connect: null },
        listing: 'connect',
      },
      { listConnections: answering(connection()) },
      member,
    );
    expect(await screen.findByText('Reached through a thing shared with you.')).toBeInTheDocument();
    expect(screen.getByText('Custom · Bob')).toBeInTheDocument();
    await screen.findByRole('group', { name: 'alice@acme.example' });
    expect(
      screen.getAllByRole('region').map((region) => region.getAttribute('aria-labelledby')),
    ).toHaveLength(2);
    expect(part('Your account')).toBeInTheDocument();
    expect(part('Shared account')).toBeInTheDocument();
  });
});

describe('its menu', () => {
  it("holds the own connection's acts and an administrator's client credentials", async () => {
    renderDetail(connectorDetail(), { listConnections: answering(connection()) });
    await screen.findByRole('group', { name: 'alice@acme.example' });
    expect(await menu()).toEqual([
      'Reconnect',
      'Disconnect',
      'Sub-services',
      'Share with everyone',
      'Client credentials…',
    ]);
  });

  it("holds its maker's Edit, which opens its dialog, Share… and Delete", async () => {
    renderDetail(
      connectorDetail({ source: customSource() }),
      { listConnectors: vi.fn().mockResolvedValue({ ...connectorsAnswer([]), types: [REMOTE] }) },
      member,
    );
    await readsDelivered();
    expect(await menu()).toEqual(['Edit', 'Share…', 'Delete']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(await screen.findByRole('dialog', { name: 'Edit Acme Files' })).toBeInTheDocument();
  });

  it('names the account its Disconnect ends before the list of connectors is read', async () => {
    renderDetail(connectorDetail(), {
      listConnectors: vi.fn(() => new Promise<never>(() => undefined)),
      listConnections: answering(connection()),
      deleteConnection: vi.fn().mockRejectedValue(new Error('vendor down')),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    const confirm = await screen.findByRole('dialog', { name: 'Disconnect alice@acme.example?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    expect(await within(confirm).findByText(/vendor down/)).toBeInTheDocument();
    expect(screen.queryByText(/conn-1/)).not.toBeInTheDocument();
  });

  it("offers no maker's act on another person's connector", async () => {
    const theirs = customSource({ owner: 'u-other', owner_display_name: 'Bob', mine: false });
    renderDetail(connectorDetail({ source: theirs }), {}, member);
    expect(await screen.findByText('Custom · Bob')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Actions for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Danger zone' })).not.toBeInTheDocument();
  });

  it('opens its share, and says a refusal that ends after the dialog closed on the line', async () => {
    const answer = deferred<never>();
    renderDetail(connectorDetail({ source: customSource() }), {
      shareConnector: vi.fn().mockReturnValue(answer.promise),
      listPrincipals: vi.fn().mockResolvedValue([]),
    });
    await menu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share…' }));
    const dialog = await screen.findByRole('dialog', { name: /Acme Files/ });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Everyone in this deployment' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share' }));
    answer.reject(new Error('share refused'));
    expect(await within(dialog).findByText(/share refused/)).toBeInTheDocument();
  });

  it('opens the sub-services in a dialog that shows a refused save itself', async () => {
    renderDetail(connectorDetail(), {
      listConnections: answering(connection()),
      setSubServices: vi.fn().mockRejectedValue(new Error('save refused')),
    });
    await screen.findByRole('group', { name: 'alice@acme.example' });
    await menu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sub-services' }));
    const dialog = screen.getByRole('dialog', { name: 'Sub-services of Acme Files' });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Write' }));
    expect(await within(dialog).findByText('save refused')).toBeInTheDocument();
    expect(screen.getAllByText(/save refused/)).toHaveLength(1);
  });
});

describe('the cards of its connections', () => {
  it('connect a first one, and say there is none and none shared', async () => {
    renderDetail(connectorDetail());
    const yours = within(await card('Your account'));
    expect(await yours.findByText('You have no account for Acme Files.')).toBeInTheDocument();
    expect(await yours.findByRole('button', { name: 'Connect' })).toBeInTheDocument();
    expect(within(part('Shared account')).getByText('No shared account.')).toBeInTheDocument();
  });

  it('offer to connect nothing to a session that may not', async () => {
    renderDetail(connectorDetail(), {}, scopedProjection({ routes: READ_ONLY_ROUTES }));
    const yours = within(await card('Your account'));
    expect(await yours.findByText('You have no account for Acme Files.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect' })).not.toBeInTheDocument();
  });

  it('offer an administrator to share theirs where none is, replacing none', async () => {
    const shareConnection = vi.fn().mockResolvedValue(connection({ visibility: 'shared' }));
    renderDetail(connectorDetail(), { listConnections: answering(connection()), shareConnection });
    fireEvent.click(await screen.findByRole('button', { name: 'Share yours with everyone' }));
    await waitFor(() => {
      expect(shareConnection).toHaveBeenCalledExactlyOnceWith('conn-1');
    });
  });

  it('say the shared one is the caller’s, who may connect a private one beside it', async () => {
    renderDetail(connectorDetail(), {
      listConnections: answering(connection({ visibility: 'shared' })),
    });
    expect(
      await within(await card('Shared account')).findByText('Yours is the shared account.'),
    ).toBeInTheDocument();
    const yours = within(part('Your account'));
    expect(yours.getByText('Shared', { selector: '.tai-badge' })).toBeInTheDocument();
    fireEvent.click(yours.getByRole('button', { name: 'Connect a private account' }));
    expect(screen.getByRole('dialog', { name: 'Connect Acme Files' })).toBeInTheDocument();
  });

  it('list every one of a connector that takes many, and connect another', async () => {
    const second = { connection_id: 'conn-2', account_identity: 'work@acme.example' };
    const theirs = {
      connection_id: 'theirs',
      owner: 'u-other',
      owner_display_name: 'Bob',
      visibility: 'shared' as const,
      account_identity: 'bob@acme.example',
    };
    renderDetail(connectorDetail({ cardinality: 'many' }), {
      listConnections: answering(connection(), connection(second), connection(theirs)),
    });
    const yours = within(await card('Your accounts'));
    expect(await yours.findByRole('group', { name: 'alice@acme.example' })).toBeInTheDocument();
    expect(yours.getByRole('group', { name: 'work@acme.example' })).toBeInTheDocument();
    expect(yours.getByRole('button', { name: 'Connect another' })).toBeInTheDocument();
    const shared = within(part('Shared accounts'));
    expect(shared.getByText('Shared by Bob')).toBeInTheDocument();
    expect(shared.queryByText(/^Used when/)).not.toBeInTheDocument();
  });

  it('say why the shared one is not available', async () => {
    renderDetail(connectorDetail(), {
      listConnections: answering(
        connection({ owner: 'u-other', visibility: 'shared', unavailable: 'it is disabled' }),
      ),
    });
    const shared = within(await card('Shared account'));
    expect(await shared.findByText('Not available: it is disabled')).toBeInTheDocument();
    expect(shared.queryByText(/^Used when/)).not.toBeInTheDocument();
  });
});

describe('its tools', () => {
  const offeredBox = (tool: string): Promise<HTMLElement> =>
    screen.findByRole('checkbox', { name: 'Offered', description: tool });

  it('are named as served, with what is not offered and what was skipped', async () => {
    renderDetail(connectorDetail({ tools: TOOLS }));
    const tools = within(await card('Tools'));
    expect(tools.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'acme__find',
      'acme__drop— not offered',
      'acme__put— skipped: its schema is not valid',
    ]);
    expect(tools.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('are none before a listing', async () => {
    renderDetail(connectorDetail());
    expect(within(await card('Tools')).getByText('No tools listed yet.')).toBeInTheDocument();
  });

  it('have no card on a connector with no sub-services', async () => {
    renderDetail(connectorDetail({ sub_services: [] }));
    await card('About');
    expect(screen.queryByRole('region', { name: 'Tools' })).not.toBeInTheDocument();
  });

  it("are picked by their maker, saved by the server's own names as each is changed", async () => {
    const made = connectorDetail({
      source: customSource(),
      tools: TOOLS,
      exclude_tools: ['drop'],
    });
    const answer = deferred<unknown>();
    const editConnector = vi.fn().mockReturnValue(answer.promise);
    let stored = made;
    renderDetail(made, { getConnector: vi.fn(() => Promise.resolve(stored)), editConnector });
    const find = await offeredBox('acme__find');
    const drop = await offeredBox('acme__drop');
    expect(find).toBeChecked();
    expect(drop).not.toBeChecked();
    fireEvent.click(find);
    await waitFor(() => {
      expect(find).not.toBeChecked();
    });
    expect(find).toHaveAttribute('aria-disabled', 'true');
    expect(editConnector).toHaveBeenCalledExactlyOnceWith('acme_files', {
      exclude_tools: ['drop', 'find'],
    });
    stored = { ...made, exclude_tools: ['drop', 'find'] };
    const { tools: _tools, ...view } = stored;
    answer.resolve({ connector: view, revoked_connections: 0 });
    await waitFor(() => {
      expect(find).not.toHaveAttribute('aria-disabled', 'true');
    });
    expect(find).not.toBeChecked();
    expect(screen.getByText('Unchecked tools are not offered to any agent.')).toBeInTheDocument();
  });

  it('say a refused pick under its tool, the box back as it was', async () => {
    renderDetail(connectorDetail({ source: customSource(), tools: TOOLS, exclude_tools: [] }), {
      editConnector: vi.fn().mockRejectedValue(new Error('the pick was refused')),
    });
    fireEvent.click(await offeredBox('acme__drop'));
    const refusal = await screen.findByText('the pick was refused');
    expect(refusal.closest('li')).toHaveTextContent('acme__drop');
    expect(await offeredBox('acme__drop')).toBeChecked();
  });
});

describe('what it is', () => {
  const oauth = {
    kind: 'oauth' as const,
    issuer: 'https://login.example',
    resource: 'https://mcp.example',
    scopes: [],
    registration_published: false,
    client_document_accepted: false,
    client: null,
  };
  const made = (source = customSource()) =>
    connectorDetail({
      name: 'acme',
      source,
      client_credentials: 'not set',
      credential: oauth,
      definition: {
        url: 'https://mcp.example',
        headers: { 'X-Team': 'red' },
        code: 'print(1)',
        uses: [
          { id: 'mail', display_name: 'Acme Mail', owner_display_name: 'Bob' },
          { id: 'gone', display_name: null, owner_display_name: null },
        ],
        reads: [{ name: 'TOKEN', secret: true, owner_display_name: 'Alice' }],
        notes: '',
      },
    });
  const listConnectors = vi.fn().mockResolvedValue({
    ...connectorsAnswer([]),
    types: [REMOTE],
    redirect_uris: ['https://studio.example/callback'],
  });

  it("shows a custom one's definition by its type's labels, its credential, reach and owner", async () => {
    renderDetail(made(), { listConnectors }, member);
    const about = within(await card('About'));
    await about.findByText('URL');
    const value = (label: string) => about.getByText(label).nextElementSibling;
    expect(value('Type')).toHaveTextContent('Remote server');
    expect(value('Name')).toHaveTextContent('acmeTools are named acme__<tool>.');
    expect(value('URL')).toHaveTextContent('https://mcp.example');
    expect(value('Headers')).toHaveTextContent('X-Team: red');
    expect(value('Code')).toHaveTextContent('print(1)');
    expect(value('Notes')).toHaveTextContent('None');
    expect(value('Connectors')).toHaveTextContent(
      "Calls use Alice's own accounts at these.Acme Mail mail (Bob's)gone",
    );
    expect(about.getByRole('link', { name: 'Acme Mail' })).toBeInTheDocument();
    expect(value('Variables')).toHaveTextContent("Calls read these as Alice's values.TOKEN Secret");
    expect(value('Credential')).toHaveTextContent(
      'Sign in at https://login.exampleClient credentials: not set',
    );
    expect(value('Runs as')).toHaveTextContent('None');
    expect(about.queryByText('Session life')).not.toBeInTheDocument();
    expect(value('Reach')).toHaveTextContent('Only you');
    expect(value('Owner')).toHaveTextContent('Alice');
    expect(
      about.getByText("These values are the maker's and the same for everyone who connects."),
    ).toBeInTheDocument();
    expect(about.getByText('https://studio.example/callback')).toBeInTheDocument();
  });

  it.each([
    ['its owner', true, 'u-test'],
    ['a person it is shared with', false, 'u-alice'],
  ])('shows a code tool whole to %s', async (_reader, mine, owner) => {
    const source = customSource({
      type: 'code-python',
      mine,
      owner,
      runs_as: 'svc-events',
      session_ttl_seconds: 3600,
    });
    renderDetail(
      storedCodeTool({ source }),
      {
        listConnectors: vi.fn().mockResolvedValue({ ...connectorsAnswer([]), types: [codeType()] }),
      },
      member,
    );
    const about = within(await card('About'));
    await about.findByText('Code');
    const value = (label: string) => about.getByText(label).nextElementSibling;
    expect(value('Type')).toHaveTextContent('Code tool (Python)');
    expect(value('Code')).toHaveTextContent('def word_count(text: str)');
    expect(value('Packages')).toHaveTextContent('httpx==0.28.1');
    expect(value('Connections')).toHaveTextContent('Acme Mail mail');
    expect(value('Variables')).toHaveTextContent(
      "Calls read these as Alice's values.API_KEY SecretREGION (Bob's)",
    );
    expect(value('Credential')).toHaveTextContent('No credential');
    expect(value('Runs as')).toHaveTextContent('svc-events');
    expect(value('Session life')).toHaveTextContent('3600 seconds');
    expect(about.getByText("Runs in Alice's sandbox, whoever calls it.")).toBeInTheDocument();
  });

  it('names the people it is shared with, by their ids where names may not be read', async () => {
    const source = customSource({ visibility: 'shared', shared_with: ['u-1', 'u-2'] });
    const { unmount } = renderDetail(made(source), {
      listConnectors,
      listPrincipals: vi.fn().mockResolvedValue([{ user_id: 'u-1', display_name: 'Carol' }]),
    });
    expect(await screen.findByText('Carol, u-2')).toBeInTheDocument();
    unmount();
    renderDetail(
      made(source),
      { listConnectors, listPrincipals: vi.fn().mockRejectedValue(new ApiError('no', 403)) },
      member,
    );
    expect(await screen.findByText('u-1, u-2')).toBeInTheDocument();
  });

  it('describes a declared field of its credential', async () => {
    renderDetail(
      connectorDetail({
        source: customSource(),
        credential: {
          kind: 'form',
          client: null,
          fields: [
            { name: 'X-Key', label: 'Key', secret: true, required: false, prefix: 'Bearer ' },
          ],
        },
      }),
    );
    expect(
      await screen.findByText('Key · X-Key · secret · optional · Bearer', { exact: false }),
    ).toBeInTheDocument();
  });

  it("shows a plugin's item and where its servers run", async () => {
    renderDetail(connectorDetail());
    const about = within(await card('About'));
    expect(about.getByText('Plugin').nextElementSibling).toHaveTextContent('acme/files');
    expect(about.getByText('Item').nextElementSibling).toHaveTextContent('acme-files');
    expect(about.getByText('Read').nextElementSibling).toHaveTextContent('stdio');
  });
});

describe('its client credentials', () => {
  const vendorApp = {
    client_id: 'the-client',
    issuer: 'https://login.example',
    secret_set: true,
    token_endpoint_auth_method: 'client_secret_basic',
  };

  it('are shown where set, and removed after a confirmation', async () => {
    let set: 'set' | 'not set' = 'set';
    const getVendorApp = vi.fn().mockResolvedValue(vendorApp);
    const deleteVendorApp = vi.fn(() => {
      set = 'not set';
      return Promise.resolve(vendorApp as never);
    });
    renderDetail(connectorDetail(), {
      getConnector: vi.fn(() => Promise.resolve(connectorDetail({ client_credentials: set }))),
      getVendorApp,
      getVendorAppDiscovery: vi.fn().mockResolvedValue({
        authorization_servers: ['https://login.example'],
        automatic_client: 'none',
        client_set: false,
        redirect_uris: ['https://studio.example/callback'],
      }),
      deleteVendorApp,
    });
    const shown = within(await card('Client credentials'));
    expect(await shown.findByText('the-client')).toBeInTheDocument();
    expect(shown.getByText('client_secret_basic')).toBeInTheDocument();
    fireEvent.click(shown.getByRole('button', { name: 'Remove' }));
    const dialog = screen.getByRole('dialog', {
      name: 'Remove the client credentials of Acme Files?',
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('Removed.')).toBeInTheDocument();
    expect(deleteVendorApp).toHaveBeenCalledExactlyOnceWith('acme_files');
    expect(
      await screen.findByText(/^The sign-in at https:\/\/login\.example offers no automatic/),
    ).toBeInTheDocument();
    expect(screen.getByText('https://studio.example/callback')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set…' })).toBeInTheDocument();
    expect(getVendorApp).toHaveBeenCalledTimes(1);
  });

  it("are an administrator's alone", async () => {
    renderDetail(connectorDetail(), {}, member);
    await card('About');
    expect(screen.queryByRole('region', { name: 'Client credentials' })).not.toBeInTheDocument();
  });
});

describe('its delete', () => {
  const made = (others: number) =>
    connectorDetail({ source: customSource(), others_connected: others });

  it.each([
    [0, [], 'This removes the connector.'],
    [0, [connection()], 'This removes the connector and revokes its 1 account.'],
    [
      2,
      [connection()],
      'This removes the connector and revokes its 3 accounts (2 of other people), who read why on their Connectors screen.',
    ],
  ])('says what goes with %i of other people', async (others, items, said) => {
    renderDetail(made(others), { listConnections: answering(...items) }, member);
    await screen.findByText(items.length === 0 ? 'No shared account.' : 'alice@acme.example');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete connector' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Acme Files?' });
    expect(within(dialog).getByText(said)).toBeInTheDocument();
    expect(
      within(dialog).getByText('Agents lose its tools at their next turn.'),
    ).toBeInTheDocument();
  });

  it('leads to the list, which says how many connections went with it', async () => {
    const { search } = renderRoutedPage(
      {
        getConnector: vi.fn().mockResolvedValue(made(2)),
        deleteConnector: vi.fn().mockResolvedValue({ revoked_connections: 2 }),
      },
      { connector: 'acme_files' },
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Delete connector' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Acme Files?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Deleted. Revoked 2 accounts.')).toBeInTheDocument();
    expect(search()).toEqual({});
  });

  it('refused shows in its dialog, and the page stays', async () => {
    renderDetail(made(0), {
      deleteConnector: vi.fn().mockRejectedValue(new Error('delete refused')),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete connector' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Acme Files?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await within(dialog).findByText('delete refused')).toBeInTheDocument();
  });
});
