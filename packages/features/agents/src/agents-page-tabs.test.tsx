/** The Agents page's tabs: what the page draws of each, and what moving between them does. */
import { ApiError } from '@tai42/api-client';
import type { HandedTabProps, WriteLineEnds } from '@tai42/studio-sdk';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  AgentsPage,
  handedTab,
  renderWithProviders,
  scopedProjection,
  stubClient,
} from './test-utils';

const user = userEvent.setup({ delay: null });

const tabNames = () => screen.getAllByRole('tab').map((tab) => tab.textContent);

/** A Sessions tab that gives a test the page's ends of a write. */
function tabWithEnds() {
  const given: { ends?: WriteLineEnds } = {};
  const Content = ({ ends }: HandedTabProps) => {
    given.ends = ends;
    return null;
  };
  const refuse = () => {
    act(() => {
      given.ends?.failed({
        error: new ApiError('the store is away', 503),
        scope: 'open session',
        about: 'open session',
      });
    });
  };
  return { sessions: handedTab('sessions', { Content }), refuse };
}

describe('the Agents page', () => {
  it('draws the header of the tab on screen and its content alone', async () => {
    renderWithProviders(<AgentsPage search={{ tab: 'sessions' }} />, stubClient());

    expect(await screen.findByText('sessions content')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Agents' })).toBeInTheDocument();
    expect(screen.getByText('sessions limit line')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'sessions action' })).toBeInTheDocument();
    expect(tabNames()).toEqual(['Agents', 'Sessions', 'Apps']);
    expect(screen.queryByText('apps content')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New agent' })).toBeNull();
  });

  it('reads no agents on another tab', async () => {
    const listAgents = vi.fn(() => Promise.resolve({ items: [], total: 0 }));
    const { rerender } = renderWithProviders(
      <AgentsPage search={{}} />,
      stubClient({ listAgents }),
    );
    await screen.findByText('No agents yet. Create one to open sessions from it.');
    listAgents.mockClear();

    rerender(<AgentsPage search={{ tab: 'apps' }} />);
    expect(await screen.findByText('apps content')).toBeInTheDocument();
    expect(listAgents).not.toHaveBeenCalled();
  });

  it('opens on the first covered tab, the others out of sight', async () => {
    renderWithProviders(<AgentsPage search={{}} />, stubClient(), {
      projection: scopedProjection({
        routes: [
          { path: '/api/sessions', methods: ['GET'] },
          { path: '/api/publications', methods: ['GET'] },
        ],
      }),
    });

    expect(await screen.findByText('sessions content')).toBeInTheDocument();
    expect(tabNames()).toEqual(['Sessions', 'Apps']);
  });

  it.each([
    ['Sessions', { q: 'wri' }, { tab: 'sessions' }],
    ['Agents', { tab: 'sessions', agent: 'writer' }, {}],
  ] as const)('a press on %s leaves the other members behind', async (name, search, next) => {
    const { navigate } = renderWithProviders(<AgentsPage search={search} />, stubClient());
    await user.click(await screen.findByRole('tab', { name }));
    expect(navigate).toHaveBeenLastCalledWith('agents', next);
  });

  it.each([
    ['sessions item', { tab: 'sessions', session: 's-1' }],
    ['apps item', { tab: 'apps', app: 'site' }],
    ['writer', { agent: 'writer' }],
    ['New agent', { create: true }],
  ] as const)('puts the page "%s" in place of the header and the tabs', async (title, search) => {
    renderWithProviders(<AgentsPage search={search} />, stubClient());
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it("keeps what an app's page holds as the address takes the app's new name", async () => {
    const apps = handedTab('apps', { Page: () => <input aria-label="Unsaved setting" /> });
    const { rerender } = renderWithProviders(
      <AgentsPage search={{ tab: 'apps', app: 'site' }} apps={apps} />,
      stubClient(),
    );
    await user.type(await screen.findByRole('textbox', { name: 'Unsaved setting' }), 'kept');

    rerender(<AgentsPage search={{ tab: 'apps', app: 'site-two' }} apps={apps} />);
    expect(screen.getByRole('textbox', { name: 'Unsaved setting' })).toHaveValue('kept');
  });

  it("carries no draft from one agent's editor to another's", async () => {
    const { rerender } = renderWithProviders(
      <AgentsPage search={{ agent: 'planner' }} />,
      stubClient(),
    );
    await screen.findByRole('textbox', { name: 'Agent file' });
    rerender(<AgentsPage search={{ agent: 'writer' }} />);
    await user.type(await screen.findByRole('textbox', { name: 'Agent file' }), ' Twice.');

    rerender(<AgentsPage search={{ agent: 'planner' }} />);
    expect(screen.getByRole('textbox', { name: 'Agent file' })).toHaveValue('Write the notes.');
  });
});

describe('the focus on the Agents page', () => {
  it('stays where the page opened', async () => {
    renderWithProviders(<AgentsPage search={{ agent: 'writer' }} />, stubClient());
    await screen.findByRole('heading', { level: 1, name: 'writer' });
    expect(document.body).toHaveFocus();
  });

  it('goes to the title of the item opened, and of the tab it is left for', async () => {
    const { rerender } = renderWithProviders(
      <AgentsPage search={{ tab: 'sessions' }} />,
      stubClient(),
    );
    await screen.findByText('sessions content');

    rerender(<AgentsPage search={{ tab: 'sessions', session: 's-1' }} />);
    expect(screen.getByRole('heading', { level: 1, name: 'sessions item' })).toHaveFocus();
    rerender(<AgentsPage search={{ agent: 'writer' }} />);
    expect(screen.getByRole('heading', { level: 1, name: 'writer' })).toHaveFocus();
    rerender(<AgentsPage search={{ tab: 'sessions' }} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Agents' })).toHaveFocus();
  });

  it('stays on the tab list as the arrow keys move along it', async () => {
    const { navigate, rerender } = renderWithProviders(<AgentsPage search={{}} />, stubClient());
    navigate.mockImplementation((_to: string, search: { tab?: 'sessions' | 'apps' }) => {
      rerender(<AgentsPage search={search} />);
    });
    await user.click(await screen.findByRole('tab', { name: 'Agents' }));

    await user.keyboard('{ArrowRight}');
    expect(await screen.findByText('sessions content')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Sessions' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(await screen.findByText('apps content')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Apps' })).toHaveFocus();
  });
});

describe('a refused write on the Agents page', () => {
  it('stands on the view the person is on, and leaves with it', async () => {
    const { sessions, refuse } = tabWithEnds();
    const { rerender } = renderWithProviders(
      <AgentsPage search={{ tab: 'sessions' }} sessions={sessions} />,
      stubClient(),
    );
    await screen.findByText('sessions limit line');

    rerender(<AgentsPage search={{ tab: 'apps' }} sessions={sessions} />);
    refuse();
    expect(await screen.findByText(/the store is away/)).toBeInTheDocument();
    rerender(<AgentsPage search={{ tab: 'sessions' }} sessions={sessions} />);
    await waitFor(() => {
      expect(screen.queryByText(/the store is away/)).toBeNull();
    });
  });

  it("is handed to an item's page, for its own header", async () => {
    const { sessions, refuse } = tabWithEnds();
    const { rerender } = renderWithProviders(
      <AgentsPage search={{ tab: 'sessions' }} sessions={sessions} />,
      stubClient(),
    );
    await screen.findByText('sessions limit line');

    rerender(<AgentsPage search={{ tab: 'sessions', session: 's-1' }} sessions={sessions} />);
    refuse();
    expect(await screen.findByText(/the store is away/)).toBeInTheDocument();
  });
});
