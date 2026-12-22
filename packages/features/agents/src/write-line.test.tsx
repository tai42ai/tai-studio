/**
 * The Agents page and a save whose form the person left: a refusal is said on the list, a create
 * that lands moves nobody; while the form stands, it says the refusal itself.
 */
import { type AgentTemplate, ApiError } from '@tai42/api-client';
import type { RouteSearch } from '@tai42/studio-sdk';
import { heldWrite } from '@tai42/test-support';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { AgentsPage } from './agents';
import { fullProjection, renderWithProviders, stubClient, template } from './test-utils';

const AWAY = new ApiError('the store is away', 503);
const user = userEvent.setup({ delay: null });

interface Save {
  readonly save: string;
  readonly method: 'createAgent' | 'saveAgentVersion';
  readonly search: RouteSearch<'agents'>;
  readonly start: () => Promise<void>;
  readonly said: string;
}

async function pressSave(name: string): Promise<void> {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  await user.click(button);
}

const CREATE: Save = {
  save: 'create',
  method: 'createAgent',
  search: { create: true },
  start: async () => {
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'planner');
    await user.click(await screen.findByRole('combobox', { name: 'Kind' }));
    await user.click(await screen.findByRole('option', { name: 'claude-code — A coding agent.' }));
    await pressSave('Save as v1');
  },
  said: 'Could not save agent planner: the store is away',
};

const SAVES: readonly Save[] = [
  CREATE,
  {
    save: 'version save',
    method: 'saveAgentVersion',
    search: { agent: 'writer' },
    start: () => pressSave('Save as v3'),
    said: 'Could not save agent writer: the store is away',
  },
];

/** Start `save` on its form and wait until it is sent. */
async function startOn({ method, search, start }: Save) {
  const held = heldWrite();
  const { navigate, rerender } = renderWithProviders(
    <AgentsPage search={search} />,
    stubClient({ [method]: held.write }),
    { projection: fullProjection() },
  );
  await start();
  await waitFor(() => {
    expect(held.write).toHaveBeenCalledOnce();
  });
  return {
    ...held,
    navigate,
    leave: async () => {
      rerender(<AgentsPage search={{}} />);
      await screen.findByRole('heading', { level: 1, name: 'Agents' });
    },
  };
}

describe('AgentsPage: a save whose form the person left while it ran', () => {
  it.each(SAVES)('says a refused $save on the list', async (save) => {
    const { refuse, leave } = await startOn(save);
    await leave();
    await refuse(AWAY);
    expect(await screen.findAllByText(save.said)).toHaveLength(1);
  });

  it.each(SAVES)('leaves a refused $save to its form while that stands', async (save) => {
    const { refuse } = await startOn(save);
    await refuse(AWAY);
    expect(await screen.findAllByText(/the store is away/)).toHaveLength(1);
    expect(screen.queryByText(save.said)).toBeNull();
  });

  it('stays on the list where the created agent lands', async () => {
    const { land, navigate, leave } = await startOn(CREATE);
    await leave();
    await land(template({ name: 'planner', version: 1 }) satisfies AgentTemplate);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the created agent where its form still stands', async () => {
    const { land, navigate } = await startOn(CREATE);
    await land(template({ name: 'planner', version: 1 }) satisfies AgentTemplate);
    expect(navigate.mock.calls).toEqual([['agents', { agent: 'planner' }, { replace: true }]]);
  });
});
