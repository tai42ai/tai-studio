import {
  type ApiClient,
  ApiError,
  type ConnectorDiscovery,
  type ConnectorTypeView,
  type ConnectorView,
} from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { sandboxProfile } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AddCustomConnectorDialog } from './custom-connector-create-dialog';
import {
  connector,
  fullProjection,
  makeClient,
  READ_ONLY_ROUTES,
  renderWithProviders,
  scopedProjection,
} from './test-utils';
import {
  codeType,
  commandType,
  definitionField,
  offered,
  SOURCE,
  storedCodeTool,
  urlType,
  WORD_COUNT,
} from './test-utils-custom-connector';

const SIGN_IN: ConnectorDiscovery = {
  sign_in: {
    issuer: 'https://login.acme.example',
    resource: 'https://acme.example/mcp',
    scopes: [],
    automatic_client: 'dynamic',
  },
  name_hint: 'Acme Tools',
};

const CREATED = connector({
  id: 'cc-1',
  name: 'acme_tools',
  display_name: 'Acme Tools',
  source: SOURCE,
  noun: { one: 'connection', many: 'connections' },
  ways: [{ id: 'connect', label: 'Connect', kind: 'none', fields: [] }],
});

function open({
  types = [urlType(), commandType()],
  connectors = [],
  api = {},
  projection = fullProjection(),
}: {
  types?: ConnectorTypeView[];
  connectors?: ConnectorView[];
  api?: Partial<ApiClient>;
  projection?: ReturnType<typeof fullProjection>;
} = {}) {
  const client = makeClient({
    discoverConnector: vi.fn().mockResolvedValue(SIGN_IN),
    createConnector: vi.fn().mockResolvedValue(CREATED),
    getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
    listPrincipals: vi
      .fn()
      .mockResolvedValue([{ user_id: 'u-bob', display_name: 'Bob', kind: 'human' }]),
    listSandboxProfiles: vi.fn().mockResolvedValue({ items: [] }),
    listTokensPayload: vi.fn().mockResolvedValue([]),
    listVariables: vi.fn().mockResolvedValue({ items: [] }),
    ...api,
  });
  const ends = {
    onCreated: vi.fn(),
    onConnected: vi.fn(),
    onConnectFailed: vi.fn(),
    onNotConnected: vi.fn(),
    onClose: vi.fn(),
  };
  renderWithProviders(
    <AddCustomConnectorDialog
      offered={offered(types, connectors)}
      servicesRead={{ isRefetchError: false, error: null, refetch: vi.fn() }}
      {...ends}
    />,
    { client, projection },
  );
  return { client, ends, user: userEvent.setup() };
}

type User = ReturnType<typeof userEvent.setup>;

const press = (user: User, name: string) => user.click(screen.getByRole('button', { name }));
const pick = (user: User, name: string) => user.click(screen.getByRole('radio', { name }));
const box = (name: string | RegExp) => screen.getByRole('textbox', { name });

/** Fills the server step of a server by address, its sign-in found, and goes on. */
async function toSharing(user: User): Promise<void> {
  await press(user, 'Next');
  await user.type(box('URL'), 'https://acme.example/mcp');
  await user.tab();
  await screen.findByText('Sign-in found at https://login.acme.example');
  await press(user, 'Next');
  await screen.findByRole('radio', { name: 'Only me' });
}

describe('AddCustomConnectorDialog — Type', () => {
  it('shows a card per type, one not offered saying why, and opens on the first offered', () => {
    open({
      types: [commandType({ unavailable_reason: 'No sandbox is set up.' }), urlType()],
    });
    expect(screen.getByRole('dialog', { name: 'Add custom connector' })).toBeInTheDocument();
    const off = screen.getByRole('radio', { name: 'Server by command' });
    expect(off).toBeDisabled();
    expect(off).toHaveAccessibleDescription(/runs for you\. ?No sandbox is set up\./);
    expect(screen.getByRole('radio', { name: 'Server by URL' })).toBeChecked();
  });

  it('goes no further where no type is offered', () => {
    open({ types: [urlType({ unavailable_reason: 'Off.' })] });
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });
});

describe('AddCustomConnectorDialog — Server', () => {
  it('looks an address up as it is left, and takes the names and the sign-in from it', async () => {
    const answer = deferred<ConnectorDiscovery>();
    const { client, user } = open({
      api: { discoverConnector: vi.fn().mockReturnValue(answer.promise) },
    });
    await press(user, 'Next');
    expect(screen.getByRole('radio', { name: 'Fields' })).toBeChecked();
    await user.type(box('URL'), 'https://acme.example/mcp');
    await user.tab();
    expect(screen.getByText('Looking up the sign-in…')).toBeInTheDocument();
    answer.resolve(SIGN_IN);
    await screen.findByText('Sign-in found at https://login.acme.example');
    expect(box('Display name')).toHaveValue('Acme Tools');
    expect(box('Name')).toHaveValue('acme_tools');
    expect(screen.getByRole('radio', { name: 'Sign in (OAuth)' })).toBeChecked();
    expect(
      screen.getByText('People sign in at https://login.acme.example. Automatic registration'),
    ).toBeInTheDocument();
    expect(screen.getByText('https://studio.example/callback')).toBeInTheDocument();
    await user.type(box('Client ID'), 'abc');
    expect(
      screen.getByText('People sign in at https://login.acme.example. Your client credentials'),
    ).toBeInTheDocument();
    expect(client.discoverConnector).toHaveBeenCalledTimes(1);
  });

  it('says where no sign-in is published, and moves nothing the maker picked', async () => {
    const { user } = open({
      api: {
        discoverConnector: vi.fn().mockResolvedValue({ sign_in: null, name_hint: 'acme.example' }),
      },
    });
    await press(user, 'Next');
    await pick(user, 'No credential');
    await user.type(box('URL'), 'https://acme.example/mcp');
    await user.tab();
    expect(
      await screen.findByText('No sign-in published. Connect with a key or no credential.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'No credential' })).toBeChecked();
  });

  it('says a failed look-up, and asks again as Sign in is chosen', async () => {
    const discoverConnector = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('the server did not answer', 400))
      .mockResolvedValueOnce(SIGN_IN);
    const { user } = open({ api: { discoverConnector } });
    await press(user, 'Next');
    await user.type(box('URL'), 'https://acme.example/mcp');
    await user.tab();
    expect(await screen.findByText('the server did not answer')).toBeInTheDocument();
    await pick(user, 'Sign in (OAuth)');
    expect(await screen.findByText(/^Sign-in found/)).toBeInTheDocument();
    expect(discoverConnector).toHaveBeenCalledTimes(2);
  });

  it('says what is missing under each field and puts the focus on the first', async () => {
    const { user } = open();
    await press(user, 'Next');
    await press(user, 'Next');
    expect(screen.getByText('URL is required.')).toBeInTheDocument();
    expect(screen.getByText('Label is required.')).toBeInTheDocument();
    await waitFor(() => {
      expect(box('URL')).toHaveFocus();
    });
  });

  it('draws the lines, the profile and the plain fields of a server by command', async () => {
    const { client, user } = open({ types: [commandType()] });
    await press(user, 'Next');
    await user.type(box('Command'), 'uvx');
    await user.type(box('Arguments (optional)'), 'acme{Enter}--fast');
    await user.type(box('Display name'), 'Acme');
    expect(screen.getByRole('combobox', { name: 'Sandbox profile' })).toHaveTextContent(
      'Deployment default',
    );
    expect(screen.getByRole('combobox', { name: 'Sandbox profile' })).toHaveAccessibleDescription(
      "Your tool's sandbox runs with these limits, whoever calls it.",
    );
    expect(screen.queryByRole('textbox', { name: 'Prefix' })).not.toBeInTheDocument();
    const row = within(screen.getByRole('group', { name: 'Field 1' }));
    await user.type(row.getByRole('textbox', { name: 'Name' }), 'ACME_KEY');
    await user.type(row.getByRole('textbox', { name: 'Label' }), 'Key');
    await press(user, 'Next');
    await press(user, 'Create');
    expect(client.createConnector).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'acme',
        type: 'by-command',
        definition: { command: 'uvx', args: ['acme', '--fast'] },
        credential: {
          kind: 'form',
          fields: [{ name: 'ACME_KEY', label: 'Key', prefix: '', secret: true, required: true }],
        },
      }),
    );
  });

  it('adds and removes fields, the quick picks filling a header', async () => {
    const { user } = open();
    await press(user, 'Next');
    await press(user, 'Authorization: <value>');
    const second = within(screen.getByRole('group', { name: 'Field 2' }));
    expect(second.getByRole('textbox', { name: 'Name' })).toHaveValue('Authorization');
    expect(second.getByRole('textbox', { name: 'Prefix' })).toHaveValue('');
    await press(user, 'Remove field 2');
    expect(screen.getByRole('button', { name: 'Remove field 1' })).toHaveFocus();
    await press(user, 'Remove field 1');
    expect(screen.getByRole('button', { name: 'Add field' })).toHaveFocus();
  });

  it('picks the connectors a server is given, None where there is none', async () => {
    const type = commandType({
      definition: [definitionField({ field: 'uses', label: 'Connectors', kind: 'connectors' })],
    });
    const { user } = open({ types: [type] });
    await press(user, 'Next');
    const group = screen.getByRole('group', { name: 'Connectors (optional)' });
    expect(within(group).getByText('None')).toBeInTheDocument();
  });
});

describe('AddCustomConnectorDialog — what the server runs with', () => {
  const PROFILE = sandboxProfile({ network: 'egress', cpu: 2, idle_seconds: 600 });
  const type = commandType({
    runs_as: 'optional',
    definition: [definitionField({ field: 'uses', label: 'Connectors', kind: 'connectors' })],
    credential: { kinds: ['none'], field_name: null, prefix: false },
  });

  it('sends the profile, the key and the connectors picked', async () => {
    const { client, user } = open({
      types: [type],
      connectors: [connector(), connector({ id: 'many', cardinality: 'many' })],
      api: {
        listSandboxProfiles: vi.fn().mockResolvedValue({ items: [PROFILE] }),
        listTokensPayload: vi
          .fn()
          .mockResolvedValue([{ user_id: 'svc-events', policy_data: { owner_user_id: 'u-test' } }]),
      },
    });
    await press(user, 'Next');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.getByText('acme_files')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Acme Files' }));
    await user.type(box('Display name'), 'Acme');
    await user.click(screen.getByRole('combobox', { name: 'Sandbox profile' }));
    await user.click(
      screen.getByRole('option', { name: 'small — egress · 2 cpu · default MiB · idle 600 s' }),
    );
    const runsAs = screen.getByRole('combobox', { name: 'Runs as' });
    expect(runsAs).toHaveTextContent('None');
    await user.click(runsAs);
    await user.click(screen.getByRole('option', { name: 'svc-events' }));
    await press(user, 'Next');
    await press(user, 'Create');
    expect(client.createConnector).toHaveBeenCalledWith(
      expect.objectContaining({
        definition: { uses: ['acme_files'] },
        sandbox_profile: 'small',
        runs_as: 'svc-events',
        credential: { kind: 'none' },
      }),
    );
  });

  it('says a deployment with no connection store as a state, on the server step', async () => {
    const text = 'connectors are not configured';
    const { user } = open({
      types: [type],
      api: {
        createConnector: vi
          .fn()
          .mockRejectedValue(new ApiError(text, 501, 'connectors-not-configured')),
      },
    });
    await press(user, 'Next');
    await user.type(box('Display name'), 'Acme');
    await press(user, 'Next');
    await press(user, 'Create');
    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument();
    expect(box('Display name')).toHaveValue('Acme');
  });
});

describe('AddCustomConnectorDialog — a code tool', () => {
  const VARIABLES = {
    items: [
      { name: 'API_KEY', secret: true },
      { name: 'REGION', secret: false },
    ],
  };
  const variables = () => within(screen.getByRole('group', { name: 'Variables (optional)' }));

  it('has its card, and its fields as declared, the code at its example', async () => {
    const type = codeType();
    const { user } = open({ types: [type] });
    expect(screen.getByRole('radio', { name: 'Code tool (Python)' })).toHaveAccessibleDescription(
      type.description,
    );
    await press(user, 'Next');
    for (const { help } of type.definition) expect(screen.getByText(help)).toBeInTheDocument();
    expect(box('Code')).toHaveValue(WORD_COUNT);
    expect(box('Packages (optional)')).toHaveValue('');
    expect(
      within(screen.getByRole('group', { name: 'Connections (optional)' })).getByText('None'),
    ).toBeInTheDocument();
    expect(await variables().findByText('None')).toBeInTheDocument();
    expect(screen.getByText(/Of a variable they read the name, never its value\.$/)).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Runs as' })).toHaveTextContent('None');
    expect(screen.getByRole('radio', { name: 'No credential' })).toBeChecked();
  });

  it('picks variables by name, a secret one marked, and sends them', async () => {
    const { client, user } = open({
      types: [codeType()],
      api: { listVariables: vi.fn().mockResolvedValue(VARIABLES) },
    });
    await press(user, 'Next');
    const secret = await variables().findByRole('checkbox', { name: 'API_KEY' });
    expect(secret).toHaveAccessibleDescription('Secret');
    expect(variables().getAllByText('Secret')).toHaveLength(1);
    const plain = variables().getByRole('checkbox', { name: 'REGION' });
    secret.focus();
    await user.keyboard(' ');
    await user.tab();
    expect(variables().getAllByRole('button', { name: 'Copy' })[0]).toHaveFocus();
    await user.tab();
    expect(plain).toHaveFocus();
    await user.keyboard(' ');
    await user.click(secret);
    await user.type(box('Display name'), 'Word count');
    await press(user, 'Next');
    await press(user, 'Create');
    expect(client.createConnector).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'code-python',
        definition: { code: WORD_COUNT, variables: ['REGION'] },
        credential: { kind: 'none' },
      }),
    );
  });

  it('says a failed read of the variables, and reads again', async () => {
    const listVariables = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('the store did not answer', 503))
      .mockResolvedValueOnce(VARIABLES);
    const { user } = open({ types: [codeType()], api: { listVariables } });
    await press(user, 'Next');
    expect(await variables().findByText('the store did not answer')).toBeInTheDocument();
    await user.click(variables().getByRole('button', { name: 'Retry' }));
    expect(await variables().findByRole('checkbox', { name: 'REGION' })).toBeInTheDocument();
  });

  it('says variables the caller may not read as outside their access', async () => {
    const { user } = open({
      types: [codeType()],
      api: { listVariables: vi.fn().mockRejectedValue(new ApiError('forbidden', 403)) },
    });
    await press(user, 'Next');
    expect(
      await variables().findByText(
        'Picking variables is outside your access — it needs read access to variables.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('reads no variables for a type that names none', async () => {
    const { client, user } = open({ types: [commandType()] });
    await press(user, 'Next');
    expect(box('Command')).toBeInTheDocument();
    expect(screen.queryByText(/Of a variable/)).not.toBeInTheDocument();
    expect(client.listVariables).not.toHaveBeenCalled();
  });

  it('goes back to the packages where one is not pinned', async () => {
    const text = 'connector word_count: package httpx must be pinned as name==version';
    const { user } = open({
      types: [codeType()],
      api: { createConnector: vi.fn().mockRejectedValue(new ApiError(text, 400)) },
    });
    await press(user, 'Next');
    await user.type(box('Packages (optional)'), 'httpx');
    await user.type(box('Display name'), 'Word count');
    await press(user, 'Next');
    await press(user, 'Create');
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(box('Packages (optional)')).toBeInvalid();
  });

  it.each([
    'sandbox_profile small is not yours or does not exist',
    'sandbox profile small is disabled',
  ])('goes back to the sandbox profile refused with %j', async (text) => {
    const refusal = new ApiError(text, 400, undefined, undefined, {
      error: text,
      field: 'sandbox_profile',
    });
    const { user } = open({
      types: [codeType()],
      api: { createConnector: vi.fn().mockRejectedValue(refusal) },
    });
    await press(user, 'Next');
    await user.type(box('Display name'), 'Word count');
    await press(user, 'Next');
    await press(user, 'Create');
    expect(await screen.findByText(text)).toBeInTheDocument();
    const profile = screen.getByRole('combobox', { name: 'Sandbox profile' });
    expect(profile).toBeInvalid();
    await waitFor(() => {
      expect(profile).toHaveFocus();
    });
  });

  it("connects under its declaration's line", async () => {
    const { user } = open({
      types: [codeType()],
      api: { createConnector: vi.fn().mockResolvedValue(storedCodeTool()) },
    });
    await press(user, 'Next');
    await user.type(box('Display name'), 'Word count');
    await press(user, 'Next');
    await press(user, 'Create');
    expect(await screen.findByText("This tool is Alice's code.")).toBeInTheDocument();
  });
});

describe('AddCustomConnectorDialog — Create', () => {
  it('creates it for named people, then connects it', async () => {
    const { client, ends, user } = open();
    await toSharing(user);
    await pick(user, 'Named people');
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
    await user.click(await screen.findByRole('combobox', { name: 'Add a person' }));
    await user.click(await screen.findByRole('option', { name: 'Bob (u-bob)' }));
    await press(user, 'Create');
    expect(await screen.findByRole('button', { name: 'Skip for now' })).toBeInTheDocument();
    expect(client.createConnector).toHaveBeenCalledWith({
      name: 'acme_tools',
      display_name: 'Acme Tools',
      description: '',
      category: 'other',
      type: 'by-url',
      definition: { url: 'https://acme.example/mcp' },
      credential: { kind: 'oauth' },
      with: ['u-bob'],
    });
    expect(ends.onCreated).toHaveBeenCalledWith(CREATED);
    expect(ends.onClose).not.toHaveBeenCalled();
    await press(user, 'Skip for now');
    expect(ends.onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on the created connector where the session may not connect', async () => {
    const { ends, user } = open({ projection: scopedProjection({ routes: READ_ONLY_ROUTES }) });
    await toSharing(user);
    await press(user, 'Create');
    await waitFor(() => {
      expect(ends.onClose).toHaveBeenCalledTimes(1);
    });
    expect(ends.onCreated).toHaveBeenCalledWith(CREATED);
  });

  it('goes back to the field a refusal names, what was typed standing', async () => {
    const text = 'acme_tools is taken by the preset acme_tools';
    const { user } = open({
      api: { createConnector: vi.fn().mockRejectedValue(new ApiError(text, 409)) },
    });
    await toSharing(user);
    await press(user, 'Create');
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(box('Name')).toHaveAccessibleDescription(expect.stringContaining(text));
    await waitFor(() => {
      expect(box('Name')).toHaveFocus();
    });
    expect(box('URL')).toHaveValue('https://acme.example/mcp');
  });

  it('sends the session life typed, and goes back to it where it is refused', async () => {
    const text = 'invalid connector: session_ttl_seconds: Input should be greater than 0';
    const { client, user } = open({
      api: { createConnector: vi.fn().mockRejectedValue(new ApiError(text, 400)) },
    });
    await press(user, 'Next');
    const life = screen.getByRole('spinbutton', { name: 'Session life (seconds)' });
    expect(life).toHaveValue(null);
    expect(life).toHaveAccessibleDescription(
      "How long a connection made with it lasts without being used. Empty uses the installation's value.",
    );
    await user.type(life, '0');
    await user.type(box('URL'), 'https://acme.example/mcp');
    await user.tab();
    await screen.findByText('Sign-in found at https://login.acme.example');
    await press(user, 'Next');
    await press(user, 'Create');
    expect(client.createConnector).toHaveBeenCalledWith(
      expect.objectContaining({ session_ttl_seconds: 0 }),
    );
    expect(await screen.findByText(text)).toBeInTheDocument();
    const refused = screen.getByRole('spinbutton', { name: 'Session life (seconds)' });
    expect(refused).toHaveValue(0);
    expect(refused).toHaveAccessibleDescription(expect.stringContaining(text));
    await waitFor(() => {
      expect(refused).toHaveFocus();
    });
  });

  it('goes back to the credential where the server refuses a field declared twice', async () => {
    const text =
      'invalid connector: credential.fields: Value error, field Authorization is declared twice';
    const { user } = open({
      api: { createConnector: vi.fn().mockRejectedValue(new ApiError(text, 400)) },
    });
    await toSharing(user);
    await press(user, 'Create');
    expect(await screen.findByText(text)).toBeInTheDocument();
    const credential = screen.getByRole('group', { name: 'Credential' });
    expect(credential).toHaveAccessibleDescription(expect.stringContaining(text));
    await waitFor(() => {
      expect(credential).toContainElement(document.activeElement as HTMLElement);
    });
  });

  it('says a refused description under it', async () => {
    const text =
      'invalid connector: description: Value error, description must be a single line with no control characters';
    const { user } = open({
      api: { createConnector: vi.fn().mockRejectedValue(new ApiError(text, 400)) },
    });
    await toSharing(user);
    await press(user, 'Create');
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(box('Description (optional)')).toHaveAccessibleDescription(
      expect.stringContaining(text),
    );
  });

  it('keeps a refusal of the sharing with the sharing', async () => {
    const text = 'Test Person may not share with everyone';
    const { user } = open({
      api: { createConnector: vi.fn().mockRejectedValue(new ApiError(text, 403)) },
    });
    await toSharing(user);
    await pick(user, 'Everyone in this deployment');
    await press(user, 'Create');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.getByRole('radio', { name: 'Everyone in this deployment' })).toBeChecked();
  });

  it('says the server is starting, holds the dialog, and shows why it did not start', async () => {
    const made = deferred<never>();
    const { ends, user } = open({
      types: [urlType({ listing: 'write' })],
      api: { createConnector: vi.fn().mockReturnValue(made.promise) },
    });
    await toSharing(user);
    await press(user, 'Create');
    expect(screen.getByText('Starting Acme Tools…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Creating…' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(ends.onClose).not.toHaveBeenCalled();
    made.reject(new ApiError('Acme Tools did not start: no module acme', 400));
    expect(await screen.findByText('Acme Tools did not start:')).toBeInTheDocument();
    expect(screen.getByText('no module acme').tagName).toBe('CODE');
    expect(screen.queryByText('Starting Acme Tools…')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Only me' })).toBeInTheDocument();
  });
});
