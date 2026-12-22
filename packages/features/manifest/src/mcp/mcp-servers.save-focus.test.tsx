/** "Save config" over its own save: it keeps the focus, saves once, and its end is said. */
import { deferred } from '@tai42/studio-sdk/testing';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { McpServersSection } from './mcp-servers';
import {
  MANIFEST,
  reload,
  renderWithProviders,
  SECRET_SCHEMA,
  status,
} from './test-utils-mcp-servers';

it('keeps the focus on "Save config" while the save runs, and saves once', async () => {
  const user = userEvent.setup({ delay: null });
  const save = deferred<ReturnType<typeof reload>>();
  const setMcpConfig = vi.fn().mockImplementation(() => save.promise);
  renderWithProviders(<McpServersSection />, {
    client: {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue({ ...MANIFEST, mcp: [] }),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      setMcpConfig,
    },
  });

  const button = await screen.findByRole('button', { name: 'Save config' });
  const empty = screen.getAllByRole('status').filter((region) => region.textContent === '');
  button.focus();
  await user.keyboard('{Enter}');
  expect(setMcpConfig).toHaveBeenCalledTimes(1);

  expect(button).not.toHaveAttribute('disabled');
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).toHaveAccessibleName('Saving config…');
  expect(button).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(setMcpConfig).toHaveBeenCalledTimes(1);

  await act(async () => {
    save.resolve(reload(0));
    await save.promise;
  });
  expect(await screen.findByRole('button', { name: 'Save config' })).toBe(button);
  expect(button).toHaveFocus();
  expect(empty).toContain(screen.getByText(/^Saved \(/).closest('[role="status"]'));
});
