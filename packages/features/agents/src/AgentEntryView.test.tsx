import type { MeProjection } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { agentEntries } from './agent-entries';
import { AgentEntryCard } from './AgentEntryView';
import {
  agent,
  AgentsPage,
  fullProjection,
  renderWithProviders,
  scopedProjection,
  stubClient,
} from './test-utils';

function renderCard(overrides: Parameters<typeof agent>[0]) {
  const [entry] = agentEntries([agent(overrides)]);
  if (entry === undefined) throw new Error('no entry');
  return renderWithProviders(<AgentEntryCard entry={entry} canOpenSession />, stubClient());
}

describe('AgentEntryCard', () => {
  it('shows the name, the kind, the active version and the sharing', () => {
    renderCard({ name: 'writer', kind: 'claude-code', version: 3 });

    expect(screen.getByRole('link', { name: 'writer' })).toHaveAttribute(
      'href',
      '/agents?agent=writer',
    );
    expect(screen.getByText('claude-code')).toBeInTheDocument();
    expect(screen.getByText('v3')).toBeInTheDocument();
    expect(screen.getByText('Private')).toBeInTheDocument();
  });

  it('links "Open a session" to the open dialog with this agent chosen', () => {
    renderCard({ name: 'writer' });

    const act = screen.getByRole('link', { name: 'Open a session with writer' });
    expect(act).toHaveTextContent(/^Open a session$/);
    expect(act).toHaveAttribute('href', '/agents?tab=sessions&open=writer');
  });

  it('follows the act from the keyboard', async () => {
    const { navigate } = renderCard({ name: 'writer' });
    const user = userEvent.setup();

    await user.tab();
    expect(screen.getByRole('link', { name: 'writer' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Open a session with writer' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(navigate.mock.calls).toEqual([['agents', { tab: 'sessions', open: 'writer' }]]);
  });

  it('marks a disabled agent Disabled, keeps its editor link and offers no act', () => {
    renderCard({ name: 'writer', enabled: false });

    expect(screen.getByText('Disabled')).toBeInTheDocument();
    expect(screen.getByText('Private')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'writer' })).toHaveAttribute(
      'href',
      '/agents?agent=writer',
    );
    expect(screen.queryByText('Open a session')).toBeNull();
  });
});

const OPEN_WRITER = { name: 'Open a session with writer' };

/** The agents page over an enabled and a disabled agent and one folder, in the table or the card view. */
async function renderAgents(view: 'List view' | 'Card view', projection: MeProjection) {
  const rendered = renderWithProviders(
    <AgentsPage search={{}} />,
    stubClient({
      listAgents: () =>
        Promise.resolve({
          items: [agent({ name: 'writer' }), agent({ name: 'planner', enabled: false })],
          total: 2,
        }),
      listToolMeta: () =>
        Promise.resolve({ folders: [{ id: 'f-1', name: 'Fresh', parent_id: null }], meta: [] }),
    }),
    { projection },
  );
  await userEvent.setup().click(await screen.findByRole('radio', { name: view }));
  return rendered;
}

describe.each(['List view', 'Card view'] as const)('the "Open a session" act in the %s', (view) => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('opens the dialog and not the editor the entry opens, on the enabled agent alone', async () => {
    const { navigate } = await renderAgents(view, fullProjection());

    await userEvent.setup().click(await screen.findByRole('link', OPEN_WRITER));
    expect(navigate.mock.calls).toEqual([['agents', { tab: 'sessions', open: 'writer' }]]);
    expect(screen.getAllByText('Open a session')).toHaveLength(1);
  });

  it('is offered to a scoped caller who may open a session', async () => {
    await renderAgents(
      view,
      scopedProjection({ routes: [{ path: '/api/sessions', methods: ['POST'] }] }),
    );

    expect(await screen.findByRole('link', OPEN_WRITER)).toBeInTheDocument();
  });

  it('is absent for a caller who may only read sessions', async () => {
    await renderAgents(
      view,
      scopedProjection({
        routes: [
          { path: '/api/agents', methods: ['GET'] },
          { path: '/api/sessions', methods: ['GET'] },
          { path: '/api/tool-meta/folders/{folder_id}', methods: ['DELETE'] },
        ],
      }),
    );
    // The write this caller does have shows once its reach is read.
    await screen.findByRole('button', { name: 'Delete folder Fresh' });

    expect(screen.getByRole('link', { name: 'writer' })).toBeInTheDocument();
    expect(screen.queryByText('Open a session')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).toBeNull();
  });
});

describe.each([
  ['List view', 'tr'],
  ['Card view', '.tai-card'],
] as const)('the Disabled badge in the %s', (view, container) => {
  beforeEach(() => {
    localStorage.clear();
  });

  /** The row or the card that holds agent `name`. */
  async function entryOf(name: string): Promise<HTMLElement> {
    const entry = (await screen.findByRole('link', { name })).closest<HTMLElement>(container);
    if (entry === null) throw new Error(`no entry for ${name}`);
    return entry;
  }

  it('stands on the disabled agent in place of the act', async () => {
    await renderAgents(view, fullProjection());
    await screen.findByRole('link', OPEN_WRITER);

    const disabled = await entryOf('planner');
    expect(within(disabled).getByText('Disabled')).toBeInTheDocument();
    expect(within(disabled).queryByText('Open a session')).toBeNull();
  });

  it('is absent from the enabled agent, which shows the act', async () => {
    await renderAgents(view, fullProjection());

    await screen.findByRole('link', OPEN_WRITER);
    const enabled = await entryOf('writer');
    expect(within(enabled).getByText('Open a session')).toBeInTheDocument();
    expect(within(enabled).queryByText('Disabled')).toBeNull();
  });
});

describe('the agents table', () => {
  it('heads the act with an Actions column, its cell empty on a disabled agent', async () => {
    await renderAgents('List view', fullProjection());

    expect(await screen.findByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
    const row = screen.getByRole('link', { name: 'planner' }).closest('tr');
    if (row === null) throw new Error('no row for planner');
    const cells = within(row).getAllByRole('cell');
    expect(cells).toHaveLength(5);
    expect(cells[4]).toBeEmptyDOMElement();
  });
});
