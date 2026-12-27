/**
 * What a write that landed leaves on the page: its word, in a status region that was there,
 * empty, before it, and the mounted MCP servers as the reload it made left them.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { useReloadVerdicts } from '../mcp/mcp-server-reloads';
import { McpStatusSection } from '../mcp/mcp-status';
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

function MountedServers() {
  return <McpStatusSection verdicts={useReloadVerdicts()} />;
}

it.each([
  ['an entry add', 'Add tool entries', '{"title":"echo","module":"mod"}', 'Add tool entries'],
  ['an entry removal', 'Remove tool entry', 'echo', 'Remove tool entry'],
  ['an api_tools edit', 'Operation name', 'list_agents', 'Add name'],
])('%s reads the MCP status again', async (_write, label, value, act) => {
  const user = userEvent.setup();
  const write = vi.fn().mockResolvedValue(applied);
  renderWithProviders(
    <>
      <MountedServers />
      <ManifestSectionsCard />
    </>,
    {
      client: {
        addToolsEntries: write,
        removeToolsEntry: write,
        updateApiTools: write,
        getMcpStatus: vi
          .fn()
          .mockResolvedValueOnce({ bound: { relay: ['send'], utilities: ['now'] }, failed: [] })
          .mockResolvedValue({ bound: { utilities: ['now'] }, failed: [] }),
      },
      projection: fullProjection(),
    },
  );
  expect(await screen.findByText('relay')).toBeInTheDocument();
  fireEvent.change(await screen.findByLabelText(label), { target: { value } });
  await user.click(screen.getByRole('button', { name: act }));
  const confirm = screen.queryByRole('dialog');
  if (confirm !== null) await user.click(within(confirm).getByRole('button', { name: act }));

  await waitFor(() => {
    expect(screen.queryByText('relay')).not.toBeInTheDocument();
  });
  expect(screen.getByText('utilities')).toBeInTheDocument();
});
