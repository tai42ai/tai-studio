import { type ApiClient, ApiError, type SettingsSchema } from '@tai42/api-client';
import {
  failureWithRoll,
  heldWrite,
  reportHeading,
  ROLL_FAILURE_HEADING,
  ROLL_FAILURE_MESSAGE,
  unheldLineEnds,
} from '@tai42/test-support';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SettingsTab } from './SettingsTab';
import { renderWithProviders } from './test-utils';

function schemaFixture(): SettingsSchema {
  return {
    groups: [
      {
        name: 'AppSettings',
        module: 'tai42_app.settings',
        qualname: 'tai42_app.settings.AppSettings',
        fields: [
          {
            name: 'port',
            env_var: 'TAI_PORT',
            accepted_env_vars: ['TAI_PORT'],
            key_material: false,
            names_stored_refs: false,
            reload_class: 'hot',
            type: 'integer',
            default: 8000,
            required: false,
            secret: false,
            description: 'The listen port',
            nested_group: null,
            default_namespace_var: null,
            own_of: null,
            value: 100,
            value_source: 'stored',
          },
          {
            name: 'debug',
            env_var: 'TAI_DEBUG',
            accepted_env_vars: ['TAI_DEBUG'],
            key_material: false,
            names_stored_refs: false,
            reload_class: 'hot',
            type: 'boolean',
            default: false,
            required: false,
            secret: false,
            description: null,
            nested_group: null,
            default_namespace_var: null,
            own_of: null,
            value: false,
            value_source: 'field_default',
          },
          {
            name: 'api_key',
            env_var: 'TAI_API_KEY',
            accepted_env_vars: ['TAI_API_KEY'],
            key_material: false,
            names_stored_refs: false,
            reload_class: 'hot',
            type: 'string',
            default: null,
            required: true,
            secret: true,
            description: 'The upstream secret',
            nested_group: null,
            default_namespace_var: null,
            own_of: null,
            value: 'topsecret',
            value_source: 'stored',
          },
          {
            name: 'redis',
            env_var: '',
            accepted_env_vars: [],
            key_material: false,
            names_stored_refs: false,
            reload_class: 'hot',
            type: 'object',
            default: null,
            required: false,
            secret: false,
            description: null,
            nested_group: 'RedisSettings',
            default_namespace_var: null,
            own_of: null,
            value: null,
            value_source: null,
          },
        ],
      },
    ],
  };
}

interface Stub {
  readonly getSettingsSchema: ApiClient['getSettingsSchema'];
  readonly setEnvConfig?: ApiClient['setEnvConfig'];
}
function stubClient(methods: Stub): ApiClient {
  return methods as unknown as ApiClient;
}
function saved(): ReturnType<ApiClient['setEnvConfig']> {
  return Promise.resolve({
    span_release_error: null,
    roll_deferred: false,
    roll_deferred_to: null,
    status: 'reloaded',
    env_keys: 1,
    awaiting_respawn: [],
    recycle: null,
    fanout: { mode: 'local-only', note: 'no worker bus configured; only this worker reloaded' },
  });
}

describe('SettingsTab', () => {
  it('renders one card per group with a typed input per field and a required marker', async () => {
    const client = stubClient({ getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())) });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    expect(await screen.findByRole('heading', { name: 'AppSettings' })).toBeInTheDocument();
    expect(screen.getByText('tai42_app.settings')).toBeInTheDocument();
    expect(screen.getByLabelText('port')).toHaveValue(100);
    expect(screen.getByRole('checkbox', { name: 'debug' })).toBeInTheDocument();
    // The required secret field carries a marker.
    expect(screen.getByText('api_key *')).toBeInTheDocument();
  });

  it.each([
    ...['1', 't', 'true', 'y', 'yes', 'on', 'True', 'YES', 'On', 'T'].map((text) => [text, true]),
    ...['0', 'f', 'false', 'n', 'no', 'off', 'False', 'OFF', ''].map((text) => [text, false]),
  ] as [string, boolean][])(
    'reads the stored text "%s" as the server does: %s',
    async (text, on) => {
      const schema = schemaFixture();
      for (const field of schema.groups[0]?.fields ?? []) {
        if (field.name === 'debug') field.value = text;
      }
      const client = stubClient({ getSettingsSchema: vi.fn(() => Promise.resolve(schema)) });
      renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });
      expect(await screen.findByRole('checkbox', { name: 'debug' })).toHaveAttribute(
        'aria-checked',
        String(on),
      );
    },
  );

  it('masks a secret field and reveals it on toggle', async () => {
    const user = userEvent.setup();
    const client = stubClient({ getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())) });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const secret = await screen.findByLabelText('api_key *');
    expect(secret).toHaveAttribute('type', 'password');
    expect(secret).toHaveValue('topsecret');

    await user.click(screen.getByTestId('settings-secret-TAI_API_KEY-toggle'));
    expect(screen.getByLabelText('api_key *')).toHaveAttribute('type', 'text');
  });

  it('renders a nested-group field as a non-editable reference', async () => {
    const client = stubClient({ getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())) });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const ref = await screen.findByTestId('settings-nested-redis');
    expect(ref).toHaveTextContent('RedisSettings');
    // A nested-group field offers no editable control.
    expect(screen.queryByLabelText('redis')).not.toBeInTheDocument();
  });

  it('saves edited number and boolean fields as round-tripping strings', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    const client = stubClient({
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      setEnvConfig,
    });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const port = await screen.findByLabelText('port');
    await user.clear(port);
    await user.type(port, '123');
    await user.click(screen.getByRole('checkbox', { name: 'debug' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({ env: { TAI_PORT: '123', TAI_DEBUG: 'true' } });
    });
  });

  it('sends nothing while a number is unfinished, and says so at its field', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    const client = stubClient({
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      setEnvConfig,
    });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const port = await screen.findByLabelText('port');
    await user.clear(port);
    await user.type(port, '123');
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).not.toHaveAttribute('aria-disabled', 'true');
    // A browser reads a text that is no number as empty, and tells it so.
    Object.defineProperty(port, 'validity', { configurable: true, value: { badInput: true } });
    fireEvent.input(port, { target: { value: '' } });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.click(save);
    expect(port).toHaveAccessibleDescription(/Enter a number$/);
    expect(setEnvConfig).not.toHaveBeenCalled();
  });

  describe('the focus after a press on "Save"', () => {
    async function press(answer: ApiClient['setEnvConfig']) {
      const user = userEvent.setup();
      const setEnvConfig = vi.fn(answer);
      renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, {
        client: stubClient({
          getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
          setEnvConfig,
        }),
      });
      await user.type(await screen.findByLabelText('port'), '1');
      const save = screen.getByRole('button', { name: 'Save' });
      save.focus();
      await user.keyboard('{Enter}');
      return { user, save, setEnvConfig };
    }

    it('stays on the button on a success, which takes no press with no edit left', async () => {
      const { user, save, setEnvConfig } = await press(saved);
      await waitFor(() => {
        expect(save).toHaveTextContent(/^Save$/);
      });
      expect(screen.getByLabelText('port')).toHaveValue(100);
      expect(save).toHaveFocus();
      expect(save).not.toHaveAttribute('disabled');
      expect(save).toHaveAttribute('aria-disabled', 'true');
      await user.keyboard('{Enter}');
      expect(setEnvConfig).toHaveBeenCalledOnce();
    });

    it('stays on the button on a refusal, free to press again', async () => {
      const write = heldWrite();
      const { save } = await press(write.write);
      await waitFor(() => {
        expect(save).toHaveAttribute('aria-disabled', 'true');
      });
      await write.refuse(new ApiError('refused', 409));
      expect(await screen.findByText('refused')).toBeInTheDocument();
      expect(save).toHaveFocus();
      expect(save).toBeEnabled();
      expect(save).not.toHaveAttribute('aria-disabled');
    });
  });

  describe('an edit made while a save runs', () => {
    async function pressSave() {
      const user = userEvent.setup();
      const save = heldWrite();
      renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, {
        client: stubClient({
          getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
          setEnvConfig: save.write,
        }),
      });
      await user.type(await screen.findByLabelText('port'), '1');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      expect(save.write).toHaveBeenLastCalledWith({ env: { TAI_PORT: '1001' } });
      return { user, save };
    }

    it('stands after it, on the sent field and on another, and is the next save', async () => {
      const { user, save } = await pressSave();
      await user.type(screen.getByLabelText('port'), '2');
      await user.click(screen.getByRole('checkbox', { name: 'debug' }));
      await save.land(await saved());

      expect(screen.getByLabelText('port')).toHaveValue(10012);
      expect(screen.getByRole('checkbox', { name: 'debug' })).toBeChecked();
      await user.click(screen.getByRole('button', { name: 'Save' }));
      expect(save.write).toHaveBeenLastCalledWith({
        env: { TAI_PORT: '10012', TAI_DEBUG: 'true' },
      });
    });

    it('is all that is left: the value sent is no longer an edit', async () => {
      const { user, save } = await pressSave();
      await user.click(screen.getByRole('checkbox', { name: 'debug' }));
      await save.land(await saved());

      await user.click(screen.getByRole('button', { name: 'Save' }));
      expect(save.write).toHaveBeenLastCalledWith({ env: { TAI_DEBUG: 'true' } });
    });
  });

  it('reports the recycle roll a save ran', async () => {
    const user = userEvent.setup();
    const client = stubClient({
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      setEnvConfig: vi.fn(() =>
        Promise.resolve({
          status: 'ok',
          env_keys: 1,
          awaiting_respawn: [{ name: 'backend-2', keys: ['K'] }],
          span_release_error: null,
          roll_deferred: false,
          roll_deferred_to: null,
          fanout: {
            mode: 'fleet' as const,
            op: 'reload_config',
            reachable: true,
            local_only: false,
            results: [
              {
                name: 'backend-2',
                outcome: 'applied' as const,
                payload: { status: 'ok' },
                error: null,
                detail: null,
              },
            ],
            error: null,
          },
          recycle: {
            recycle: [
              {
                name: 'backend-2',
                kind: 'backend' as const,
                status: 'timed-out' as const,
                generation_before: 1,
                keys: ['K'],
                detail: 'old life still present',
              },
            ],
            skipped: [],
            fresh: [],
            recycle_stopped: {
              kind: 'backend' as const,
              name: 'backend-2',
              detail: 'old life still present',
            },
          },
        }),
      ),
    });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const port = await screen.findByLabelText('port');
    await user.clear(port);
    await user.type(port, '123');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByTestId('recycle-stopped')).toHaveTextContent(
      'The recycle stopped at backend-2 (backend workers)',
    );
    expect(screen.getByTestId('recycle-stopped')).toHaveTextContent('old life still present');
    expect(
      screen.getByText(reportHeading('1 worker needs a restart to apply some settings — settings')),
    ).toBeVisible();
  });

  it('shows a save refused while an MCP server is still starting as that start, not an error', async () => {
    const user = userEvent.setup();
    const message =
      "tool selection of 'relay' cannot be checked: the server did not list its tools: MCP server 'relay' start still in progress after 10s; it continues up to the start budget 60s";
    const client = stubClient({
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      setEnvConfig: vi.fn(() => Promise.reject(new ApiError(message, 503, 'mcp-server-starting'))),
    });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const port = await screen.findByLabelText('port');
    await user.clear(port);
    await user.type(port, '123');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const refusal = await screen.findByRole('alert');
    expect(refusal).toHaveClass('tai-warn-state');
    expect(refusal).toHaveTextContent('An MCP server is still starting');
    expect(refusal).toHaveTextContent(message);
    expect(refusal).toHaveTextContent('Nothing was changed. Try again once it has started.');
    expect(screen.queryByText('Something went wrong')).toBeNull();
  });

  it('disables every input and offers no Save in read-only mode', async () => {
    const setEnvConfig = vi.fn(saved);
    const client = stubClient({
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      setEnvConfig,
    });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={true} />, { client });

    expect(await screen.findByLabelText('port')).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'debug' })).toBeDisabled();
    // The secret field is read-only (not editable) but stays revealable — masking
    // is display-only, so a read-only deployment must still be able to reveal it.
    const secret = screen.getByLabelText('api_key *');
    expect(secret).toHaveAttribute('readonly');
    expect(screen.getByTestId('settings-secret-TAI_API_KEY-toggle')).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(setEnvConfig).not.toHaveBeenCalled();
  });

  it('renders an empty state when the schema has no groups', async () => {
    const client = stubClient({
      getSettingsSchema: vi.fn(() => Promise.resolve({ groups: [] })),
    });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    expect(await screen.findByText('No settings')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });

  it('surfaces a loud error state when the schema read rejects', async () => {
    const client = stubClient({
      getSettingsSchema: vi.fn().mockRejectedValue(new Error('schema unavailable')),
    });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    expect(await screen.findByRole('alert')).toHaveTextContent('schema unavailable');
  });

  it('shows an em-dash placeholder for a null-default field (never a blank that implies a hidden default)', async () => {
    const schema: SettingsSchema = {
      groups: [
        {
          name: 'AppSettings',
          module: 'tai42_app.settings',
          qualname: 'tai42_app.settings.AppSettings',
          fields: [
            {
              name: 'pg_host',
              env_var: 'TAI_DATABASE_DEFAULT_PG_HOST',
              accepted_env_vars: ['TAI_DATABASE_DEFAULT_PG_HOST'],
              key_material: false,
              names_stored_refs: false,
              reload_class: 'hot',
              type: 'string',
              default: null,
              required: false,
              secret: false,
              description: null,
              nested_group: null,
              default_namespace_var: null,
              own_of: null,
              value: null,
              value_source: 'field_default',
            },
          ],
        },
      ],
    };
    const client = stubClient({ getSettingsSchema: vi.fn(() => Promise.resolve(schema)) });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const input = await screen.findByLabelText('pg_host');
    // Unset value, and the placeholder is an honest em-dash — not an empty string that
    // could read as a silent localhost default.
    expect(input).toHaveValue('');
    expect(input).toHaveAttribute('placeholder', '—');
  });
});

describe('SettingsTab — fields the deployment sets', () => {
  function lockedFixture(): SettingsSchema {
    const base = {
      required: false,
      names_stored_refs: false,
      description: null,
      nested_group: null,
      default_namespace_var: null,
      own_of: null,
      value_source: 'deployment' as const,
    };
    return {
      groups: [
        {
          name: 'AppSettings',
          module: 'tai42_app.settings',
          qualname: 'tai42_app.settings.AppSettings',
          fields: [
            {
              ...base,
              name: 'host',
              env_var: 'TAI_HOST',
              accepted_env_vars: ['TAI_HOST'],
              key_material: false,
              names_stored_refs: false,
              reload_class: 'hot',
              type: 'string',
              default: null,
              secret: false,
              value: '10.0.0.5',
            },
            {
              ...base,
              name: 'workers',
              env_var: 'TAI_WORKERS',
              accepted_env_vars: ['TAI_WORKERS'],
              key_material: false,
              names_stored_refs: false,
              reload_class: 'hot',
              type: 'integer',
              default: 1,
              secret: false,
              value: 4,
            },
            {
              ...base,
              name: 'verbose',
              env_var: 'TAI_VERBOSE',
              accepted_env_vars: ['TAI_VERBOSE'],
              key_material: false,
              names_stored_refs: false,
              reload_class: 'hot',
              type: 'boolean',
              default: false,
              secret: false,
              value: true,
            },
            {
              ...base,
              name: 'token',
              env_var: 'TAI_TOKEN',
              accepted_env_vars: ['TAI_TOKEN'],
              key_material: false,
              names_stored_refs: false,
              reload_class: 'hot',
              type: 'string',
              default: null,
              secret: true,
              value: 'deploy-secret',
            },
            {
              ...base,
              name: 'port',
              env_var: 'TAI_PORT',
              accepted_env_vars: ['TAI_PORT'],
              key_material: false,
              names_stored_refs: false,
              reload_class: 'hot',
              type: 'integer',
              default: 8000,
              secret: false,
              value: 8000,
              value_source: 'stored',
            },
          ],
        },
      ],
    };
  }

  it('shows each deployment-set field read-only with its value and the lock text', async () => {
    const client = stubClient({ getSettingsSchema: vi.fn(() => Promise.resolve(lockedFixture())) });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const host = await screen.findByLabelText('host');
    expect(host).toBeDisabled();
    expect(host).toHaveValue('10.0.0.5');
    expect(screen.getByLabelText('workers')).toBeDisabled();
    expect(screen.getByLabelText('workers')).toHaveValue(4);
    const verbose = screen.getByRole('checkbox', { name: 'verbose' });
    expect(verbose).toBeDisabled();
    expect(verbose).toBeChecked();
    // The secret stays revealable; it is read-only, never editable.
    const token = screen.getByLabelText('token');
    expect(token).toHaveAttribute('readonly');
    expect(token).toHaveValue('deploy-secret');
    expect(screen.getAllByText('Set by the deployment')).toHaveLength(4);
    // A field the deployment does not set stays editable, without the lock text.
    expect(screen.getByLabelText('port')).toBeEnabled();
  });

  it('describes each locked control by its lock text, beside its own description', async () => {
    const schema = lockedFixture();
    const [group] = schema.groups;
    if (group === undefined) throw new Error('fixture has no group');
    const described: SettingsSchema = {
      groups: [
        {
          ...group,
          fields: group.fields.map((field) =>
            field.name === 'host' ? { ...field, description: 'The bind address.' } : field,
          ),
        },
      ],
    };
    const client = stubClient({ getSettingsSchema: vi.fn(() => Promise.resolve(described)) });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    expect(await screen.findByLabelText('host')).toHaveAccessibleDescription(
      'Set by the deployment The bind address.',
    );
    expect(screen.getByLabelText('workers')).toHaveAccessibleDescription('Set by the deployment');
    expect(screen.getByRole('checkbox', { name: 'verbose' })).toHaveAccessibleDescription(
      'Set by the deployment',
    );
    expect(screen.getByLabelText('token')).toHaveAccessibleDescription('Set by the deployment');
    expect(screen.getByLabelText('port')).toHaveAccessibleDescription('');
  });

  it('never puts a deployment-set field in the save payload', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    const client = stubClient({
      getSettingsSchema: vi.fn(() => Promise.resolve(lockedFixture())),
      setEnvConfig,
    });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const host = await screen.findByLabelText('host');
    await user.type(host, 'x');
    await user.type(screen.getByLabelText('token'), 'x');
    await user.click(screen.getByRole('checkbox', { name: 'verbose' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();

    const port = screen.getByLabelText('port');
    await user.clear(port);
    await user.type(port, '9000');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({ env: { TAI_PORT: '9000' } });
    });
  });
});

describe('SettingsTab — a failed save that carries a recycle roll', () => {
  it('shows the roll beside the error', async () => {
    const user = userEvent.setup();
    const client = stubClient({
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      setEnvConfig: vi.fn(() => Promise.reject(failureWithRoll())),
    });
    renderWithProviders(<SettingsTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const port = await screen.findByLabelText('port');
    await user.clear(port);
    await user.type(port, '123');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText(reportHeading(`${ROLL_FAILURE_HEADING} — settings`)),
    ).toBeInTheDocument();
    expect(screen.getByText(ROLL_FAILURE_MESSAGE)).toBeInTheDocument();
  });
});
