/**
 * The My things page over `GET /api/ownership/my-things`: what each row reads, the kind
 * filter, the pages, the read's states, the share act each row is offered and the routes it
 * sends to.
 */
import {
  type ApiClient,
  ApiError,
  type MeProjection,
  type MyThing,
  type MyThingKind,
  type MyThingsPage as MyThingsPageView,
} from '@tai42/api-client';
import { ApiProvider, AuthProvider, CapabilityProvider, ThemeProvider } from '@tai42/studio-sdk';
import { cancelDialog, heldWrite, refocusWindow, refusalReaders } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MyThingsPage } from './MyThingsPage';

const PRESETS: MyThingKind = {
  kind: 'presets',
  noun: { one: 'preset', many: 'presets' },
  share_route: '/api/presets/{name}/share',
};
const SESSIONS: MyThingKind = {
  kind: 'sessions',
  noun: { one: 'session', many: 'sessions' },
  share_route: null,
};
const KINDS = [PRESETS, SESSIONS];

function preset(name: string, overrides: Partial<MyThing> = {}): MyThing {
  return {
    kind: PRESETS.kind,
    noun: PRESETS.noun,
    name,
    label: name,
    enabled: true,
    shared_with: null,
    share_path: `/api/presets/${name}/share`,
    unshare_path: `/api/presets/${name}/unshare`,
    ...overrides,
  };
}

const SESSION: MyThing = {
  kind: SESSIONS.kind,
  noun: SESSIONS.noun,
  name: 's-1',
  label: 'assistant, 3 May',
  enabled: true,
  shared_with: null,
  share_path: null,
  unshare_path: null,
};

const page = (
  items: readonly MyThing[],
  next: MyThingsPageView['next'] = null,
): MyThingsPageView => ({ kinds: KINDS, items: [...items], next });

const MEMBER: MeProjection = {
  access_control_enabled: true,
  user_id: 'u-alice',
  owner_user_id: null,
  principal: null,
  admin: false,
  public_resource_id: 'public',
  scopes: [],
  routes: [{ path: '/api/presets/{name}/share', methods: ['POST'] }],
  route_patterns: [],
  sub_mcp: [],
  tools: [],
  mintable: false,
};

type ListMyThings = ApiClient['listMyThings'];

function renderPage(
  listMyThings: ListMyThings,
  { projection = MEMBER, ...client }: Partial<ApiClient> & { projection?: MeProjection } = {},
): void {
  globalThis.sessionStorage.setItem('tai-studio.apiKey', 'sk-test');
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const api = {
    ...refusalReaders,
    getMe: () => Promise.resolve(projection),
    listPrincipals: () => Promise.resolve([]),
    getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
    listMyThings,
    ...client,
  } as unknown as ApiClient;
  const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={api}>
          <CapabilityProvider>
            <ThemeProvider>{children}</ThemeProvider>
          </CapabilityProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
  render(<MyThingsPage search={{}} />, { wrapper });
}

const listing = (...items: MyThing[]) => vi.fn<ListMyThings>(() => Promise.resolve(page(items)));

async function rowOf(text: string): Promise<HTMLElement> {
  const row = (await screen.findByText(text)).closest('tr');
  if (row === null) throw new Error(`no row for ${text}`);
  return row;
}

async function openShare(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(await screen.findByRole('button', { name: `Actions for ${label}` }));
  await user.click(screen.getByRole('menuitem', { name: 'Share…' }));
  return screen.findByRole('dialog', { name: `Share ${label}` });
}

async function pickKind(user: ReturnType<typeof userEvent.setup>, label: string): Promise<void> {
  await user.click(screen.getByRole('combobox', { name: 'Kind' }));
  await user.click(await screen.findByRole('option', { name: label }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.sessionStorage.clear();
});

describe('MyThingsPage: the list', () => {
  it('is headed by its name and what it lists', async () => {
    renderPage(listing(preset('digest')));
    expect(screen.getByRole('heading', { level: 1, name: 'My things' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Everything you own, of every kind, and who it is shared with. A thing is edited where it was made.',
      ),
    ).toBeInTheDocument();
    await rowOf('digest');
  });

  it.each([
    [null, 'Private'],
    ['*' as const, 'Everyone'],
    [['u-bob'], '1 person'],
    [['u-bob', 'u-carol'], '2 people'],
  ])('reads a thing shared with %j as %s', async (shared_with, words) => {
    renderPage(listing(preset('digest', { shared_with })));
    const cells = within(await rowOf('digest')).getAllByRole('cell');
    expect(cells[0]).toHaveTextContent('preset');
    expect(cells[2]).toHaveTextContent(words);
  });

  it('shows the name under the label where the two differ, and once where they do not', async () => {
    renderPage(listing(preset('digest'), SESSION));
    const session = within(await rowOf(SESSION.label)).getAllByRole('cell')[1];
    expect(session).toHaveTextContent('assistant, 3 Mays-1');
    expect(within(await rowOf('digest')).getAllByRole('cell')[1]).toHaveTextContent(/^digest$/);
  });

  it('badges a disabled thing alone', async () => {
    renderPage(listing(preset('digest'), preset('relay', { enabled: false })));
    expect(
      within(await rowOf('relay')).getByText('Disabled by an administrator'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Disabled by an administrator')).toHaveLength(1);
  });

  it('draws one card per thing on a phone, with the same facts and acts', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderPage(listing(preset('digest', { shared_with: '*' })));
    const card = within(await screen.findByRole('list', { name: 'My things' })).getByRole(
      'listitem',
    );
    expect(card).toHaveTextContent('preset');
    expect(card).toHaveTextContent('digest');
    expect(card).toHaveTextContent('Shared with: Everyone');
    expect(
      await within(card).findByRole('button', { name: 'Actions for digest' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('MyThingsPage: the pages and the kinds', () => {
  it('shows more from the cursor the server answered, until it answers none', async () => {
    const next = { kind: 'presets', name: 'digest' };
    const listMyThings = vi.fn<ListMyThings>((query) =>
      Promise.resolve(
        query?.after_name === undefined ? page([preset('digest')], next) : page([preset('relay')]),
      ),
    );
    renderPage(listMyThings);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Show more' }));
    await rowOf('relay');
    await rowOf('digest');
    expect(listMyThings.mock.calls[1]?.[0]).toEqual({
      kind: undefined,
      after_kind: 'presets',
      after_name: 'digest',
    });
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('offers the next page of a page that holds no thing', async () => {
    renderPage(() => Promise.resolve(page([], { kind: 'presets', name: 'digest' })));
    expect(await screen.findByRole('button', { name: 'Show more' })).toBeInTheDocument();
    expect(screen.queryByText('You own nothing yet.')).toBeNull();
  });

  it('keeps the rows where the next page fails, and reads that page again on Retry', async () => {
    const user = userEvent.setup();
    let failing = true;
    renderPage((query) => {
      if (query?.after_name === undefined) {
        return Promise.resolve(page([preset('digest')], { kind: 'presets', name: 'digest' }));
      }
      return failing
        ? Promise.reject(new ApiError('the store is unavailable', 503))
        : Promise.resolve(page([preset('relay')]));
    });
    await user.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('the store is unavailable');
    await rowOf('digest');
    failing = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await rowOf('relay');
  });

  it('asks the server for the picked kind, and for every kind again', async () => {
    const user = userEvent.setup();
    const listMyThings = vi.fn<ListMyThings>((query) =>
      Promise.resolve(page(query?.kind === 'sessions' ? [SESSION] : [preset('digest'), SESSION])),
    );
    renderPage(listMyThings);
    await rowOf('digest');
    await user.click(screen.getByRole('combobox', { name: 'Kind' }));
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'All kinds',
      'preset',
      'session',
    ]);
    await user.click(screen.getByRole('option', { name: 'session' }));
    await waitFor(() => {
      expect(screen.queryByText('digest')).toBeNull();
    });
    await rowOf(SESSION.label);
    expect(listMyThings.mock.lastCall?.[0]).toMatchObject({ kind: 'sessions' });
    await pickKind(user, 'All kinds');
    await rowOf('digest');
  });
});

describe("MyThingsPage: the read's states", () => {
  it('draws five skeleton rows while the first page loads', async () => {
    renderPage(() => new Promise(() => undefined));
    expect((await screen.findByTestId('my-things-loading')).children).toHaveLength(5);
  });

  it('says nothing is owned, and under a kind that none of it is', async () => {
    const user = userEvent.setup();
    renderPage(listing());
    expect(await screen.findByText('You own nothing yet.')).toBeInTheDocument();
    await pickKind(user, 'preset');
    expect(await screen.findByText('You own no presets.')).toBeInTheDocument();
  });

  it("shows the read's error with Retry, the picked kind still named and left", async () => {
    const user = userEvent.setup();
    let failing = true;
    renderPage((query) =>
      query?.kind !== undefined && failing
        ? Promise.reject(new ApiError('the store is unavailable', 503))
        : Promise.resolve(page([preset('digest')])),
    );
    await rowOf('digest');
    await pickKind(user, 'preset');
    expect(await screen.findByRole('alert')).toHaveTextContent('the store is unavailable');
    expect(screen.getByRole('combobox', { name: 'Kind' })).toHaveTextContent('preset');
    await pickKind(user, 'All kinds');
    await rowOf('digest');
    await pickKind(user, 'preset');
    failing = false;
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    await rowOf('digest');
  });

  it('keeps the rows and says so where a re-read fails', async () => {
    const listMyThings = listing(preset('digest'));
    renderPage(listMyThings);
    await rowOf('digest');
    listMyThings.mockRejectedValue(new ApiError('the store is unavailable', 503));
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh my things: the store is unavailable'),
    ).toBeInTheDocument();
    await rowOf('digest');
  });
});

describe('MyThingsPage: Share…', () => {
  it("is offered where the caller's access reaches the kind's share route alone", async () => {
    renderPage(listing(preset('digest'), SESSION));
    expect(await screen.findByRole('button', { name: 'Actions for digest' })).toBeInTheDocument();
    expect(within(await rowOf(SESSION.label)).queryByRole('button')).toBeNull();
  });

  it('is offered on nothing to a caller whose access does not reach it', async () => {
    const getMe = vi.fn(() => Promise.resolve({ ...MEMBER, routes: [] }));
    renderPage(listing(preset('digest')), { getMe });
    await rowOf('digest');
    await waitFor(() => {
      expect(getMe).toHaveBeenCalled();
    });
    expect(screen.queryByRole('button', { name: 'Actions for digest' })).toBeNull();
  });

  it("posts to the row's own share path, closes and reads the page again", async () => {
    const user = userEvent.setup();
    let shared = false;
    const shareMyThing = vi.fn<ApiClient['shareMyThing']>(() => {
      shared = true;
      return Promise.resolve({});
    });
    renderPage(
      () => Promise.resolve(page([preset('digest', { shared_with: shared ? '*' : null })])),
      { shareMyThing },
    );
    const dialog = await openShare(user, 'digest');
    expect(dialog).toHaveAccessibleDescription('Your sessions and connections are never shared.');
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(shareMyThing).toHaveBeenCalledExactlyOnceWith('/api/presets/digest/share', {
      with: '*',
    });
    expect(within(await rowOf('digest')).getByText('Everyone')).toBeInTheDocument();
  });

  it("posts to the row's own unshare path", async () => {
    const user = userEvent.setup();
    const unshareMyThing = vi.fn<ApiClient['unshareMyThing']>(() => Promise.resolve({}));
    renderPage(listing(preset('digest', { shared_with: '*' })), { unshareMyThing });
    const dialog = await openShare(user, 'digest');
    await user.click(within(dialog).getByRole('button', { name: 'Unshare' }));
    await waitFor(() => {
      expect(unshareMyThing).toHaveBeenCalledExactlyOnceWith('/api/presets/digest/unshare');
    });
  });

  it('keeps a refused share in its dialog, which follows the re-read', async () => {
    const user = userEvent.setup();
    let landed = false;
    renderPage(
      () => Promise.resolve(page([preset('digest', { shared_with: landed ? '*' : null })])),
      {
        shareMyThing: () => {
          landed = true;
          return Promise.reject(new ApiError('the gateway timed out', 504));
        },
      },
    );
    const dialog = await openShare(user, 'digest');
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(await within(dialog).findByText(/the gateway timed out/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Unshare' })).toBeInTheDocument();
  });

  it('says a refusal on the page once its dialog is gone, until the next share opens', async () => {
    const user = userEvent.setup();
    const share = heldWrite();
    renderPage(listing(preset('digest')), { shareMyThing: share.write });
    const dialog = await openShare(user, 'digest');
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await share.refuse(new ApiError('no principal u-9', 404));
    expect(await screen.findByText(/no principal u-9/)).toBeInTheDocument();
    await cancelDialog(await openShare(user, 'digest'));
    expect(screen.queryByText(/no principal u-9/)).toBeNull();
  });
});
