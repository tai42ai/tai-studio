/** The *Kind settings* section: the settings its schema declares, and what leaves with the kind. */
import type { AgentTemplateBody } from '@tai42/api-client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { AgentsPage } from './agents';
import { fullProjection, kind, renderWithProviders, stubClient, template } from './test-utils';

const settings = { type: 'object', properties: { extra: { type: 'object', title: 'Extra' } } };

it('drops half-typed kind settings JSON when another kind is picked', async () => {
  const user = userEvent.setup({ delay: null });
  const items = ['alpha', 'beta'].map((name) =>
    kind({ name, description: 'A kind.', kind_settings_schema: settings }),
  );
  renderWithProviders(
    <AgentsPage search={{ create: true }} />,
    stubClient({ listAgentKinds: () => Promise.resolve({ items, total: items.length }) }),
  );
  await screen.findByRole('navigation', { name: 'Agent sections' });
  const pickKind = async (name: string): Promise<void> => {
    const select = screen.getByRole('combobox', { name: 'Kind' });
    await waitFor(() => {
      expect(select).toBeEnabled();
    });
    await user.click(select);
    await user.click(await screen.findByRole('option', { name: `${name} — A kind.` }));
  };
  await pickKind('alpha');
  await user.click(await screen.findByRole('textbox', { name: 'Extra JSON' }));
  await user.paste('{"a"');
  await pickKind('beta');
  expect(screen.getByRole('textbox', { name: 'Extra JSON' })).toHaveValue('');
});

it('draws the turn timeout after the max cost and saves the number typed', async () => {
  const user = userEvent.setup({ delay: null });
  const saveAgentVersion = vi.fn((name: string, body: AgentTemplateBody) =>
    Promise.resolve(template({ name, kind_settings: body.kind_settings ?? {} })),
  );
  const positive = (type: string, title: string, description: string) => ({
    anyOf: [{ type, exclusiveMinimum: 0 }, { type: 'null' }],
    default: null,
    title,
    description,
  });
  const timeoutLine =
    "The longest Claude Code runs in one turn before it is stopped. Leave empty for the deployment's default.";
  const schema = {
    type: 'object',
    properties: {
      max_budget_usd: positive('number', 'Max cost per run of Claude Code (USD)', 'The most.'),
      turn_timeout_seconds: positive('integer', 'Turn timeout (seconds)', timeoutLine),
    },
  };
  renderWithProviders(
    <AgentsPage search={{ agent: 'writer' }} />,
    stubClient({
      listAgentKinds: () =>
        Promise.resolve({ items: [kind({ kind_settings_schema: schema })], total: 1 }),
      saveAgentVersion,
    }),
    { projection: fullProjection() },
  );
  const timeout = await screen.findByRole('spinbutton', { name: 'Turn timeout (seconds)' });
  expect(timeout).toHaveAccessibleDescription(timeoutLine);
  const cost = screen.getByRole('spinbutton', { name: 'Max cost per run of Claude Code (USD)' });
  expect(cost.compareDocumentPosition(timeout)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

  const save = screen.getByRole('button', { name: 'Save as v3' });
  await user.type(timeout, '120');
  await user.click(save);
  await waitFor(() => {
    expect(saveAgentVersion).toHaveBeenCalledTimes(1);
  });
  expect(saveAgentVersion.mock.calls[0]?.[1].kind_settings).toMatchObject({
    turn_timeout_seconds: 120,
  });
});
