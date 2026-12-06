import type { AgentSummary, ToolMetaRecord } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { AgentsPage } from './agents';
import {
  agent,
  findAgentNames,
  fullProjection,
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
  it('lists each template with its kind and version, and no action', async () => {
    const client = stubClient({
      listAgents: listOf(agent({ name: 'writer', kind: 'claude-code', version: 3 })),
    });
    renderWithProviders(<AgentsPage search={{}} />, client);

    expect(await findAgentNames()).toEqual(['writer']);
    const row = screen.getByTestId('agent-name').closest('tr');
    if (row === null) throw new Error('no row for writer');
    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    expect(headers).toEqual(['Name', 'Kind', 'Version']);
    const cells = within(row).getAllByRole('cell');
    expect(cells[1]).toHaveTextContent('claude-code');
    expect(cells[2]).toHaveTextContent('3');
    expect(within(row).queryByRole('button')).toBeNull();
    expect(within(row).queryByRole('link')).toBeNull();
  });

  it('shows an empty state when the list holds no template', async () => {
    renderWithProviders(<AgentsPage search={{}} />, stubClient({ listAgents: listOf() }));
    expect(await screen.findByText('No agents registered')).toBeInTheDocument();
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
