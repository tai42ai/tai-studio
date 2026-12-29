/**
 * The connectors' list: what a row says of a connector, of the caller's connections and of the
 * shared ones, its first act and its menu, in the words of its connector; the filters over it;
 * and what stands in the rows' place, or above them, while a read is out, refused or failed.
 */
import { ApiError, type ConnectionView, type ListedConnector } from '@tai42/api-client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VENDOR_GRANT_LIVE } from './connection-text';
import {
  agentKind,
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  customSource,
  firstAnswerHeld,
  follows,
  kindsAnswer,
  readsDelivered,
} from './test-utils';
import { storedCodeTool } from './test-utils-custom-connector';
import { connectorsTable, renderPage, renderRoutedPage, theirs } from './test-utils-page';

afterEach(() => {
  vi.unstubAllGlobals();
});

type Overrides = Parameters<typeof renderPage>[0];

/** The reads of a list of `connectors` with `connections` of them. */
const listing = (
  connectors: ListedConnector[],
  connections: ConnectionView[] = [],
  overrides: Overrides = {},
): Overrides => ({
  listConnectors: vi.fn().mockResolvedValue(connectorsAnswer(connectors)),
  listConnections: vi.fn().mockResolvedValue(connectionsAnswer(connections)),
  ...overrides,
});

const files = connector();
const mail = connector({
  id: 'acme_mail',
  name: 'acme_mail',
  display_name: 'Acme Mail',
  description: '',
});
const pool = connector({
  id: 'acme_pool',
  name: 'acme_pool',
  display_name: 'Acme Pool',
  description: 'Many at Acme.',
  cardinality: 'many',
  noun: { one: 'mailbox', many: 'mailboxes' },
});
const notes = connector({
  id: 'team_notes',
  name: 'team_notes',
  display_name: 'Team Notes',
  description: 'Notes.',
  category: 'other',
  source: customSource(),
});

/** One cell of the row of the connector `name`, by its column. */
function cell(
  name: string,
  column: 'Connector' | 'Source' | 'Your account' | 'Shared',
): HTMLElement {
  const table = within(connectorsTable());
  const heads = table.getAllByRole('columnheader').map((head) => head.textContent);
  const row = table.getByRole('link', { name }).closest('tr');
  const found = row === null ? undefined : within(row).getAllByRole('cell')[heads.indexOf(column)];
  if (found === undefined) throw new Error(`no ${column} of ${name}`);
  return found;
}

/** The connectors listed now, by name. */
const listed = (): (string | null)[] =>
  within(connectorsTable())
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('link')[0]?.textContent ?? null);

const rowsRead = (): Promise<HTMLElement> => screen.findByRole('table', { name: 'Connectors' });

describe('a row', () => {
  it('names a plugin’s connector, its line, its source and that the caller has no account', async () => {
    renderPage(listing([files]));
    await rowsRead();
    expect(cell('Acme Files', 'Connector')).toHaveTextContent('Files at Acme.');
    expect(cell('Acme Files', 'Connector')).not.toHaveTextContent('Tools:');
    expect(cell('Acme Files', 'Source')).toHaveTextContent('Marketplace · acme/files');
    expect(cell('Acme Files', 'Your account')).toHaveTextContent('Not connected');
    expect(cell('Acme Files', 'Shared')).toHaveTextContent('—');
    expect(screen.getByRole('button', { name: 'Connect Acme Files' })).toHaveTextContent('Connect');
  });

  it('marks a custom connector, its tool names, and that it was disabled', async () => {
    renderPage(
      listing([
        notes,
        connector({
          id: 'off',
          name: 'off',
          display_name: 'Off',
          source: customSource({ enabled: false }),
        }),
      ]),
    );
    await rowsRead();
    expect(within(cell('Team Notes', 'Connector')).getByText('Custom')).toBeInTheDocument();
    expect(cell('Team Notes', 'Connector')).toHaveTextContent('Tools: team_notes__…');
    expect(cell('Team Notes', 'Source')).toHaveTextContent('Custom · yours');
    expect(cell('Team Notes', 'Connector')).not.toHaveTextContent('Disabled');
    expect(cell('Off', 'Connector')).toHaveTextContent('Disabled by an administrator');
  });

  it('names a code tool of another person as any custom connector', async () => {
    const source = customSource({
      type: 'code-python',
      mine: false,
      owner: 'u-bob',
      owner_display_name: 'Bob',
    });
    renderPage(listing([storedCodeTool({ source })]));
    await rowsRead();
    expect(within(cell('Word count', 'Connector')).getByText('Custom')).toBeInTheDocument();
    expect(cell('Word count', 'Connector')).toHaveTextContent('Tools: word_count__…');
    expect(cell('Word count', 'Source')).toHaveTextContent('Custom · Bob');
    expect(cell('Word count', 'Your account')).toHaveTextContent('Not connected');
    expect(screen.getByRole('button', { name: 'Connect Word count' })).toBeInTheDocument();
  });

  it("shows the caller's own account with its state, its reason and the vendor's grant", async () => {
    const replaced = connection({
      state: 'revoked',
      state_text: "replaced by Bob's shared connection",
      vendor_revocation: 'failed',
      holds_slot: false,
    });
    renderPage(listing([files], [replaced, { ...theirs, vendor_revocation: 'failed' }]));
    await rowsRead();
    const own = within(cell('Acme Files', 'Your account'));
    expect(own.getByText('Revoked')).toBeInTheDocument();
    expect(own.getByText("replaced by Bob's shared connection")).toBeInTheDocument();
    expect(own.getByText('alice@acme.example')).toBeInTheDocument();
    expect(own.getByText(VENDOR_GRANT_LIVE)).toBeInTheDocument();
    const shared = within(cell('Acme Files', 'Shared'));
    expect(shared.getByText('Shared · bob@acme.example')).toBeInTheDocument();
    expect(shared.queryByText(VENDOR_GRANT_LIVE)).not.toBeInTheDocument();
  });

  it('says an account that is not available, and leaves its Disconnect', async () => {
    renderPage(listing([files], [connection({ unavailable: 'its connector was unshared' })]));
    await rowsRead();
    expect(cell('Acme Files', 'Your account')).toHaveTextContent('· not available');
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Acme Files' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Details',
      'Disconnect',
      'Client credentials…',
    ]);
  });

  it('counts the accounts of a connector that takes many, with those that need attention', async () => {
    const of = (id: string, facts: Partial<ConnectionView> = {}) =>
      connection({ connection_id: id, connector_id: 'acme_pool', holds_slot: null, ...facts });
    renderPage(
      listing(
        [pool],
        [
          of('a'),
          of('b', { state: 'expired' }),
          of('c', { owner: 'u-other', visibility: 'shared' }),
          of('d', { owner: 'u-other', visibility: 'shared' }),
        ],
      ),
    );
    await rowsRead();
    expect(cell('Acme Pool', 'Your account')).toHaveTextContent('2 mailboxes');
    expect(cell('Acme Pool', 'Your account')).toHaveTextContent('· 1 need attention');
    expect(cell('Acme Pool', 'Shared')).toHaveTextContent('2 shared');
    expect(screen.getByRole('link', { name: 'Manage: Acme Pool' })).toHaveTextContent('Manage');
  });

  it('offers one more account beside those that all serve', async () => {
    renderPage(listing([pool], [connection({ connector_id: 'acme_pool', holds_slot: null })]));
    await rowsRead();
    expect(cell('Acme Pool', 'Your account')).toHaveTextContent('1 mailbox');
    fireEvent.click(screen.getByRole('button', { name: 'Connect another: Acme Pool' }));
    expect(screen.getByRole('dialog', { name: 'Connect Acme Pool' })).toBeInTheDocument();
  });

  it('leads to the page of its connector from its menu', async () => {
    const { search } = renderRoutedPage(listing([files], [connection()]));
    await rowsRead();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Acme Files' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Details' }));
    expect(search()).toEqual({ connector: 'acme_files' });
  });

  it.each([
    [
      'plugin',
      connector({ client_credentials: 'not set' }),
      'An administrator sets client credentials before anyone can sign in.',
    ],
    [
      'connector another person made',
      connector({
        client_credentials: 'not set',
        source: customSource({ owner: 'u-other', owner_display_name: 'Bob', mine: false }),
      }),
      'Bob sets client credentials before anyone can sign in.',
    ],
  ])(
    'says who sets the client nobody can sign in to a %s without',
    async (_of, listedOne, line) => {
      renderPage(listing([listedOne]));
      await rowsRead();
      expect(screen.getByText(line)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Set them…/ })).not.toBeInTheDocument();
    },
  );

  it('leads the maker to the edit that sets the client', async () => {
    renderPage(listing([connector({ client_credentials: 'not set', source: customSource() })]));
    await rowsRead();
    expect(
      screen.getByText('You set client credentials before anyone can sign in.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Set them… for Acme Files' }));
    expect(await screen.findByRole('dialog', { name: 'Edit Acme Files' })).toBeInTheDocument();
  });

  it.each([
    ['a client that is set', connector({ client_credentials: 'set' })],
    [
      'a sign-in that registers by itself',
      connector({
        client_credentials: 'not set',
        ways: [
          {
            id: 'oauth',
            label: 'Sign in',
            kind: 'oauth',
            fields: [],
            automatic_client: 'document',
          },
        ],
      }),
    ],
  ])('says nothing of the client over %s', async (_of, listedOne) => {
    renderPage(listing([listedOne]));
    await rowsRead();
    expect(screen.queryByText(/client credentials before anyone/)).not.toBeInTheDocument();
  });
});

describe("a row's words", () => {
  const kinds = (...items: Parameters<typeof kindsAnswer>[0]) =>
    vi.fn().mockResolvedValue(kindsAnswer(items));

  function expectGeneric(): void {
    expect(cell('Acme Files', 'Connector')).toHaveTextContent('Files at Acme.');
    expect(screen.getByRole('button', { name: 'Connect Acme Files' })).toHaveTextContent(
      /^Connect$/,
    );
  }

  function expectSignIn(names: string): void {
    expect(cell('Acme Files', 'Connector')).toHaveTextContent(
      `Your sign-in for sessions of ${names}. Each session runs the agent as you.`,
    );
    expect(screen.getByRole('button', { name: 'Sign in to Acme Files' })).toHaveTextContent(
      /^Sign in$/,
    );
  }

  it('are the sign-in words for the connector kinds name, and the generic ones for another', async () => {
    const both = kinds(agentKind({ name: 'writer' }), agentKind({ name: 'reader' }));
    renderPage(listing([files, mail], [], { listAgentKinds: both }));
    await rowsRead();
    await readsDelivered();
    expectSignIn('writer and reader');
    expect(screen.getByRole('button', { name: 'Connect Acme Mail' })).toBeInTheDocument();
  });

  it('are the generic ones while the kinds load', async () => {
    const { read, release } = firstAnswerHeld(() => kindsAnswer([agentKind()]));
    renderPage(listing([files], [], { listAgentKinds: read }));
    await rowsRead();
    expectGeneric();
    await release();
    expectSignIn('acme-agent');
  });

  it("stay generic under the kinds' failure, said above the rows, until a Retry lands", async () => {
    const listAgentKinds = vi
      .fn()
      .mockRejectedValueOnce(new Error('kinds down'))
      .mockResolvedValue(kindsAnswer([agentKind()]));
    renderPage(listing([files], [], { listAgentKinds }));
    await rowsRead();
    const failure = await screen.findByRole('alert');
    expect(failure).toHaveTextContent('Could not load the agent kinds: kinds down');
    expect(follows(failure, connectorsTable())).toBe(true);
    expectGeneric();
    fireEvent.click(within(failure).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
    expectSignIn('acme-agent');
  });

  it('stay generic, with no failure said, where the kinds are refused', async () => {
    renderPage(
      listing([files], [], {
        listAgentKinds: vi.fn().mockRejectedValue(new ApiError('forbidden', 403)),
      }),
    );
    await rowsRead();
    await readsDelivered();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expectGeneric();
  });
});

describe('the filters', () => {
  const categories = [
    { id: 'dev', display_name: 'Development', sort_order: 1 },
    { id: 'other', display_name: 'Other', sort_order: 2 },
  ];

  async function openAll(connections: ConnectionView[] = []): Promise<void> {
    renderPage({
      ...listing([], connections),
      listConnectors: vi
        .fn()
        .mockResolvedValue({ ...connectorsAnswer([files, mail, pool, notes]), categories }),
    });
    await rowsRead();
  }

  const search = (text: string): void => {
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
      target: { value: text },
    });
  };
  const show = (name: string): void => {
    const group = screen.getByRole('group', { name: 'Show' });
    fireEvent.click(within(group).getByRole('radio', { name }));
  };

  it('find a connector by its shown name, its name and its line, whatever the case', async () => {
    await openAll();
    expect(listed()).toEqual(['Acme Files', 'Acme Mail', 'Acme Pool', 'Team Notes']);
    search('acme mail');
    expect(listed()).toEqual(['Acme Mail']);
    search('ACME_POOL');
    expect(listed()).toEqual(['Acme Pool']);
    search('files at');
    expect(listed()).toEqual(['Acme Files']);
    search('nothing of the kind');
    expect(screen.getByText('No connectors match.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('show the connected, the custom and the others', async () => {
    await openAll([
      { ...theirs },
      connection({ connection_id: 'mail-1', connector_id: 'acme_mail', state: 'expired' }),
      connection({ connection_id: 'pool-1', connector_id: 'acme_pool', holds_slot: null }),
    ]);
    show('Connected');
    expect(listed()).toEqual(['Acme Files', 'Acme Pool']);
    show('Not connected');
    expect(listed()).toEqual(['Acme Mail', 'Team Notes']);
    show('Custom');
    expect(listed()).toEqual(['Team Notes']);
    show('All');
    expect(listed()).toHaveLength(4);
  });

  it("count a lapsed account of the caller's own as not connected, whatever is shared beside it", async () => {
    await openAll([connection({ state: 'expired' }), theirs]);
    show('Connected');
    expect(screen.getByText('No connectors match.')).toBeInTheDocument();
  });

  it('keep one category', async () => {
    await openAll();
    fireEvent.click(screen.getByRole('combobox', { name: 'Category' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Other' }));
    expect(listed()).toEqual(['Team Notes']);
  });
});

describe("what stands in the rows' place", () => {
  it.each(['listConnectors', 'listConnections'] as const)(
    'is their outline while %s is out',
    async (read) => {
      renderPage({
        ...listing([files]),
        [read]: vi.fn(() => new Promise<never>(() => undefined)),
      });
      await readsDelivered();
      expect(screen.getByTestId('connectors-loading')).toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    },
  );

  it('says how connectors come where there is none, with no filter', async () => {
    renderPage({});
    const empty = (await screen.findByText('No connectors yet.')).closest('[role="status"]');
    expect(empty).toHaveTextContent(
      'Administrators install connectors from the marketplace; anyone with write access adds a custom connector.',
    );
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('says a failed read, and reads again at Retry', async () => {
    renderPage({
      listConnectors: vi
        .fn()
        .mockRejectedValueOnce(new Error('connectors down'))
        .mockResolvedValue(connectorsAnswer([files])),
    });
    expect(
      await screen.findByText('Could not load the connectors: connectors down'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await rowsRead();
    expect(listed()).toEqual(['Acme Files']);
  });

  it('says a refused read', async () => {
    renderPage({ listConnectors: vi.fn().mockRejectedValue(new ApiError('forbidden', 403)) });
    expect(await screen.findByText('Connectors are not available')).toBeInTheDocument();
  });

  it.each([
    ['failed', new Error('store down'), 'Could not load your connections: store down'],
    ['refused', new ApiError('forbidden', 403), 'Your connections are not available'],
  ])(
    'leaves the rows, saying neither connected nor not, where the connections are %s',
    async (_how, error, said) => {
      renderPage({ ...listing([files]), listConnections: vi.fn().mockRejectedValue(error) });
      expect(await screen.findByText(said)).toBeInTheDocument();
      expect(cell('Acme Files', 'Your account')).toHaveTextContent('—');
      expect(cell('Acme Files', 'Shared')).toHaveTextContent('—');
      expect(screen.getByRole('link', { name: 'Details: Acme Files' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Connect/ })).not.toBeInTheDocument();
    },
  );
});

describe('on a phone', () => {
  it('each connector is a card of the same parts, in one list', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 639px)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderPage(listing([files, notes], [connection(), theirs]));
    const list = within(await screen.findByRole('list', { name: 'Connectors' }));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const [first, ...more] = list.getAllByRole('listitem');
    expect(more).toHaveLength(1);
    if (first === undefined) throw new Error('no card');
    const card = within(first);
    expect(card.getByRole('link', { name: 'Acme Files' })).toBeInTheDocument();
    expect(card.getByText('Marketplace · acme/files')).toBeInTheDocument();
    expect(card.getByText('Your account')).toBeInTheDocument();
    expect(card.getByText('alice@acme.example')).toBeInTheDocument();
    expect(card.getByText('Shared · bob@acme.example')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Actions for Acme Files' })).toBeInTheDocument();
  });
});
