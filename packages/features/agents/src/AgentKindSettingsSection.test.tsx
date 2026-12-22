/** Work a kind's settings form holds and its value does not carry leaves with the kind. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { AgentsPage } from './agents';
import { kind, renderWithProviders, stubClient } from './test-utils';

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
