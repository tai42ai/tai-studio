/**
 * The "Add MCP server" dialog: the address and its look-up, the fields the look-up fills,
 * the install's body and refusal, and what follows an install.
 */
import { ApiError, type DiscoveredServer, type MarketplaceInstallResult } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AddServerDialog } from './add-server-dialog';
import { connectionsKey, connectorsKey } from './keys';
import {
  connector,
  connectorsAnswer,
  discovered,
  installReceipt,
  makeClient,
  renderWithProviders,
} from './test-utils';

const ADDRESS = 'https://mcp.example.com/mcp';

const added = connector({
  id: 'remote_files',
  item: 'remote_files',
  display_name: 'Remote files',
});

function receipt(reload: Partial<MarketplaceInstallResult['reload']> = {}) {
  const base = installReceipt();
  return { ...base, ref: 'remote_files', reload: { ...base.reload, ...reload } };
}

const AWAITING = { awaiting_respawn: [{ name: 'serve-a', keys: ['TAI_KEY'] }] };

function open(overrides: Parameters<typeof makeClient>[0] = {}) {
  const onClose = vi.fn();
  const ends = { act: { onDone: vi.fn(), onFailed: vi.fn() }, reload: { onFailed: vi.fn() } };
  const onNeedsCredentials = vi.fn();
  const client = makeClient({
    lookUpMarketplaceAddress: vi.fn().mockResolvedValue(discovered()),
    installMarketplacePlugin: vi.fn().mockResolvedValue(receipt()),
    listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([added])),
    ...overrides,
  });
  const utils = renderWithProviders(
    <AddServerDialog ends={ends} onNeedsCredentials={onNeedsCredentials} onClose={onClose} />,
    { client },
  );
  return { ...utils, client, ends, onClose, onNeedsCredentials, user: userEvent.setup() };
}

type Opened = ReturnType<typeof open>;

async function lookUp({ user }: Opened, address = ADDRESS): Promise<void> {
  await user.type(screen.getByLabelText('Server address'), `${address}{Enter}`);
}

async function openDetails(overrides: Parameters<typeof makeClient>[0] = {}): Promise<Opened> {
  const opened = open(overrides);
  await lookUp(opened);
  await screen.findByLabelText('Identifier');
  return opened;
}

const escape = (): void => {
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
};

const pressOverlay = async (): Promise<void> => {
  const overlay = document.querySelector<HTMLElement>('.tai-overlay');
  if (overlay === null) throw new Error('the dialog draws no overlay');
  await userEvent.setup({ pointerEventsCheck: 0 }).click(overlay);
};

const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};

describe('the address', () => {
  it('is asked for first, focused and described', () => {
    open();
    const field = screen.getByLabelText('Server address');
    expect(screen.getByRole('dialog', { name: 'Add MCP server' })).toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute('placeholder', ADDRESS);
    expect(field).toHaveAccessibleDescription('The URL of an MCP server that signs in with OAuth.');
  });

  it('is checked before any look-up', async () => {
    const opened = open();
    await lookUp(opened, 'http://mcp.example.com/mcp');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an https address.');
    expect(opened.client.lookUpMarketplaceAddress).not.toHaveBeenCalled();
  });

  it('is looked up on Enter once', async () => {
    const answer = deferred<DiscoveredServer>();
    const opened = open({ lookUpMarketplaceAddress: vi.fn(() => answer.promise) });
    await lookUp(opened);
    expect(await screen.findByRole('status', { name: 'Looking up' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Look up/ }));
    expect(opened.client.lookUpMarketplaceAddress).toHaveBeenCalledExactlyOnceWith(ADDRESS);
    answer.resolve(discovered());
    expect(await screen.findByLabelText('Identifier')).toHaveFocus();
  });

  it.each([
    { way: 'Escape', leave: (user: Opened['user']) => user.keyboard('{Escape}') },
    { way: 'the overlay', leave: pressOverlay },
    {
      way: 'Cancel',
      leave: (user: Opened['user']) => user.click(screen.getByRole('button', { name: 'Cancel' })),
    },
  ])('may be left by $way while it is looked up', async ({ leave }) => {
    const opened = open({
      lookUpMarketplaceAddress: vi.fn(() => new Promise<DiscoveredServer>(() => undefined)),
    });
    await lookUp(opened);
    await screen.findByRole('status', { name: 'Looking up' });
    await leave(opened.user);
    expect(opened.onClose).toHaveBeenCalledOnce();
  });

  it("shows the look-up's refusal under the field until the address changes", async () => {
    const message = 'The server publishes no sign-in information.';
    const opened = open({
      lookUpMarketplaceAddress: vi.fn().mockRejectedValue(new ApiError(message, 400)),
    });
    await lookUp(opened);
    const field = screen.getByLabelText('Server address');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(field).toBeInvalid();
    expect(field).toHaveValue(ADDRESS);
    expect(field).toHaveFocus();
    await opened.user.type(field, '2');
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });

  it('says the connection store is off as a state, not as an error', async () => {
    const opened = open({
      lookUpMarketplaceAddress: vi
        .fn()
        .mockRejectedValue(
          new ApiError('The connector store is not set.', 501, 'connectors-not-configured'),
        ),
    });
    await lookUp(opened);
    expect(await screen.findByText(/The connector store is not set\./)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('the details', () => {
  it('sum up what the look-up found and open on what it suggests', async () => {
    await openDetails();
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('login.example.com')).toBeInTheDocument();
    expect(within(dialog).getByText('Automatic')).toBeInTheDocument();
    expect(within(dialog).getAllByRole('textbox')).toEqual([
      screen.getByLabelText('Identifier'),
      screen.getByLabelText('Name'),
      screen.getByLabelText('Scopes'),
    ]);
    expect(screen.getByLabelText('Identifier')).toHaveValue('remote_files');
    expect(screen.getByLabelText('Identifier')).toHaveAccessibleDescription(
      'Used in tool names. Lowercase letters, digits and underscores, starting with a letter.',
    );
    expect(screen.getByLabelText('Name')).toHaveValue('Remote files');
    expect(screen.getByLabelText('Scopes')).toHaveValue('files.read files.write');
  });

  it('say where a server needs client credentials', async () => {
    await openDetails({
      lookUpMarketplaceAddress: vi.fn().mockResolvedValue(discovered({ automatic_client: false })),
    });
    expect(screen.getByText('Needs client credentials')).toBeInTheDocument();
    expect(
      screen.getByText(
        'This server does not register apps by itself. After you add it, set its client ID and secret.',
      ),
    ).toBeInTheDocument();
  });

  it.each(['Change', 'Back'])('go back to the address, kept, on "%s"', async (name) => {
    await openDetails();
    press(name);
    expect(screen.getByLabelText('Server address')).toHaveValue(ADDRESS);
  });

  it('are checked before any install', async () => {
    const { client, user } = await openDetails();
    await user.clear(screen.getByLabelText('Identifier'));
    await user.clear(screen.getByLabelText('Name'));
    press('Add');
    expect(screen.getByLabelText('Identifier')).toBeInvalid();
    expect(screen.getByLabelText('Name')).toBeInvalid();
    expect(client.installMarketplacePlugin).not.toHaveBeenCalled();
  });

  it('are sent as typed, the dialog held while the install runs', async () => {
    const answer = deferred<MarketplaceInstallResult>();
    const { client, user, onClose } = await openDetails({
      installMarketplacePlugin: vi.fn(() => answer.promise),
    });
    const scopes = screen.getByLabelText('Scopes');
    await user.clear(scopes);
    await user.type(scopes, 'files.read{Enter}');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Adding…' })).toBeInTheDocument();
    });
    expect(client.installMarketplacePlugin).toHaveBeenCalledExactlyOnceWith({
      address: ADDRESS,
      name: 'remote_files',
      display_name: 'Remote files',
      scopes: ['files.read'],
    });
    escape();
    await pressOverlay();
    for (const name of ['Back', 'Change']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
    expect(onClose).not.toHaveBeenCalled();
    answer.resolve(receipt());
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  it("show the install's refusal under the footer and stay", async () => {
    const error = new ApiError('remote_files is already installed', 409);
    const { ends, onClose } = await openDetails({
      installMarketplacePlugin: vi.fn().mockRejectedValue(error),
    });
    press('Add');
    const refusal = await screen.findByText(/remote_files is already installed/);
    const add = screen.getByRole('button', { name: 'Add' });
    expect(add.compareDocumentPosition(refusal)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByLabelText('Identifier')).toHaveValue('remote_files');
    expect(ends.act.onFailed).toHaveBeenCalledExactlyOnceWith({
      kind: 'server-refused',
      act: 'add server',
      service: 'Remote files',
      error,
    });
    expect(ends.act.onDone).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('the added server', () => {
  const needing = {
    lookUpMarketplaceAddress: vi.fn().mockResolvedValue(discovered({ automatic_client: false })),
  };

  it('closes the dialog where it registers apps by itself, its screen read again', async () => {
    const { queryClient, ends, onClose, onNeedsCredentials } = await openDetails();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    press('Add');
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(ends.act.onDone).toHaveBeenCalledOnce();
    expect(ends.act.onFailed).not.toHaveBeenCalled();
    expect(onNeedsCredentials).not.toHaveBeenCalled();
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      connectorsKey,
      connectionsKey,
      ['marketplace', 'installed'],
    ]);
  });

  it('is handed on for its credentials once its connector is listed', async () => {
    const listed = deferred<ReturnType<typeof connectorsAnswer>>();
    const { onClose, onNeedsCredentials } = await openDetails({
      ...needing,
      listConnectors: vi.fn(() => listed.promise),
    });
    press('Add');
    expect(
      await screen.findByRole('status', {
        name: 'Waiting for the workers to load Remote files…',
      }),
    ).toBeInTheDocument();
    expect(onNeedsCredentials).not.toHaveBeenCalled();
    listed.resolve(connectorsAnswer([added]));
    await waitFor(() => {
      expect(onNeedsCredentials).toHaveBeenCalledExactlyOnceWith(added);
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    { what: 'registers apps by itself', overrides: {} },
    { what: 'needs credentials', overrides: needing },
  ])('that $what stays on the report of a reload that fell short', async ({ overrides }) => {
    const { onClose, onNeedsCredentials } = await openDetails({
      ...overrides,
      installMarketplacePlugin: vi.fn().mockResolvedValue(receipt(AWAITING)),
    });
    press('Add');
    expect(await screen.findByText('serve-a')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add' })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(onNeedsCredentials).not.toHaveBeenCalled();
    press('Close');
    expect(onClose).toHaveBeenCalledOnce();
  });
});
