/** An edit made in the config editor while its own save runs, over what the server then serves. */
import { heldWrite } from '@tai42/test-support';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { McpServersSection } from './mcp-servers';
import {
  MANIFEST_CONFIGURED,
  MCP_SCHEMA,
  reload,
  renderWithProviders,
  status,
} from './test-utils-mcp-servers';

const CONFLICT = /changed on the server while you had unsaved edits/;

async function editDuringSave(served: Record<string, unknown>) {
  const user = userEvent.setup();
  const save = heldWrite();
  const getManifestPreserved = vi.fn().mockResolvedValue(MANIFEST_CONFIGURED);
  renderWithProviders(<McpServersSection />, {
    client: {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved,
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig: save.write,
    },
  });
  const title = within(await screen.findByTestId('mcp-entry-0')).getByLabelText('Title');
  await user.type(title, 'x');
  await user.click(screen.getByRole('button', { name: 'Save config' }));
  expect(save.write).toHaveBeenCalledExactlyOnceWith([
    { title: 'srvx', config: { command: 'run' } },
  ]);
  await user.type(title, 'y');
  getManifestPreserved.mockResolvedValue({ ...MANIFEST_CONFIGURED, mcp: [served] });
  await save.land(reload(0));
  expect(await screen.findByText(/^Saved \(/)).toBeInTheDocument();
  return { user, save, title };
}

it('stands as the unsaved draft, with no conflict, over exactly what was sent', async () => {
  const { user, save, title } = await editDuringSave({ title: 'srvx', config: { command: 'run' } });
  expect(title).toHaveValue('srvxy');
  expect(screen.queryByText(CONFLICT)).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Save config' }));
  expect(save.write).toHaveBeenLastCalledWith([{ title: 'srvxy', config: { command: 'run' } }]);
});

it('stands under the conflict over anything else', async () => {
  const { title } = await editDuringSave({ title: 'srvx', config: { command: 'other' } });
  expect(title).toHaveValue('srvxy');
  expect(screen.getByText(CONFLICT)).toBeInTheDocument();
});
