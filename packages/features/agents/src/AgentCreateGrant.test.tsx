/**
 * Creating an agent under the caller's grant: the explorer's "New agent" actions and the
 * `?create=` editor are offered to a session that reaches the create route, and one line stands
 * in their place for a session that only reads.
 */
import { apiRoutes } from '@tai42/api-client';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AgentsPage } from './agents';
import { agent, defaults, renderWithProviders, scopedProjection, stubClient } from './test-utils';

const OUTSIDE = 'Creating agents is outside your access — it needs write access to agents.';
const { path } = apiRoutes.post_api_agents;
const reader = scopedProjection({ routes: [{ path, methods: ['GET'] }] });
const creator = scopedProjection({ routes: [{ path, methods: ['POST'] }] });

const listOf = (...items: ReturnType<typeof agent>[]) => ({
  listAgents: () => Promise.resolve({ items, total: items.length }),
});

describe('the explorer', () => {
  it('a reader sees the agents and one line, with no New agent', async () => {
    renderWithProviders(<AgentsPage search={{}} />, stubClient(listOf(agent({ name: 'writer' }))), {
      projection: reader,
    });
    expect(await screen.findByText('writer')).toBeInTheDocument();
    expect(await screen.findByText(OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New agent' })).toBeNull();
  });

  it('a reader of an empty list is not invited to create', async () => {
    renderWithProviders(<AgentsPage search={{}} />, stubClient(listOf()), { projection: reader });
    expect(await screen.findByText('No agents yet.')).toBeInTheDocument();
    expect(await screen.findAllByText(OUTSIDE)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'New agent' })).toBeNull();
  });

  it('a session admitting the create route is offered both actions', async () => {
    renderWithProviders(<AgentsPage search={{}} />, stubClient(listOf()), { projection: creator });
    expect(
      await screen.findByText('No agents yet. Create one to open sessions from it.'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'New agent' })).toHaveLength(2);
    expect(screen.queryByText(OUTSIDE)).toBeNull();
  });
});

describe('the new agent editor', () => {
  it('a reader reads the line in place of the form, and the defaults are not read', async () => {
    const getAgentDefaults = vi.fn().mockResolvedValue(defaults());
    renderWithProviders(
      <AgentsPage search={{ create: true }} />,
      stubClient({ getAgentDefaults }),
      {
        projection: reader,
      },
    );
    expect(await screen.findByText(OUTSIDE)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'New agent' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'New agent' })).toBeNull();
    expect(getAgentDefaults).not.toHaveBeenCalled();
  });

  it('a session admitting the create route gets the form', async () => {
    renderWithProviders(<AgentsPage search={{ create: true }} />, stubClient(), {
      projection: creator,
    });
    expect(await screen.findByRole('form', { name: 'New agent' })).toBeInTheDocument();
    expect(screen.queryByText(OUTSIDE)).toBeNull();
  });
});
