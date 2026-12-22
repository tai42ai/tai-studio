/**
 * The "Client credentials" dialog: the discovery it opens on, the service the secret goes
 * to, the save, and the secret kept out of every cache.
 */
import { ApiError, type VendorAppDiscovery } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ClientCredentialsDialog } from './client-credentials-dialog';
import { connector, makeClient, renderWithProviders } from './test-utils';

const SECRET = 'typed-client-secret-value';
const A = 'https://auth-a.example.net';
const B = 'https://auth-b.example.net';
const NO_LONGER_LISTED =
  'The sign-in service these credentials were set for is no longer listed by this server.';

function discovery(overrides: Partial<VendorAppDiscovery> = {}): VendorAppDiscovery {
  return {
    authorization_servers: [A],
    client_set: false,
    redirect_uri: 'https://studio.example.com/oauth/callback',
    ...overrides,
  };
}

function storedAt(issuer: string) {
  return {
    client_id: 'stored-id',
    issuer,
    secret_set: true,
    token_endpoint_auth_method: 'client_secret_post',
  };
}

function open(overrides: Parameters<typeof makeClient>[0] = {}) {
  const onClose = vi.fn();
  const ends = { act: { onDone: vi.fn(), onFailed: vi.fn() }, reload: { onFailed: vi.fn() } };
  const client = makeClient({
    getVendorAppDiscovery: vi.fn().mockResolvedValue(discovery()),
    getVendorApp: vi.fn().mockResolvedValue(storedAt(A)),
    setVendorApp: vi.fn().mockResolvedValue(storedAt(A)),
    ...overrides,
  });
  const utils = renderWithProviders(
    <ClientCredentialsDialog connector={connector()} ends={ends} onClose={onClose} />,
    { client },
  );
  return { ...utils, client, ends, onClose };
}

async function fill(clientId = 'the-id', secret = SECRET): Promise<void> {
  await waitFor(() => {
    expect(screen.getByLabelText('Client ID')).toBeEnabled();
  });
  fireEvent.change(screen.getByLabelText('Client ID'), { target: { value: clientId } });
  fireEvent.change(screen.getByLabelText('Client secret'), { target: { value: secret } });
}

const save = (): void => {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
};

describe('the discovery', () => {
  it("is the connector's, read at the open, the fields held meanwhile", async () => {
    const answer = deferred<VendorAppDiscovery>();
    const { client } = open({ getVendorAppDiscovery: vi.fn(() => answer.promise) });
    expect(
      screen.getByRole('dialog', { name: 'Client credentials for Acme Files' }),
    ).toHaveAccessibleDescription(
      "The ID and secret of the app you registered with this server's sign-in service.",
    );
    expect(screen.getByRole('status', { name: 'Looking up' })).toBeInTheDocument();
    expect(screen.getByLabelText('Client ID')).toBeDisabled();
    answer.resolve(discovery());
    expect(
      await screen.findByText('https://studio.example.com/oauth/callback'),
    ).toBeInTheDocument();
    expect(screen.getByText("Allow this address in the app's redirect settings.")).toBeVisible();
    expect(screen.getByLabelText('Client ID')).toHaveValue('');
    expect(screen.getByLabelText('Client secret')).toHaveValue('');
    expect(client.getVendorAppDiscovery).toHaveBeenCalledExactlyOnceWith(
      'acme-files',
      'acme_files',
      expect.any(AbortSignal),
    );
    expect(client.getVendorApp).not.toHaveBeenCalled();
  });

  it("shows its refusal, the server's text, and is made again on Retry", async () => {
    const message = 'no installed item acme-files ships connector acme_files';
    open({
      getVendorAppDiscovery: vi
        .fn()
        .mockRejectedValueOnce(new ApiError(message, 404))
        .mockResolvedValue(discovery()),
    });
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(A)).toBeInTheDocument();
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });

  it('says where sign-in cannot start from this address', async () => {
    open({
      getVendorAppDiscovery: vi.fn().mockResolvedValue(discovery({ redirect_uri: null })),
    });
    expect(
      await screen.findByText(
        'Sign-in cannot start from this address. Ask your operator to add it to the redirect allow-list.',
      ),
    ).toBeInTheDocument();
  });
});

describe('the sign-in service', () => {
  const several = (client_set: boolean) =>
    vi.fn().mockResolvedValue(discovery({ authorization_servers: [A, B], client_set }));

  it('is asked for among several, Save held until one is chosen', async () => {
    open({ getVendorAppDiscovery: several(false) });
    await fill();
    expect(screen.getByRole('combobox', { name: 'Sign-in service' })).toHaveTextContent(
      'Choose a sign-in service',
    );
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.blur(screen.getByLabelText('Client ID'));
    expect(screen.getByText('Choose the sign-in service this app belongs to.')).toBeInTheDocument();
  });

  it('is the stored one where credentials are set', async () => {
    const { client } = open({
      getVendorAppDiscovery: several(true),
      getVendorApp: vi.fn().mockResolvedValue(storedAt(B)),
    });
    await fill();
    expect(screen.getByRole('combobox', { name: 'Sign-in service' })).toHaveTextContent(B);
    save();
    await waitFor(() => {
      expect(client.setVendorApp).toHaveBeenCalledWith(
        'acme-files',
        'acme_files',
        expect.objectContaining({ issuer: B }),
      );
    });
  });

  it('is asked for, with a warning, where the stored one is listed no more', async () => {
    open({
      getVendorAppDiscovery: several(true),
      getVendorApp: vi.fn().mockResolvedValue(storedAt('https://old.example.net')),
    });
    expect(await screen.findByText(NO_LONGER_LISTED)).toBeInTheDocument();
    expect(screen.getByText('https://old.example.net')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Sign-in service' })).toHaveTextContent(
      'Choose a sign-in service',
    );
  });

  it('is asked for where the server registers apps by itself and no vendor app is stored', async () => {
    open({
      getVendorAppDiscovery: several(true),
      getVendorApp: vi.fn().mockRejectedValue(new ApiError('has no vendor app', 404)),
    });
    expect(await screen.findByRole('combobox', { name: 'Sign-in service' })).toBeInTheDocument();
    expect(screen.queryByText('has no vendor app')).not.toBeInTheDocument();
  });

  it('is not guessed where the stored one cannot be read', async () => {
    open({
      getVendorAppDiscovery: several(true),
      getVendorApp: vi.fn().mockRejectedValue(new ApiError('the store is down', 500)),
    });
    expect(await screen.findByText('the store is down')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('the save', () => {
  it('sends the id, the secret and the service, and closes', async () => {
    const { client, ends, onClose } = open();
    await fill(' the-id ');
    save();
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(ends.act.onDone).toHaveBeenCalledOnce();
    expect(ends.act.onFailed).not.toHaveBeenCalled();
    expect(client.setVendorApp).toHaveBeenCalledExactlyOnceWith('acme-files', 'acme_files', {
      client_id: 'the-id',
      client_secret: SECRET,
      issuer: A,
    });
  });

  it('sends no secret where none is given', async () => {
    const { client } = open();
    await fill('the-id', '');
    save();
    await waitFor(() => {
      expect(client.setVendorApp).toHaveBeenCalledWith(
        'acme-files',
        'acme_files',
        expect.objectContaining({ client_secret: null }),
      );
    });
  });

  it('holds the dialog until the answer, and keeps the fields on a refusal', async () => {
    const answer = deferred<never>();
    const { onClose, queryClient } = open({ setVendorApp: vi.fn(() => answer.promise) });
    await fill();
    save();
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    const cached = JSON.stringify([
      queryClient
        .getQueryCache()
        .getAll()
        .map(({ queryKey, state }) => [queryKey, state]),
      queryClient
        .getMutationCache()
        .getAll()
        .map(({ state }) => state),
    ]);
    expect(cached).toContain(A);
    expect(cached).not.toContain(SECRET);
    answer.reject(new ApiError('the server does not list the sign-in service', 400));
    expect(
      await screen.findByText('the server does not list the sign-in service'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Client ID')).toHaveValue('the-id');
    expect(screen.getByLabelText('Client secret')).toHaveValue(SECRET);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
