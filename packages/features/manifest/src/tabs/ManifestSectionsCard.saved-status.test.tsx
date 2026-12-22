/** The word of a write that landed stands in a status region that was there, empty, before it. */
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { fullProjection, renderWithProviders } from '../test-utils';
import { ManifestSectionsCard } from './ManifestSectionsCard';

const applied = {
  status: 'ok',
  env_keys: 0,
  awaiting_respawn: [],
  recycle: null,
  fanout: { mode: 'local-only', note: 'only this worker reloaded' },
};

it.each([
  ['Added', 'Add tool entries', '{"title":"echo","module":"mod"}', 'Add tool entries'],
  ['Updated', 'Operation name', 'list_agents', 'Add name'],
])('says "%s" in a region that stood empty before', async (word, label, value, act) => {
  const user = userEvent.setup();
  const write = vi.fn().mockResolvedValue(applied);
  renderWithProviders(<ManifestSectionsCard />, {
    client: { addToolsEntries: write, updateApiTools: write },
    projection: fullProjection(),
  });
  fireEvent.change(await screen.findByLabelText(label), { target: { value } });
  const empty = screen.getAllByRole('status').filter((region) => region.textContent === '');
  await user.click(screen.getByRole('button', { name: act }));

  const badge = await screen.findByText(word);
  expect(empty).toContain(badge.closest('[role="status"]'));
});
