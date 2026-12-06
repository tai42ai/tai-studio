/**
 * The agents explorer's filter: the kind and visibility selects (kept in `?kind=` and
 * `?visibility=`), the search box over the template's name (committed to `?q=` on Enter),
 * and the tag chips over the overlay tags (kept in `?tags=`).
 */
import type { AgentSummary, ToolMetaRecord } from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { AgentsPage } from './agents';
import {
  agent,
  findAgentNames,
  fullProjection,
  kind,
  renderWithProviders,
  stubClient,
} from './test-utils';

function listOf(
  ...agents: AgentSummary[]
): () => Promise<{ items: AgentSummary[]; total: number }> {
  return () => Promise.resolve({ items: agents, total: agents.length });
}

const tagged = (toolName: string, tags: string[]): ToolMetaRecord => ({
  tool_name: toolName,
  folder_id: null,
  display_name: null,
  hidden: null,
  tags,
  badges: [],
});

function filterClient(listToolMeta?: () => Promise<never>) {
  return stubClient({
    listAgents: listOf(agent({ name: 'writer' }), agent({ name: 'planner' })),
    listToolMeta:
      listToolMeta ??
      (() =>
        Promise.resolve({
          folders: [],
          meta: [tagged('writer', ['text']), tagged('planner', ['steps'])],
        })),
  });
}

describe('AgentsPage filter', () => {
  it('filters by the committed ?q= over the name', async () => {
    renderWithProviders(<AgentsPage search={{ q: 'writ' }} />, filterClient(), {
      projection: fullProjection(),
    });

    expect(await screen.findByRole('textbox', { name: 'Filter agents' })).toHaveValue('writ');
    expect(await findAgentNames()).toEqual(['writer']);
  });

  it('commits the trimmed query to ?q= on Enter, keeping the tags', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(
      <AgentsPage search={{ tags: ['text'] }} />,
      filterClient(),
      { projection: fullProjection() },
    );

    await user.type(await screen.findByRole('textbox', { name: 'Filter agents' }), '  wri {Enter}');
    expect(navigate).toHaveBeenCalledWith(
      'agents',
      { tags: ['text'], q: 'wri' },
      { replace: true },
    );
  });

  it('filters by the selected tags and adds a tag through its chip', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(
      <AgentsPage search={{ tags: ['text'] }} />,
      filterClient(),
      { projection: fullProjection() },
    );

    expect(await findAgentNames()).toEqual(['writer']);
    await user.click(await screen.findByRole('button', { name: 'steps (1)' }));
    expect(navigate).toHaveBeenCalledWith('agents', { tags: ['text', 'steps'], q: undefined });
  });

  it('offers no tag chips when the overlay read fails', async () => {
    renderWithProviders(
      <AgentsPage search={{}} />,
      filterClient(() => Promise.reject(new Error('overlay store unreachable'))),
      { projection: fullProjection() },
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('overlay store unreachable');
    await waitFor(() => {
      expect(screen.queryByRole('group', { name: 'Filter agents by tag' })).toBeNull();
    });
    expect(screen.getByRole('textbox', { name: 'Filter agents' })).toBeInTheDocument();
  });
});

describe('AgentsPage kind and visibility filters', () => {
  function selectsClient() {
    return stubClient({
      listAgents: listOf(
        agent({ name: 'writer', kind: 'claude-code' }),
        agent({ name: 'relay', kind: 'echo', visibility: 'shared', shared_with: '*' }),
      ),
      listAgentKinds: () =>
        Promise.resolve({ items: [kind(), kind({ name: 'echo', description: '' })], total: 2 }),
    });
  }

  it('narrows the entries to the committed kind and visibility', async () => {
    const { unmount } = renderWithProviders(
      <AgentsPage search={{ kind: 'echo' }} />,
      selectsClient(),
    );
    expect(await findAgentNames()).toEqual(['relay']);
    unmount();
    renderWithProviders(<AgentsPage search={{ visibility: 'private' }} />, selectsClient());
    expect(await findAgentNames()).toEqual(['writer']);
  });

  it("shows the kind select's loading placeholder while the kinds load", async () => {
    renderWithProviders(
      <AgentsPage search={{}} />,
      stubClient({
        listAgents: listOf(agent({ name: 'writer' })),
        listAgentKinds: () => new Promise(() => undefined),
      }),
    );
    const filters = await screen.findByRole('group', { name: 'Filter agents' });
    expect(within(filters).getByRole('combobox', { name: 'Kind' })).toHaveTextContent(
      'Loading kinds…',
    );
  });

  it('offers the installed kinds, and a pick writes ?kind= keeping the other filters', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(<AgentsPage search={{ q: 'r' }} />, selectsClient());
    const filters = await screen.findByRole('group', { name: 'Filter agents' });
    await user.click(within(filters).getByRole('combobox', { name: 'Kind' }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'All kinds',
      'claude-code',
      'echo',
    ]);
    await user.click(screen.getByRole('option', { name: 'echo' }));
    expect(navigate).toHaveBeenCalledWith('agents', { q: 'r', kind: 'echo' });
  });

  it('a filter with no match says so and clears every filter', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(
      <AgentsPage search={{ kind: 'echo', visibility: 'private' }} />,
      selectsClient(),
    );
    expect(await screen.findByText('No agents match these filters.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(navigate).toHaveBeenCalledWith('agents', {});
  });

  it('a search with no match offers the same clear', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(<AgentsPage search={{ q: 'zzz' }} />, selectsClient());
    expect(await screen.findByText('No agents match these filters.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(navigate).toHaveBeenCalledWith('agents', {});
  });
});
