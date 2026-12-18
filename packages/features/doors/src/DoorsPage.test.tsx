/**
 * The Doors page over `GET /api/doors`: the table of every registered door with its
 * labels, a link for a page the Studio holds and the token for one it does not, the
 * loading skeleton and the failed read with Retry.
 */
import { type ApiClient, ApiError, type DoorDeclaration } from '@tai42/api-client';
import { ApiProvider, NavigationProvider, type RouteToken, ThemeProvider } from '@tai42/studio-sdk';
import { refocusWindow } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DoorsPage } from './DoorsPage';

function renderPage(listDoors: ApiClient['listDoors']): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const client = { listDoors } as unknown as ApiClient;
  const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <ApiProvider value={client}>
        <ThemeProvider>
          <NavigationProvider
            value={{
              navigate: vi.fn(),
              resolvePath: (token: RouteToken) => `/${token}`,
              navigatePlugin: vi.fn(),
              resolvePluginPath: () => '/x',
            }}
          >
            {children}
          </NavigationProvider>
        </ThemeProvider>
      </ApiProvider>
    </QueryClientProvider>
  );
  render(<DoorsPage search={{}} />, { wrapper });
}

const DOORS: DoorDeclaration[] = [
  {
    name: 'api:conversations-messages',
    identity: 'record',
    thread: 'session',
    may_start: ['tool-run', 'model-call'],
    studio_page: 'conversations',
    owner: 'the conversations feature',
  },
  {
    name: 'api:sessions',
    identity: 'caller',
    thread: 'session',
    may_start: [],
    studio_page: 'sessions',
    owner: 'the sessions operation',
  },
  {
    name: 'channel:relay',
    identity: 'record',
    thread: 'session',
    may_start: [],
    studio_page: 'relayLines',
    owner: 'the relay plugin',
  },
  {
    name: 'system',
    identity: 'platform',
    thread: 'one-shot',
    may_start: ['tool-run'],
    studio_page: null,
    owner: 'the app lifecycle',
  },
];

function rowOf(name: string): HTMLElement {
  const row = screen.getByText(name).closest('tr');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
}

function cellOf(name: string, column: number): HTMLElement {
  const cell = within(rowOf(name)).getAllByRole('cell')[column];
  if (cell === undefined) throw new Error(`no cell ${String(column)} for ${name}`);
  return cell;
}

describe('DoorsPage', () => {
  it('heads the page with its title and the one line under it', async () => {
    renderPage(() => Promise.resolve({ doors: DOORS }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Doors' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Every place a request — or a start no request makes — enters the platform. The identity column says who an act through that door runs as.',
      ),
    ).toBeInTheDocument();
  });

  it('lists each door in the registry order under the six columns', async () => {
    renderPage(() => Promise.resolve({ doors: DOORS }));

    await screen.findByText('api:conversations-messages');
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Name',
      'Identity',
      'Thread',
      'May start',
      'Studio page',
      'Registered by',
    ]);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0]?.textContent)).toEqual([
      'api:conversations-messages',
      'api:sessions',
      'channel:relay',
      'system',
    ]);
  });

  it('labels the identity and the thread, and draws each run it may start as a chip', async () => {
    renderPage(() => Promise.resolve({ doors: DOORS }));

    await screen.findByText('system');
    const cells = within(rowOf('api:conversations-messages')).getAllByRole('cell');
    expect(cells[1]).toHaveTextContent('Record');
    expect(cells[2]).toHaveTextContent('Session');
    expect(
      within(cellOf('api:conversations-messages', 3)).getByText('tool-run'),
    ).toBeInTheDocument();
    expect(
      within(cellOf('api:conversations-messages', 3)).getByText('model-call'),
    ).toBeInTheDocument();
    expect(cells[5]).toHaveTextContent('the conversations feature');
    const platform = within(rowOf('system')).getAllByRole('cell');
    expect(platform[1]).toHaveTextContent('Platform');
    expect(platform[2]).toHaveTextContent('One-shot');
  });

  it('links a page the Studio holds by its label, and names one it does not hold', async () => {
    renderPage(() => Promise.resolve({ doors: DOORS }));

    await screen.findByText('system');
    expect(
      within(rowOf('api:conversations-messages')).getByRole('link', { name: 'Conversations' }),
    ).toHaveAttribute('href', '/conversations');
    expect(within(rowOf('api:sessions')).getByRole('link', { name: 'Sessions' })).toHaveAttribute(
      'href',
      '/sessions',
    );
    const relay = within(rowOf('channel:relay')).getAllByRole('cell');
    expect(relay[4]).toHaveTextContent('relayLines (no page)');
    expect(within(cellOf('channel:relay', 4)).queryByRole('link')).toBeNull();
    expect(relay[3]).toHaveTextContent('—');
    expect(within(rowOf('system')).getAllByRole('cell')[4]).toHaveTextContent('—');
  });

  it('shows the skeleton while the registry loads', () => {
    renderPage(() => new Promise<never>(() => undefined));

    expect(screen.getByRole('heading', { level: 1, name: 'Doors' })).toBeInTheDocument();
    expect(document.querySelector('.tai-skeleton')).not.toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it("keeps the doors over a failed re-read, said on the page's line under its header", async () => {
    const listDoors = vi
      .fn<ApiClient['listDoors']>()
      .mockResolvedValueOnce({ doors: DOORS })
      .mockRejectedValue(new ApiError('the registry is unavailable', 503));
    renderPage(listDoors);
    expect(await screen.findByText('api:sessions')).toBeInTheDocument();
    refocusWindow();
    const line = await screen.findByText('Could not refresh doors: the registry is unavailable');
    const heading = screen.getByRole('heading', { level: 1, name: 'Doors' });
    expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('api:sessions')).toBeInTheDocument();
  });

  it("shows the server's text and Retry on a failed read, and reads again on Retry", async () => {
    const user = userEvent.setup();
    const listDoors = vi
      .fn<ApiClient['listDoors']>()
      .mockRejectedValueOnce(new ApiError('the registry is unavailable', 503))
      .mockResolvedValue({ doors: DOORS });
    renderPage(listDoors);

    expect(await screen.findByRole('alert')).toHaveTextContent('the registry is unavailable');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('api:sessions')).toBeInTheDocument();
    expect(listDoors).toHaveBeenCalledTimes(2);
  });
});
