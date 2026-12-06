import type { AgentSummary, ToolMetaRecord } from '@tai42/api-client';
import { focusManager } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AgentsPage, limitsLine } from './agents';
import {
  agent,
  findAgentNames,
  fullProjection,
  limits,
  refocusWindow,
  renderWithProviders,
  scopedProjection,
  stubClient,
} from './test-utils';

function listOf(
  ...agents: AgentSummary[]
): () => Promise<{ items: AgentSummary[]; total: number }> {
  return () => Promise.resolve({ items: agents, total: agents.length });
}

describe('AgentsPage header', () => {
  it('renders the PageHeader: a "Capabilities" eyebrow above the level-1 "Agents" title', async () => {
    renderWithProviders(<AgentsPage search={{}} />, stubClient({ listAgents: listOf(agent()) }));

    // The h1 keeps its verbatim title and level (Playwright/DOM contract).
    const heading = await screen.findByRole('heading', { level: 1, name: 'Agents' });
    expect(heading).toBeInTheDocument();
    // The nav-section eyebrow is a SIBLING label, never folded into the h1's name.
    expect(screen.getByText('Capabilities')).toBeInTheDocument();
    expect(heading).not.toHaveTextContent('Capabilities');
  });
});

describe('AgentsPage list', () => {
  it('lists each template with its kind, newest version and visibility, its name a link to its editor', async () => {
    const client = stubClient({
      listAgents: listOf(
        agent({ name: 'writer', kind: 'claude-code', version: 3 }),
        agent({ name: 'relay', visibility: 'shared', shared_with: '*' }),
        agent({ name: 'triad', visibility: 'shared', shared_with: ['a', 'b', 'c'] }),
      ),
    });
    renderWithProviders(<AgentsPage search={{}} />, client);

    expect(await findAgentNames()).toEqual(['writer', 'relay', 'triad']);
    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    expect(headers).toEqual(['Name', 'Kind', 'Version', 'Visibility']);
    const cellsOf = (name: string) => {
      const row = screen.getByRole('link', { name }).closest('tr');
      if (row === null) throw new Error(`no row for ${name}`);
      return within(row).getAllByRole('cell');
    };
    expect(cellsOf('writer')[1]).toHaveTextContent('claude-code');
    expect(cellsOf('writer')[2]).toHaveTextContent('v3');
    expect(cellsOf('writer')[3]).toHaveTextContent('Private');
    expect(cellsOf('relay')[3]).toHaveTextContent('Shared');
    expect(cellsOf('triad')[3]).toHaveTextContent('Shared with 3');
    expect(screen.getByRole('link', { name: 'writer' })).toHaveAttribute(
      'href',
      '/agents?agent=writer',
    );
  });

  it('a click on a row opens that agent in its editor', async () => {
    const { navigate } = renderWithProviders(
      <AgentsPage search={{}} />,
      stubClient({ listAgents: listOf(agent({ name: 'writer' })) }),
    );
    await findAgentNames();
    const row = screen.getByRole('link', { name: 'writer' }).closest('tr');
    if (row === null) throw new Error('no row for writer');
    const kindCell = within(row).getAllByRole('cell')[1];
    if (kindCell === undefined) throw new Error('no kind cell');
    await userEvent.setup().click(kindCell);
    expect(navigate).toHaveBeenCalledWith('agents', { agent: 'writer' });
  });

  it('shows the empty state with "New agent" when the list holds no template', async () => {
    const { navigate } = renderWithProviders(
      <AgentsPage search={{}} />,
      stubClient({ listAgents: listOf() }),
    );
    expect(
      await screen.findByText('No agents yet. Create one to open sessions from it.'),
    ).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'New agent' });
    // The header's action and the empty state's.
    expect(buttons).toHaveLength(2);
    const emptyStateAction = buttons[1];
    if (emptyStateAction === undefined) throw new Error('no empty-state action');
    await userEvent.setup().click(emptyStateAction);
    expect(navigate).toHaveBeenCalledWith('agents', { create: true });
  });

  it("states the caller's templates against its limit under the title", async () => {
    renderWithProviders(<AgentsPage search={{}} />, stubClient({ listAgents: listOf(agent()) }));
    expect(await screen.findByText('12 of 20 agents')).toBeInTheDocument();
  });

  it('states a failed limits read in the limits line', async () => {
    renderWithProviders(
      <AgentsPage search={{}} />,
      stubClient({
        listAgents: listOf(agent()),
        getMyLimits: () => Promise.reject(new Error('limits store down')),
      }),
    );
    expect(
      await screen.findByText('Your agent limit could not be read: limits store down'),
    ).toBeInTheDocument();
  });

  it('a scoped projection lists every template the server returns: the Studio filters nothing', async () => {
    const client = stubClient({
      listAgents: listOf(agent({ name: 'writer' }), agent({ name: 'planner' })),
    });
    renderWithProviders(<AgentsPage search={{}} />, client, { projection: scopedProjection() });

    expect(await findAgentNames()).toEqual(['writer', 'planner']);
  });

  it('walls the list on a failed read, with Retry', async () => {
    const client = stubClient({ listAgents: () => Promise.reject(new Error('agents down')) });
    renderWithProviders(<AgentsPage search={{}} />, client);

    expect(await screen.findByText('agents down')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('AgentsPage folders', () => {
  const folder = (id: string, name: string) => ({ id, name, parent_id: null });
  const filed = (name: string, folderId: string): ToolMetaRecord => ({
    tool_name: name,
    folder_id: folderId,
    display_name: null,
    hidden: null,
    tags: [],
    badges: [],
  });

  /** `writer` filed in `Agents`, `planner` at the root, an empty `Fresh`. */
  function folderClient(over = {}) {
    return stubClient({
      listAgents: listOf(agent({ name: 'writer' }), agent({ name: 'planner' })),
      listToolMeta: () =>
        Promise.resolve({
          folders: [folder('f-agents', 'Agents'), folder('f-fresh', 'Fresh')],
          meta: [filed('writer', 'f-agents')],
        }),
      ...over,
    });
  }

  it('lists each template in the folder its overlay row files it in', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<AgentsPage search={{}} />, folderClient(), {
      projection: fullProjection(),
    });

    expect(await findAgentNames()).toEqual(['planner']);
    await user.click(screen.getByRole('button', { name: 'Agents' }));
    expect(await findAgentNames()).toEqual(['writer']);
  });

  it('with no template draws the empty state above the folders, which keep their actions', async () => {
    renderWithProviders(<AgentsPage search={{}} />, folderClient({ listAgents: listOf() }), {
      projection: fullProjection(),
    });

    expect(
      await screen.findByText('No agents yet. Create one to open sessions from it.'),
    ).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Delete folder Fresh' })).toBeInTheDocument();
  });

  it('offers the folder actions to a writer', async () => {
    renderWithProviders(<AgentsPage search={{}} />, folderClient(), {
      projection: fullProjection(),
    });

    expect(await screen.findByRole('button', { name: 'Rename folder Agents' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete folder Fresh' })).toBeInTheDocument();
  });

  it('states a failed overlay read loudly and still lists every template at the root', async () => {
    renderWithProviders(
      <AgentsPage search={{}} />,
      folderClient({ listToolMeta: () => Promise.reject(new Error('overlay store unreachable')) }),
      { projection: fullProjection() },
    );

    expect(await findAgentNames()).toEqual(['writer', 'planner']);
    expect(await screen.findByRole('alert')).toHaveTextContent('overlay store unreachable');
  });
});

/** A read that answers `value` until `down()` says the server is down. */
function failing<T>(down: () => boolean, value: () => T) {
  return vi.fn(() =>
    down() ? Promise.reject(new Error('bad gateway')) : Promise.resolve(value()),
  );
}

/** The refresh notice's message, once it shows. */
function findRefreshNotice(): Promise<HTMLElement> {
  return screen.findByText(/^Could not refresh; this screen shows its last read\./);
}

describe('AgentsPage through a re-read', () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  const folder = (id: string, name: string) => ({ id, name, parent_id: null });
  const filed = (name: string, folderId: string): ToolMetaRecord => ({
    tool_name: name,
    folder_id: folderId,
    display_name: null,
    hidden: null,
    tags: [],
    badges: [],
  });
  const overlay = () => ({
    folders: [folder('f-agents', 'Agents')],
    meta: [filed('writer', 'f-agents')],
  });
  const twoAgents = () => {
    const agents = [agent({ name: 'writer' }), agent({ name: 'planner' })];
    return { items: agents, total: agents.length };
  };

  it('keeps the list and the filter selects through a failed list re-read; Retry clears the notice', async () => {
    let down = false;
    renderWithProviders(
      <AgentsPage search={{}} />,
      stubClient({ listAgents: failing(() => down, twoAgents) }),
    );
    expect(await findAgentNames()).toEqual(['writer', 'planner']);
    down = true;
    refocusWindow();
    expect(await findRefreshNotice()).toHaveTextContent('bad gateway');
    expect(await findAgentNames()).toEqual(['writer', 'planner']);
    expect(screen.getByRole('group', { name: 'Filter agents' })).toBeInTheDocument();
    down = false;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.queryByText(/^Could not refresh/)).toBeNull();
    });
  });

  it('keeps the limits line through a failed limits re-read, and says the failure', async () => {
    let down = false;
    renderWithProviders(
      <AgentsPage search={{}} />,
      stubClient({
        listAgents: listOf(agent()),
        getMyLimits: failing(
          () => down,
          () => limits(),
        ),
      }),
    );
    expect(await screen.findByText('12 of 20 agents')).toBeInTheDocument();
    down = true;
    refocusWindow();
    expect(await findRefreshNotice()).toHaveTextContent('bad gateway');
    expect(screen.getByText('12 of 20 agents')).toBeInTheDocument();
    expect(screen.queryByText(/Your agent limit could not be read/)).toBeNull();
  });

  it('keeps the folders and their actions through a failed overlay re-read, and says the failure', async () => {
    let down = false;
    renderWithProviders(
      <AgentsPage search={{}} />,
      stubClient({
        listAgents: () => Promise.resolve(twoAgents()),
        listToolMeta: failing(() => down, overlay),
      }),
      { projection: fullProjection() },
    );
    expect(await screen.findByRole('button', { name: 'Rename folder Agents' })).toBeInTheDocument();
    down = true;
    refocusWindow();
    expect(await findRefreshNotice()).toHaveTextContent('bad gateway');
    expect(screen.getByRole('button', { name: 'Rename folder Agents' })).toBeInTheDocument();
    expect(screen.queryByText(/Folders could not be loaded/)).toBeNull();
    expect(await findAgentNames()).toEqual(['planner']);
  });

  it('says a failed re-read of the list on the mount after a delete', async () => {
    let down = false;
    const { rerender } = renderWithProviders(
      <AgentsPage search={{}} />,
      stubClient({
        listAgents: failing(() => down, twoAgents),
        deleteAgent: () => {
          down = true;
          return Promise.resolve({ name: 'writer' });
        },
      }),
      { projection: fullProjection() },
    );
    expect(await findAgentNames()).toEqual(['writer', 'planner']);
    rerender(<AgentsPage search={{ agent: 'writer' }} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Delete agent' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    rerender(<AgentsPage search={{}} />);
    expect(await findRefreshNotice()).toHaveTextContent('bad gateway');
    expect(await findAgentNames()).toEqual(['writer', 'planner']);
  });

  it('says one text once when two reads fail with it', async () => {
    let down = false;
    renderWithProviders(
      <AgentsPage search={{}} />,
      stubClient({
        listAgents: failing(() => down, twoAgents),
        getMyLimits: failing(
          () => down,
          () => limits(),
        ),
      }),
    );
    expect(await screen.findByText('12 of 20 agents')).toBeInTheDocument();
    await findAgentNames();
    down = true;
    refocusWindow();
    const notice = await findRefreshNotice();
    await waitFor(() => {
      expect(notice.textContent).toBe(
        'Could not refresh; this screen shows its last read.\nbad gateway',
      );
    });
  });
});

describe('limitsLine', () => {
  const read = (
    over: Partial<Parameters<typeof limitsLine>[0]>,
  ): Parameters<typeof limitsLine>[0] => ({
    isLoadingError: false,
    error: null,
    data: undefined,
    ...over,
  });

  it("states the caller's templates against its limit", () => {
    expect(limitsLine(read({ data: limits(3, 5) }))).toBe('3 of 5 agents');
  });

  it('states a failed opening read', () => {
    expect(limitsLine(read({ isLoadingError: true, error: new Error('limits store down') }))).toBe(
      'Your agent limit could not be read: limits store down',
    );
  });

  it('says nothing while the read is pending', () => {
    expect(limitsLine(read({}))).toBeUndefined();
  });
});
