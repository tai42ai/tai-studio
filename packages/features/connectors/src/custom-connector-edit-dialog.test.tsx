import { type ApiClient, ApiError, type ConnectorTypeView } from '@tai42/api-client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { StoredConnector } from './custom-connector-draft';
import { EditCustomConnectorDialog, savedLine } from './custom-connector-edit-dialog';
import {
  connection,
  customSource,
  fullProjection,
  makeClient,
  renderWithProviders,
} from './test-utils';
import {
  codeType,
  OAUTH_CREDENTIAL,
  offered,
  storedCodeTool,
  storedConnector,
  urlType,
  WORD_COUNT,
} from './test-utils-custom-connector';

const OWN = connection({ connector_id: 'cc-1' });

async function open({
  stored = storedConnector(),
  connections = [],
  api = {},
  type = urlType(),
  opensOn = 'URL',
}: {
  stored?: StoredConnector;
  connections?: ReturnType<typeof connection>[];
  api?: Partial<ApiClient>;
  type?: ConnectorTypeView;
  /** The first box of the server step. */
  opensOn?: string;
} = {}) {
  const answer = { connector: stored, revoked_connections: 0 };
  const client = makeClient({
    getConnector: vi.fn().mockResolvedValue(stored),
    editConnector: vi.fn().mockResolvedValue(answer),
    discoverConnector: vi.fn().mockResolvedValue({ sign_in: null, name_hint: 'elsewhere' }),
    ...api,
  });
  const ends = { onSaved: vi.fn(), onClose: vi.fn() };
  renderWithProviders(
    <EditCustomConnectorDialog
      connector={stored}
      offered={offered([type])}
      servicesRead={{ isRefetchError: false, error: null, refetch: vi.fn() }}
      connections={connections}
      {...ends}
    />,
    { client, projection: fullProjection() },
  );
  const user = userEvent.setup();
  await screen.findByRole('textbox', { name: opensOn });
  return { client, ends, user, answer };
}

type User = ReturnType<typeof userEvent.setup>;

const press = (user: User, name: string) => user.click(screen.getByRole('button', { name }));
/** The first box of that name: a credential's fields, last on the step, hold a Name each too. */
const box = (name: string): HTMLElement => {
  const [first] = screen.getAllByRole('textbox', { name });
  if (first === undefined) throw new Error(`no ${name}`);
  return first;
};

async function retype(user: User, name: string, text: string): Promise<void> {
  await user.clear(box(name));
  await user.type(box(name), text);
}

describe('EditCustomConnectorDialog', () => {
  it('opens on the record, its type behind it and read-only', async () => {
    const { user } = await open();
    expect(screen.getByRole('dialog', { name: 'Edit Acme Tools' })).toBeInTheDocument();
    expect(box('URL')).toHaveValue('https://acme.example/mcp');
    expect(box('Headers 1 name')).toHaveValue('X-Team');
    expect(box('Name')).toHaveAttribute('readonly');
    expect(screen.getByRole('radio', { name: 'Fields' })).toBeChecked();
    expect(box('Label')).toHaveValue('API key');
    await user.click(screen.getByRole('button', { name: /^Type/ }));
    expect(screen.getByRole('radio', { name: 'Server by URL' })).toBeDisabled();
    await press(user, 'Next');
    expect(box('URL')).toHaveValue('https://acme.example/mcp');
  });

  it('saves a change that touches no connection without asking', async () => {
    const { client, ends, user, answer } = await open({ connections: [OWN] });
    await retype(user, 'Display name', 'Acme Two');
    expect(box('Name')).toHaveValue('acme_tools');
    await press(user, 'Save');
    await waitFor(() => {
      expect(ends.onSaved).toHaveBeenCalledWith(answer);
    });
    expect(client.editConnector).toHaveBeenCalledWith('cc-1', { display_name: 'Acme Two' });
  });

  it('opens on the session life set, and takes it off without asking', async () => {
    const source = customSource({ type: 'by-url', session_ttl_seconds: 3600 });
    const { client, user } = await open({
      stored: storedConnector({ source }),
      connections: [OWN],
    });
    const life = screen.getByRole('spinbutton', { name: 'Session life (seconds)' });
    expect(life).toHaveValue(3600);
    await user.clear(life);
    await press(user, 'Save');
    await waitFor(() => {
      expect(client.editConnector).toHaveBeenCalledWith('cc-1', { session_ttl_seconds: null });
    });
  });

  it('sends nothing while the session life is no number, and says so at its field', async () => {
    const source = customSource({ type: 'by-url', session_ttl_seconds: 3600 });
    const { client, user } = await open({ stored: storedConnector({ source }) });
    const life = screen.getByRole('spinbutton', { name: 'Session life (seconds)' });
    // A browser reads a text that is no number as empty, and tells it so.
    Object.defineProperty(life, 'validity', { configurable: true, value: { badInput: true } });
    fireEvent.change(life, { target: { value: '' } });
    await user.click(life);
    await user.keyboard('{Enter}');
    expect(life).toHaveAccessibleDescription(/Enter a number$/);
    await press(user, 'Save');
    expect(client.editConnector).not.toHaveBeenCalled();
    // Left and come back to, the step shows the value the record still has.
    await user.click(screen.getByRole('button', { name: /^Type/ }));
    await press(user, 'Next');
    expect(screen.getByRole('spinbutton', { name: 'Session life (seconds)' })).toHaveValue(3600);
  });

  it('confirms the one connection a change ends in the singular', async () => {
    const { user } = await open({ connections: [OWN] });
    await retype(user, 'URL', 'https://b.example');
    await press(user, 'Save');
    const confirm = within(await screen.findByRole('dialog', { name: 'Save Acme Tools?' }));
    expect(
      confirm.getByText(
        'This changes the server 1 connection was made for. It is revoked, and its owner connects again.',
      ),
    ).toBeInTheDocument();
  });

  it('confirms the connections a change ends, other people’s counted', async () => {
    const { client, user } = await open({
      stored: storedConnector({ others_connected: 2 }),
      connections: [
        OWN,
        connection({ connection_id: 'gone', connector_id: 'cc-1', state: 'revoked' }),
      ],
    });
    await retype(user, 'URL', 'https://b.example');
    await press(user, 'Save');
    const confirm = within(await screen.findByRole('dialog', { name: 'Save Acme Tools?' }));
    expect(
      confirm.getByText(
        'This changes the server 3 connections were made for (2 of other people). They are revoked, and their owners connect again.',
      ),
    ).toBeInTheDocument();
    expect(client.editConnector).not.toHaveBeenCalled();
    await user.click(confirm.getByRole('button', { name: 'Save and revoke' }));
    expect(client.editConnector).toHaveBeenCalledWith('cc-1', {
      definition: { url: 'https://b.example', headers: { 'X-Team': 'blue' } },
    });
  });

  it('asks nothing where no connection stands', async () => {
    const { client, user } = await open();
    await retype(user, 'URL', 'https://b.example');
    await press(user, 'Save');
    await waitFor(() => {
      expect(client.editConnector).toHaveBeenCalledTimes(1);
    });
  });

  it('confirms a rename, and shows its holders under the name', async () => {
    const text = 'connector acme_tools cannot be renamed — held by:\n- the hook alerts';
    const { user } = await open({
      api: { editConnector: vi.fn().mockRejectedValue(new ApiError(text, 409)) },
    });
    await press(user, 'Rename…');
    expect(box('Name')).toHaveFocus();
    await retype(user, 'Name', 'acme_two');
    await press(user, 'Save');
    const confirm = within(await screen.findByRole('dialog', { name: 'Save Acme Tools?' }));
    expect(confirm.getByText('Its tools are renamed.')).toBeInTheDocument();
    await user.click(confirm.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(box('Name')).toHaveAccessibleDescription(expect.stringContaining('the hook alerts'));
    });
    await waitFor(() => {
      expect(box('Name')).toHaveFocus();
    });
  });

  it('takes the record’s sign-in as its address’s answer, and looks another up', async () => {
    const stored = storedConnector({
      credential: {
        ...OAUTH_CREDENTIAL,
        client: { client_id: 'abc', token_endpoint_auth_method: 'none' },
      },
      ways: [
        {
          id: 'signin',
          label: 'Sign in',
          kind: 'oauth',
          fields: [],
          issuer: OAUTH_CREDENTIAL.issuer,
          automatic_client: 'dynamic',
        },
      ],
    });
    const { client, user } = await open({ stored });
    expect(
      screen.getByText('People sign in at https://login.acme.example. Your client credentials'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Client abc · Authentication: none. Fill the fields below to replace it; left empty, they leave it.',
      ),
    ).toBeInTheDocument();
    await user.click(box('URL'));
    await user.tab();
    expect(client.discoverConnector).not.toHaveBeenCalled();
    await retype(user, 'URL', 'https://b.example');
    await user.tab();
    expect(await screen.findByText(/^No sign-in published/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Sign in (OAuth)' })).toBeChecked();
    expect(box('Display name')).toHaveValue('Acme Tools');
  });

  it("keeps the variables a code tool names, one out of its owner's reach among them", async () => {
    const { client, user } = await open({
      stored: storedCodeTool(),
      type: codeType(),
      opensOn: 'Code',
      api: {
        listVariables: vi.fn().mockResolvedValue({
          items: [
            { name: 'API_KEY', secret: true },
            { name: 'ZONE', secret: false },
          ],
        }),
      },
    });
    expect(await screen.findByRole('checkbox', { name: 'REGION' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'API_KEY' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'ZONE' }));
    await user.click(screen.getByRole('checkbox', { name: 'REGION' }));
    await press(user, 'Save');
    expect(screen.queryByText('Starting Word count…')).not.toBeInTheDocument();
    expect(client.editConnector).toHaveBeenCalledWith('cc-1', {
      definition: {
        code: WORD_COUNT,
        packages: ['httpx==0.28.1'],
        connections: ['mail'],
        variables: ['API_KEY', 'ZONE'],
      },
    });
  });

  it('names the variables picked where the caller may not read them', async () => {
    await open({
      stored: storedCodeTool(),
      type: codeType(),
      opensOn: 'Code',
      api: { listVariables: vi.fn().mockRejectedValue(new ApiError('forbidden', 403)) },
    });
    expect(
      await screen.findByText(
        'Picked: API_KEY, REGION. Picking variables is outside your access — it needs read access to variables.',
      ),
    ).toBeInTheDocument();
  });

  it.each([
    'sandbox_profile small is not yours or does not exist',
    'sandbox profile small is disabled',
  ])('says a sandbox profile refused with %j under it', async (text) => {
    const refusal = new ApiError(text, 400, undefined, undefined, {
      error: text,
      field: 'sandbox_profile',
    });
    const { user } = await open({
      stored: storedCodeTool(),
      type: codeType(),
      opensOn: 'Code',
      api: {
        listSandboxProfiles: vi.fn().mockResolvedValue({ items: [] }),
        editConnector: vi.fn().mockRejectedValue(refusal),
      },
    });
    await retype(user, 'Display name', 'Word tally');
    await press(user, 'Save');
    expect(await screen.findByText(text)).toBeInTheDocument();
    const profile = screen.getByRole('combobox', { name: 'Sandbox profile' });
    expect(profile).toBeInvalid();
    await waitFor(() => {
      expect(profile).toHaveFocus();
    });
  });

  it('says a failed read, and reads again', async () => {
    const getConnector = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('boom', 500))
      .mockResolvedValue(storedConnector());
    const client = makeClient({ getConnector });
    renderWithProviders(
      <EditCustomConnectorDialog
        connector={storedConnector()}
        offered={offered([urlType()])}
        servicesRead={{ isRefetchError: false, error: null, refetch: vi.fn() }}
        connections={[]}
        onSaved={vi.fn()}
        onClose={vi.fn()}
      />,
      { client, projection: fullProjection() },
    );
    expect(await screen.findByText('boom')).toBeInTheDocument();
    await press(userEvent.setup(), 'Retry');
    expect(await screen.findByRole('textbox', { name: 'URL' })).toBeInTheDocument();
  });
});

describe('savedLine', () => {
  it('counts the connections the edit ended', () => {
    const connector = storedConnector();
    expect(savedLine({ connector, revoked_connections: 0 })).toBe('Saved.');
    expect(savedLine({ connector, revoked_connections: 2 })).toBe('Saved. Revoked 2 connections.');
  });
});
