/** The Apps tab on the Agents page: its states, its table, its search, its acts and an app's page. */
import { type ApiClient, ApiError, type PublicationEntry } from '@tai42/api-client';
import type { RouteSearch } from '@tai42/studio-sdk';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { appsTab, type AppsTabPieces } from './apps-tab';
import {
  AgentsPage,
  fullProjection,
  limits,
  renderWithProviders,
  scopedProjection,
  stubClient,
} from './test-utils';

const NO_GRANT = 'Creating apps is outside your access — it needs write access to publications.';
const OFF_TEXT = 'publishing requires TAI_PUBLIC_BASE_URL to be set';
const REFUSED = new ApiError('store down', 503);

function app(overrides: Partial<PublicationEntry> = {}): PublicationEntry {
  return {
    name: 'board',
    kind: 'app',
    owner: 'u-test',
    owner_display_name: 'Alice',
    visibility: 'private',
    shared_with: null,
    enabled: true,
    address: 'https://board.example.com',
    domain: null,
    live_version: 2,
    files: { count: 2, bytes: 640 },
    test_version: null,
    app_state: 'up',
    ...overrides,
  };
}

const APPS = [
  app(),
  app({ name: 'desk', address: 'https://desk.example.com', test_version: 3, app_state: 'asleep' }),
];

/** A member who reads publications, and what `routes` adds. */
const member = (...routes: ReturnType<typeof fullProjection>['routes']) =>
  scopedProjection({ routes: [{ path: '/api/publications', methods: ['GET'] }, ...routes] });

/** Stand-ins of the publishing feature's pieces, each act of theirs a button. */
function pieces() {
  const refusal = { error: REFUSED, scope: 'write', about: 'write the app' };
  // What a dialog was handed, for an end that comes once it is gone.
  const handed: { created?: (name: string) => void; failed?: () => void } = {};
  const drawn: AppsTabPieces = {
    NewPublicationDialog: ({ kind, onCreated, onFailed, onClose }) => {
      handed.created = onCreated;
      handed.failed = () => {
        onFailed(refusal);
      };
      return (
        <div role="dialog" aria-label={`New ${kind}`}>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      );
    },
    DeletePublicationDialog: ({ name, onFailed, onClose }) => {
      handed.failed = () => {
        onFailed(refusal);
      };
      return (
        <div role="dialog" aria-label={`Delete ${name}?`}>
          <button type="button" onClick={onClose}>
            Keep it
          </button>
        </div>
      );
    },
    PublicationPage: ({ name, back, titleRef, onRenamed, onDeleted }) => (
      <>
        <h1 ref={titleRef} tabIndex={-1}>
          {name}
        </h1>
        <p>{`${back.label}: ${back.to} ${JSON.stringify(back.search)}`}</p>
        <button
          type="button"
          onClick={() => {
            onRenamed('journal');
          }}
        >
          Rename
        </button>
        <button type="button" onClick={onDeleted}>
          Delete
        </button>
      </>
    ),
  };
  return { tab: appsTab(drawn), handed };
}

function renderApps({
  search = {},
  client = {},
  projection = fullProjection(),
}: {
  readonly search?: RouteSearch<'agents'>;
  readonly client?: Partial<ApiClient>;
  readonly projection?: ReturnType<typeof fullProjection>;
} = {}) {
  const { tab, handed } = pieces();
  const rendered = renderWithProviders(
    <AgentsPage search={{ tab: 'apps', ...search }} apps={tab} />,
    stubClient({ listPublications: () => Promise.resolve({ items: APPS }), ...client }),
    { projection },
  );
  return { ...rendered, handed };
}

const shownNames = () =>
  screen.getAllByRole('link', { name: /^Open app / }).map((link) => link.textContent);
const cellsOf = (name: string) => {
  const row = screen.getByRole('link', { name: `Open app ${name}` }).closest('tr');
  if (row === null) throw new Error(`no row of ${name}`);
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
};
const searchBox = () => screen.findByRole('searchbox', { name: 'Search apps by name' });

afterEach(() => {
  globalThis.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('the Apps tab: its states', () => {
  it('is a skeleton while the list is read', async () => {
    renderApps({ client: { listPublications: () => new Promise(() => undefined) } });
    expect(await screen.findByTestId('apps-loading')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New app…' })).toBeNull();
  });

  it('is the off note alone, in the server’s words, while publishing is off', async () => {
    renderApps({
      client: {
        listPublications: () =>
          Promise.reject(new ApiError(OFF_TEXT, 501, 'publishing-not-configured')),
      },
    });
    expect(await screen.findByText('Publishing is not configured')).toBeInTheDocument();
    expect(screen.getByText(OFF_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a failed read with Retry', async () => {
    const user = userEvent.setup();
    const listPublications = vi
      .fn<ApiClient['listPublications']>()
      .mockRejectedValueOnce(REFUSED)
      .mockResolvedValue({ items: APPS });
    renderApps({ client: { listPublications } });
    expect(await screen.findByRole('alert')).toHaveTextContent('store down');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Open app board' })).toBeVisible();
  });

  it('says how to make the first one where no publication is an app', async () => {
    const items = [app({ name: 'notes', kind: 'files', app_state: null })];
    renderApps({ client: { listPublications: () => Promise.resolve({ items }) } });
    expect(await screen.findByText('No apps yet.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Publish a folder of a session as an app, or create one here and publish into it later.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'New app…' })).toBeInTheDocument();
  });

  it('draws the line in place of "New app…" for a caller who may not create', async () => {
    renderApps({ projection: member() });
    expect(await screen.findByText(NO_GRANT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New app…' })).toBeNull();
    expect(shownNames()).toEqual(['board', 'desk']);
  });

  it('says the apps against their limit under the title', async () => {
    const held = { ...limits(), max_apps: { limit: 5, used: 2 } };
    renderApps({ client: { getMyLimits: () => Promise.resolve(held) } });
    expect(await screen.findByText('2 of 5 apps')).toBeInTheDocument();
  });
});

describe('the Apps tab: its table', () => {
  it('lists the apps alone under the columns, a test version beside the live one', async () => {
    const files = app({ name: 'notes', kind: 'files', app_state: null });
    renderApps({
      client: { listPublications: () => Promise.resolve({ items: [files, ...APPS] }) },
    });
    await screen.findByRole('link', { name: 'Open app board' });
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Name',
      'Address',
      'Version',
      'App',
      'Visibility',
      'Actions',
    ]);
    expect(shownNames()).toEqual(['board', 'desk']);
    expect(cellsOf('board').slice(0, 5)).toEqual([
      'board',
      'https://board.example.com',
      'v2',
      'Up',
      'Private',
    ]);
    expect(cellsOf('desk').slice(2, 4)).toEqual(['v2test v3', 'Asleep']);
    const address = screen.getByRole('link', { name: 'https://board.example.com' });
    expect(address).toHaveAttribute('target', '_blank');
  });

  it.each([
    ['Nothing published', { app_state: 'nothing published' }],
    ['Asleep', { app_state: 'asleep' }],
    ['Starting', { app_state: 'starting' }],
    ['Up', { app_state: 'up' }],
    ['Failed', { app_state: 'failed' }],
    ['Disabled', { app_state: 'up', enabled: false }],
  ] as const)('says "%s" of an app', async (word, state) => {
    renderApps({ client: { listPublications: () => Promise.resolve({ items: [app(state)] }) } });
    await screen.findByRole('link', { name: 'Open app board' });
    expect(cellsOf('board')[3]).toBe(word);
  });

  it("opens an app's page from its name and from its row, the search kept", async () => {
    const user = userEvent.setup();
    const { navigate } = renderApps({ search: { q: 'boa' } });
    const link = await screen.findByRole('link', { name: 'Open app board' });
    expect(link).toHaveAttribute('href', '/agents?tab=apps&q=boa&app=board');
    await user.click(screen.getByRole('cell', { name: 'Up' }));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('agents', {
      tab: 'apps',
      q: 'boa',
      app: 'board',
    });
  });
});

describe('the Apps tab: its search', () => {
  it('narrows by name as it is typed, and writes the address on Enter', async () => {
    const user = userEvent.setup();
    const { navigate } = renderApps();
    await user.type(await searchBox(), 'DES');
    expect(shownNames()).toEqual(['desk']);
    expect(navigate).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      'agents',
      { tab: 'apps', q: 'DES' },
      { replace: true },
    );
  });

  it('says that nothing matches and clears the search', async () => {
    const user = userEvent.setup();
    const { navigate } = renderApps({ search: { q: 'absent' } });
    expect(await screen.findByText('No apps match these filters.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('agents', { tab: 'apps' });
    expect(await searchBox()).toHaveValue('');
    expect(shownNames()).toEqual(['board', 'desk']);
  });
});

describe('the Apps tab: its acts', () => {
  const itemsOf = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
    return (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
  };
  const DELETE = { path: '/api/publications/{name}', methods: ['DELETE'] };

  it.each([
    ['its owner', member(DELETE), 'u-test', ['Open', 'Delete…']],
    ['its owner with no grant to delete', member(), 'u-test', ['Open']],
    ['a person it is shared with', member(DELETE), 'u-bob', ['Open']],
  ])("offers %s the menu's acts", async (_who, projection, owner, items) => {
    const user = userEvent.setup();
    const list = { items: [app({ owner })] };
    renderApps({ projection, client: { listPublications: () => Promise.resolve(list) } });
    expect(await itemsOf(user, 'board')).toEqual(items);
  });

  it('opens the address in a new tab', async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    renderApps();
    await itemsOf(user, 'board');
    await user.click(screen.getByRole('menuitem', { name: 'Open' }));
    expect(open).toHaveBeenCalledExactlyOnceWith(
      'https://board.example.com',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it("opens the delete of the row's app, and says a refusal once it is closed", async () => {
    const user = userEvent.setup();
    const { handed } = renderApps();
    await itemsOf(user, 'desk');
    await user.click(screen.getByRole('menuitem', { name: 'Delete…' }));
    expect(await screen.findByRole('dialog', { name: 'Delete desk?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => {
      handed.failed?.();
    });
    expect(await screen.findByText(/store down/)).toBeInTheDocument();
  });

  it('goes to the page of an app it created', async () => {
    const user = userEvent.setup();
    const { navigate, handed } = renderApps();
    await user.click(await screen.findByRole('button', { name: 'New app…' }));
    expect(screen.getByRole('dialog', { name: 'New app' })).toBeInTheDocument();
    act(() => {
      handed.created?.('journal');
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('agents', { tab: 'apps', app: 'journal' });
  });

  it('stays where the person is when a create ends after its dialog was left', async () => {
    const user = userEvent.setup();
    const { navigate, handed } = renderApps();
    await user.click(await screen.findByRole('button', { name: 'New app…' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    act(() => {
      handed.created?.('journal');
    });
    expect(navigate).not.toHaveBeenCalled();
    act(() => {
      handed.failed?.();
    });
    expect(await screen.findByText(/store down/)).toBeInTheDocument();
  });
});

describe("the Apps tab: an app's page", () => {
  it('stands in place of the tabs, its way back to the list as it was searched', async () => {
    const listPublications = vi.fn(() => Promise.resolve({ items: APPS }));
    renderApps({ search: { q: 'boa', app: 'board' }, client: { listPublications } });
    expect(await screen.findByRole('heading', { level: 1, name: 'board' })).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByText('Back to apps: agents {"tab":"apps","q":"boa"}')).toBeInTheDocument();
    expect(listPublications).not.toHaveBeenCalled();
  });

  it.each([
    ['a rename', 'Rename', { tab: 'apps', q: 'boa', app: 'journal' }],
    ['a delete', 'Delete', { tab: 'apps', q: 'boa' }],
  ])('leaves the old address behind after %s', async (_what, press, next) => {
    const user = userEvent.setup();
    const { navigate } = renderApps({ search: { q: 'boa', app: 'board' } });
    await user.click(await screen.findByRole('button', { name: press }));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('agents', next, { replace: true });
  });
});
