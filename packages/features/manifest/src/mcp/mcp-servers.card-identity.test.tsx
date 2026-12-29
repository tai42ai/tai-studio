/**
 * A server's card keeps what is typed in it and not saved yet with its own server: it leaves
 * when the server is removed, and stays when the list read again still holds the server.
 */
import { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { McpServersSection } from './mcp-servers';
import {
  MANIFEST,
  reload,
  renderWithProviders,
  SECRET_SCHEMA,
  status,
} from './test-utils-mcp-servers';

/** The secret-bearing entry schema with one free-JSON field beside it. */
const SCHEMA = {
  ...SECRET_SCHEMA,
  properties: { ...SECRET_SCHEMA.properties, extra: { type: 'object', title: 'Extra' } },
};

const server = (title: string, apiKey = '') => ({ title, config: { env: { API_KEY: apiKey } } });
const ONE = server('one');
const TWO = server('two', '!ENV ${B_KEY}');
const THREE = server('three');
/** The entry an install wrote: `renderServers` lists its item as installed. */
const INSTALLED = server('hub');

const manifestOf = (mcp: readonly unknown[]) => ({ ...MANIFEST, mcp });

/** The installed listing whose `ref` wrote the `mcp-server` item `name`. */
const installedListing = (ref: string, name: string) => ({
  installed: [
    {
      ref,
      version: '1.0.0',
      source: 'marketplace',
      installed_at: '2026-07-01T00:00:00Z',
      latest: null,
      update_available: false,
      incompatible_newer: null,
      missing_upstream: false,
      compat: { status: 'unknown', reason: null },
      items: [{ kind: 'mcp-server', name }],
    },
  ],
});

async function renderServers(...mcp: unknown[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  let held = manifestOf(mcp);
  const setMcpConfig = vi.fn().mockImplementation((sent: unknown[]) => {
    held = manifestOf(structuredClone(sent));
    return Promise.resolve(reload(0));
  });
  const setMcpSecretEnv = vi.fn().mockResolvedValue(reload(1));
  const getManifestPreserved = vi.fn().mockImplementation(() => Promise.resolve(held));
  renderWithProviders(<McpServersSection />, {
    client: {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved,
      getMcpConfigSchema: vi.fn().mockResolvedValue(SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listInstalledMarketplacePlugins: vi
        .fn()
        .mockResolvedValue(installedListing('acme/hub', 'hub')),
      getEnvConfig: vi
        .fn()
        .mockResolvedValue({ env: {}, secret_keys: ['B_KEY'], deployment_keys: [] }),
      setMcpConfig,
      setMcpSecretEnv,
    },
    queryClient,
  });
  await screen.findByRole('button', { name: 'Add server' });
  return {
    user: userEvent.setup({ delay: null }),
    setMcpConfig,
    setMcpSecretEnv,
    getManifestPreserved,
    /** The server's list as a later read finds it. */
    serverNowHolds: async (...next: unknown[]) => {
      held = manifestOf(next);
      await act(async () => {
        await queryClient.refetchQueries({ queryKey: ['manifest', 'preserved'] });
      });
    },
  };
}

const card = (index: number) => within(screen.getByTestId(`mcp-entry-${String(index)}`));
const titleBox = (index: number) => card(index).getByRole('textbox', { name: /^Title/ });
const secretBox = (index: number) => card(index).getByLabelText('API_KEY');
const extraBox = (index: number) => card(index).getByRole('textbox', { name: 'Extra JSON' });
const removeButton = (position: number) =>
  screen.getByRole('button', { name: `Remove server ${String(position)}` });

describe('McpServersSection — what is typed in a card stays with its server', () => {
  it('drops a typed secret with the server that is removed', async () => {
    const { user } = await renderServers(ONE, TWO);
    await user.type(secretBox(0), 'S1');
    await user.click(removeButton(1));
    expect(titleBox(0)).toHaveValue('two');
    expect(screen.queryByDisplayValue('S1')).toBeNull();
    expect(card(0).getByRole('button', { name: 'Change reference' })).toBeInTheDocument();
  });

  it("stores nothing under the next server from the removed one's typed secret", async () => {
    const { user, setMcpConfig, setMcpSecretEnv } = await renderServers(ONE, THREE);
    await user.type(secretBox(0), 'S1');
    await user.click(removeButton(1));
    expect(titleBox(0)).toHaveValue('three');
    expect(secretBox(0)).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Save config' }));
    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledWith([THREE]);
    });
    await waitFor(() => {
      expect(screen.queryByText('Save changes before adding a secret')).toBeNull();
    });
    expect(secretBox(0)).toHaveValue('');
    expect(card(0).getByRole('button', { name: 'Use secret' })).toBeDisabled();
    expect(setMcpSecretEnv).not.toHaveBeenCalled();
  });

  it('drops half-typed JSON with the server that is removed', async () => {
    const { user } = await renderServers(ONE, TWO);
    await user.click(extraBox(0));
    await user.paste('{"a"');
    await user.click(removeButton(1));
    expect(titleBox(0)).toHaveValue('two');
    expect(extraBox(0)).toHaveValue('');
  });

  it('drops a typed secret when the list read again no longer holds its server', async () => {
    const { user, serverNowHolds } = await renderServers(ONE, TWO);
    await user.type(secretBox(0), 'S1');
    await serverNowHolds(TWO);
    await waitFor(() => {
      expect(titleBox(0)).toHaveValue('two');
    });
    expect(screen.queryByDisplayValue('S1')).toBeNull();
  });

  it('keeps the typing and focus of a server the list read again holds at another place', async () => {
    const { user, serverNowHolds } = await renderServers(ONE, TWO);
    const typed = secretBox(0);
    await user.type(typed, 'S1');
    await serverNowHolds(THREE, ONE, TWO);
    await waitFor(() => {
      expect(titleBox(1)).toHaveValue('one');
    });
    expect(secretBox(1)).toBe(typed);
    expect(typed).toHaveValue('S1');
    expect(typed).toHaveFocus();
  });

  it('drops the typing when the draft is discarded for the server version', async () => {
    const { user, serverNowHolds } = await renderServers(ONE, TWO);
    await user.type(titleBox(1), 'x');
    await user.type(secretBox(0), 'S1');
    await serverNowHolds(ONE, TWO, THREE);
    await user.click(
      await screen.findByRole('button', { name: 'Discard my draft and load the server version' }),
    );
    expect(titleBox(1)).toHaveValue('two');
    expect(screen.queryByDisplayValue('S1')).toBeNull();
  });

  it("keeps a typed secret through the editor's own save", async () => {
    const { user, getManifestPreserved } = await renderServers(ONE, TWO);
    await user.type(titleBox(1), 'x');
    await user.type(secretBox(0), 'S1');
    await user.click(screen.getByRole('button', { name: 'Save config' }));
    await waitFor(() => {
      expect(getManifestPreserved.mock.calls.length).toBeGreaterThan(1);
    });
    await waitFor(() => {
      expect(screen.queryByText('Save changes before adding a secret')).toBeNull();
    });
    expect(titleBox(1)).toHaveValue('twox');
    expect(secretBox(0)).toHaveValue('S1');
  });
});

it('keeps a server being added editable and removable while its name passes an installed one', async () => {
  const user = userEvent.setup({ delay: null });
  renderWithProviders(<McpServersSection />, {
    client: {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(manifestOf([server('git')])),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listInstalledMarketplacePlugins: vi
        .fn()
        .mockResolvedValue(installedListing('acme/git-mcp', 'git')),
    },
  });
  expect(await screen.findByText(/^Installed from acme\/git-mcp/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Add server' }));
  await user.type(titleBox(1), 'git');
  expect(titleBox(1)).toHaveValue('git');
  expect(removeButton(2)).toBeEnabled();
  await user.type(titleBox(1), 'hub');
  expect(titleBox(1)).toHaveValue('github');
  expect(removeButton(1)).toBeDisabled();
});

describe('McpServersSection — focus after a server is removed by keyboard', () => {
  it.each([
    ['first', [ONE, TWO, THREE], 1, 'Remove server 1'],
    ['last', [ONE, TWO, THREE], 3, 'Remove server 2'],
    ['only', [ONE], 1, 'Add server'],
    ['one before a read-only', [ONE, INSTALLED, THREE], 1, 'Remove server 2'],
    ['last editable', [ONE, THREE, INSTALLED], 2, 'Remove server 1'],
    ['only editable', [INSTALLED, ONE], 2, 'Add server'],
  ])('moves on from the %s card', async (_place, servers, position, focused) => {
    const { user } = await renderServers(...servers);
    removeButton(position).focus();
    await user.keyboard('{Enter}');
    expect(screen.queryAllByRole('button', { name: /^Remove server/ })).toHaveLength(
      servers.length - 1,
    );
    expect(screen.getByRole('button', { name: focused })).toHaveFocus();
  });
});
