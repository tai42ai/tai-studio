import { type ApiClient, ApiError, type SettingsSchema } from '@tai42/api-client';
import { GuardedTabs } from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import {
  failureWithRoll,
  heldWrite,
  refocusWindow,
  reportHeading,
  ROLL_FAILURE_HEADING,
  ROLL_FAILURE_MESSAGE,
  settleReads,
  unheldLineEnds,
} from '@tai42/test-support';
import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EnvironmentTab } from './EnvironmentTab';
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
            description: null,
            nested_group: null,
            default_namespace_var: null,
            own_of: null,
            value: 8000,
            value_source: 'stored',
          },
        ],
      },
    ],
  };
}

type EnvConfig = Awaited<ReturnType<ApiClient['getEnvConfig']>>;

function envFixture(): EnvConfig {
  return {
    env: { OPENAI_API_KEY: 'sk-openai', TAI_PORT: '8000', FOO: 'bar' },
    secret_keys: ['FOO'],
    deployment_keys: [],
  };
}

interface Stub {
  readonly getEnvConfig: ApiClient['getEnvConfig'];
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
    fanout: { mode: 'local-only', note: 'no worker bus configured; only this worker reloaded' },
    recycle: null,
  });
}

/** A save whose broadcast left a sibling unconverged, so `FleetReport` renders. */
function degradedSave(): ReturnType<ApiClient['setEnvConfig']> {
  return Promise.resolve({
    span_release_error: null,
    roll_deferred: false,
    roll_deferred_to: null,
    status: 'reloaded',
    env_keys: 1,
    awaiting_respawn: [],
    fanout: {
      mode: 'fleet',
      op: 'set_env',
      reachable: true,
      local_only: false,
      results: [{ name: 'worker-2', outcome: 'missing', payload: null, error: null, detail: null }],
      error: null,
    },
    recycle: null,
  });
}

function baseStub(setEnvConfig?: ApiClient['setEnvConfig']): ApiClient {
  return stubClient({
    getEnvConfig: vi.fn(() => Promise.resolve(envFixture())),
    getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
    ...(setEnvConfig === undefined ? {} : { setEnvConfig }),
  });
}

describe('EnvironmentTab unsaved-changes guard', () => {
  it('confirms before a tab switch discards unsaved environment edits', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <GuardedTabs
        items={[
          {
            value: 'env',
            label: 'Environment',
            content: <EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />,
          },
          { value: 'other', label: 'Other', content: <div>other panel</div> },
        ]}
        defaultValue="env"
      />,
      { client: baseStub() },
    );

    // Dirty the editor by editing a variable's value.
    const value = await screen.findByLabelText('Value of variable OPENAI_API_KEY');
    await user.type(value, 'x');

    // Switching tabs while dirty opens the confirm and HOLDS the switch.
    await user.click(screen.getByRole('tab', { name: 'Other' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    expect(screen.queryByText('other panel')).toBeNull();

    // Confirming the discard completes the switch.
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(await screen.findByText('other panel')).toBeInTheDocument();
  });

  it('does not guard a read-only editor', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <GuardedTabs
        items={[
          {
            value: 'env',
            label: 'Environment',
            content: <EnvironmentTab lineEnds={unheldLineEnds} readOnly />,
          },
          { value: 'other', label: 'Other', content: <div>other panel</div> },
        ]}
        defaultValue="env"
      />,
      { client: baseStub() },
    );

    await screen.findByLabelText('Value of variable OPENAI_API_KEY');
    await user.click(screen.getByRole('tab', { name: 'Other' }));
    expect(await screen.findByText('other panel')).toBeInTheDocument();
    expect(screen.queryByText(/unsaved changes/)).toBeNull();
  });
});

/** The refresh notice's message, once it shows. */
function findRefreshNotice(): Promise<HTMLElement> {
  return screen.findByText(/^Could not refresh settings: /);
}

describe('EnvironmentTab reads', () => {
  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it('keeps unsaved edits through a failed background re-read, says it above the editor and holds Save', async () => {
    let down = false;
    const getEnvConfig = vi.fn(() =>
      down ? Promise.reject(new ApiError('bad gateway', 502)) : Promise.resolve(envFixture()),
    );
    const getSettingsSchema = vi.fn(() =>
      down ? Promise.reject(new ApiError('bad gateway', 502)) : Promise.resolve(schemaFixture()),
    );
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({ getEnvConfig, getSettingsSchema }),
    });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Value of variable FOO'), 'x');
    down = true;
    refocusWindow();
    expect(await findRefreshNotice()).toHaveTextContent('bad gateway');
    expect(screen.getByLabelText('Value of variable FOO')).toHaveValue('barx');
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('holds Save after a save whose re-read failed, until Retry reads the saved copy; Remove then deletes the key', async () => {
    let down = false;
    let stored: Record<string, string> = { FOO: 'bar' };
    const getEnvConfig = vi.fn(() =>
      down
        ? Promise.reject(new ApiError('bad gateway', 502))
        : Promise.resolve({ env: { ...stored }, secret_keys: [], deployment_keys: [] }),
    );
    // The server merges `env`: a key posted as '' is deleted, an omitted key is kept.
    const setEnvConfig = vi.fn((body: { env: Record<string, string> }) => {
      const next = { ...stored, ...body.env };
      stored = Object.fromEntries(Object.entries(next).filter(([, value]) => value !== ''));
      down = true;
      return saved();
    });
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        getEnvConfig,
        getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
        setEnvConfig,
      }),
    });
    const user = userEvent.setup();
    await screen.findByLabelText('Value of variable FOO');
    await user.click(screen.getByRole('button', { name: 'Add variable' }));
    // Fill the value before the name — typing the key renames the value input's label.
    await user.type(screen.getByLabelText('Value of new variable 2'), 'v');
    await user.type(screen.getByLabelText('Name of new variable 2'), 'NEWKEY');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await findRefreshNotice()).toHaveTextContent('bad gateway');
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).not.toHaveAttribute('disabled');
    expect(save).toHaveFocus();
    await user.click(save);
    expect(setEnvConfig).toHaveBeenCalledTimes(1);
    down = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.queryByText(/^Could not refresh/)).toBeNull();
    });
    expect(save).not.toHaveAttribute('aria-disabled');
    expect(screen.getByLabelText('Value of variable NEWKEY')).toHaveValue('v');
    await user.click(screen.getByRole('button', { name: 'Remove variable NEWKEY' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenLastCalledWith({
        env: { FOO: 'bar', NEWKEY: '' },
        secret_keys: [],
      });
    });
  });

  it('holds Save, the focus kept, while the re-read after a save is in flight, so a Remove made once it lands is posted', async () => {
    let stored: Record<string, string> = { FOO: 'bar' };
    let release: (() => void) | undefined;
    let held = false;
    const getEnvConfig = vi.fn(() => {
      const copy = { env: { ...stored }, secret_keys: [], deployment_keys: [] };
      if (!held) return Promise.resolve(copy);
      return new Promise<typeof copy>((resolve) => {
        release = () => {
          held = false;
          resolve(copy);
        };
      });
    });
    // The server merges `env`: a key posted as '' is deleted, an omitted key is kept.
    const setEnvConfig = vi.fn((body: { env: Record<string, string> }) => {
      const next = { ...stored, ...body.env };
      stored = Object.fromEntries(Object.entries(next).filter(([, value]) => value !== ''));
      held = true;
      return saved();
    });
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        getEnvConfig,
        getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
        setEnvConfig,
      }),
    });
    const user = userEvent.setup();
    await screen.findByLabelText('Value of variable FOO');
    await user.click(screen.getByRole('button', { name: 'Add variable' }));
    // Fill the value before the name — typing the key renames the value input's label.
    await user.type(screen.getByLabelText('Value of new variable 2'), 'v');
    await user.type(screen.getByLabelText('Name of new variable 2'), 'NEWKEY');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(release).toBeDefined();
    });
    const save = await screen.findByRole('button', { name: 'Save' });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).not.toHaveAttribute('disabled');
    expect(save).toHaveFocus();
    await user.click(save);
    expect(setEnvConfig).toHaveBeenCalledTimes(1);
    act(() => {
      release?.();
    });
    await waitFor(() => {
      expect(save).not.toHaveAttribute('aria-disabled');
    });
    expect(save).toHaveFocus();

    // A re-read this button did not start holds it the same way.
    held = true;
    release = undefined;
    refocusWindow();
    await waitFor(() => {
      expect(release).toBeDefined();
    });
    await waitFor(() => {
      expect(save).toHaveAttribute('aria-disabled', 'true');
    });
    expect(save).not.toHaveAttribute('disabled');
    act(() => {
      release?.();
    });
    await waitFor(() => {
      expect(save).not.toHaveAttribute('aria-disabled');
    });
    await user.click(screen.getByRole('button', { name: 'Remove variable NEWKEY' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenLastCalledWith({
        env: { FOO: 'bar', NEWKEY: '' },
        secret_keys: [],
      });
    });
  });

  it('holds Save while the settings schema is read again', async () => {
    const reread = deferred<SettingsSchema>();
    const getSettingsSchema = vi
      .fn(() => Promise.resolve(schemaFixture()))
      .mockResolvedValueOnce(schemaFixture())
      .mockReturnValueOnce(reread.promise);
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        getEnvConfig: vi.fn(() => Promise.resolve(envFixture())),
        getSettingsSchema,
      }),
    });
    await screen.findByLabelText('Value of variable TAI_PORT');
    refocusWindow();
    await settleReads();
    expect(getSettingsSchema).toHaveBeenCalledTimes(2);
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toHaveAttribute('aria-disabled', 'true');

    await act(async () => {
      reread.resolve(schemaFixture());
      await reread.promise;
    });
    await waitFor(() => {
      expect(save).not.toHaveAttribute('aria-disabled');
    });
  });

  it('holds Save while a re-read is paused offline, until it lands back online', async () => {
    const getEnvConfig = vi.fn(() => Promise.resolve(envFixture()));
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        getEnvConfig,
        getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      }),
    });
    await screen.findByLabelText('Value of variable FOO');
    expect(screen.getByRole('button', { name: 'Save' })).not.toHaveAttribute('aria-disabled');
    const reads = getEnvConfig.mock.calls.length;
    act(() => {
      onlineManager.setOnline(false);
    });
    refocusWindow();
    await settleReads();
    expect(getEnvConfig).toHaveBeenCalledTimes(reads);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      onlineManager.setOnline(true);
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save' })).not.toHaveAttribute('aria-disabled');
    });
    expect(getEnvConfig.mock.calls.length).toBeGreaterThan(reads);
  });

  it('keeps the focus on Save while it runs, and takes no second press', async () => {
    const save = heldWrite();
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        getEnvConfig: vi.fn(() => Promise.resolve(envFixture())),
        getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
        setEnvConfig: save.write,
      }),
    });
    const user = userEvent.setup();
    const button = await screen.findByRole('button', { name: 'Save' });
    await user.click(button);
    expect(button).toHaveAccessibleName('Applying…');
    expect(button).not.toHaveAttribute('disabled');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    await user.click(button);
    await user.keyboard('{Enter}');
    expect(save.write).toHaveBeenCalledTimes(1);
  });

  it('walls a failed opening read with its own text and Retry', async () => {
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        getEnvConfig: () => Promise.resolve(envFixture()),
        getSettingsSchema: () => Promise.reject(new ApiError('schema down', 503)),
      }),
    });
    expect(await screen.findByText('schema down')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('EnvironmentTab', () => {
  it('offers a secret toggle for an unowned key and saves the updated marks', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: baseStub(setEnvConfig),
    });

    const row = (await screen.findByLabelText('Name of variable OPENAI_API_KEY')).closest('li');
    expect(row).not.toBeNull();
    const toggle = within(row as HTMLElement).getByRole('checkbox', { name: 'Secret' });
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith(
        expect.objectContaining({ secret_keys: ['FOO', 'OPENAI_API_KEY'] }),
      );
    });
  });

  it('prunes removed and owned keys from the saved secret marks', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    const client = stubClient({
      getEnvConfig: vi.fn(() =>
        Promise.resolve({
          env: { OPENAI_API_KEY: 'sk-openai', TAI_PORT: '8000', FOO: 'bar' },
          // The server sends an owned key (TAI_PORT) inside the secret set; the tab
          // must never write it back into the marks var (owned secret state is
          // class-derived), and a removed unowned key must be pruned.
          secret_keys: ['FOO', 'TAI_PORT'],
          deployment_keys: [],
        }),
      ),
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      setEnvConfig,
    });
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const row = (await screen.findByLabelText('Name of variable FOO')).closest('li');
    expect(row).not.toBeNull();
    await user.click(
      within(row as HTMLElement).getByRole('button', { name: 'Remove variable FOO' }),
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith(expect.objectContaining({ secret_keys: [] }));
    });
  });

  it('wears the ghost style on an env-var row Remove, not filled danger', async () => {
    const client = stubClient({
      getEnvConfig: vi.fn(() =>
        Promise.resolve({ env: { FOO: 'bar' }, secret_keys: [], deployment_keys: [] }),
      ),
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
    });
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const row = (await screen.findByLabelText('Name of variable FOO')).closest('li');
    // The per-row Remove in the env-map editor is a routine list-item control; it stays
    // low-emphasis rather than filled danger.
    const rowRemove = within(row as HTMLElement).getByRole('button', {
      name: 'Remove variable FOO',
    });
    expect(rowRemove).toHaveClass('tai-btn-ghost');
    expect(rowRemove).not.toHaveClass('tai-btn-danger');
  });

  it('posts a removed key with an empty value so the merge door deletes it', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    const client = stubClient({
      getEnvConfig: vi.fn(() =>
        Promise.resolve({ env: { A: '1', B: '2' }, secret_keys: [], deployment_keys: [] }),
      ),
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      setEnvConfig,
    });
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const row = (await screen.findByLabelText('Name of variable B')).closest('li');
    expect(row).not.toBeNull();
    await user.click(within(row as HTMLElement).getByRole('button', { name: 'Remove variable B' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({ env: { A: '1', B: '' }, secret_keys: [] });
    });
  });

  it('shows a save refused while an MCP server is still starting as that start, not an error', async () => {
    const user = userEvent.setup();
    const message =
      "tool selection of 'relay' cannot be checked: the server did not list its tools: MCP server 'relay' start still in progress after 10s; it continues up to the start budget 60s";
    const setEnvConfig = vi.fn(() =>
      Promise.reject(new ApiError(message, 503, 'mcp-server-starting')),
    );
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: baseStub(setEnvConfig),
    });

    const row = (await screen.findByLabelText('Name of variable FOO')).closest('li');
    expect(row).not.toBeNull();
    await user.click(
      within(row as HTMLElement).getByRole('button', { name: 'Remove variable FOO' }),
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const refusal = await screen.findByRole('alert');
    expect(refusal).toHaveClass('tai-warn-state');
    expect(refusal).toHaveTextContent('An MCP server is still starting');
    expect(refusal).toHaveTextContent(message);
    expect(refusal).toHaveTextContent('Nothing was changed. Try again once it has started.');
    expect(screen.queryByText('Something went wrong')).toBeNull();
  });

  it('renames a key by deleting the old name and adding the new one', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    const client = stubClient({
      getEnvConfig: vi.fn(() =>
        Promise.resolve({ env: { A: '1' }, secret_keys: [], deployment_keys: [] }),
      ),
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      setEnvConfig,
    });
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const keyInput = await screen.findByLabelText('Name of variable A');
    await user.clear(keyInput);
    await user.type(keyInput, 'A2');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({ env: { A: '', A2: '1' }, secret_keys: [] });
    });
  });

  it('keeps a renamed secret masked at every letter, and saves the new name as secret', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: baseStub(setEnvConfig),
    });
    const name = await screen.findByLabelText('Name of variable FOO');
    await user.type(name, '2');
    expect(screen.getByLabelText('Value of variable FOO2')).toHaveAttribute('type', 'password');
    await user.clear(name);
    expect(screen.getByDisplayValue('bar')).toHaveAttribute('type', 'password');
    await user.type(name, 'RENAMED');
    expect(screen.getByLabelText('Value of variable RENAMED')).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({
        env: { OPENAI_API_KEY: 'sk-openai', TAI_PORT: '8000', RENAMED: 'bar', FOO: '' },
        secret_keys: ['RENAMED'],
      });
    });
  });

  it('keeps a variable whose setting is secret masked and saved as secret under a new name', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    const schema = schemaFixture();
    for (const field of schema.groups[0]?.fields ?? []) field.secret = true;
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        getEnvConfig: vi.fn(() =>
          Promise.resolve({ env: { TAI_PORT: '8000' }, secret_keys: [], deployment_keys: [] }),
        ),
        getSettingsSchema: vi.fn(() => Promise.resolve(schema)),
        setEnvConfig,
      }),
    });
    await user.type(await screen.findByLabelText('Name of variable TAI_PORT'), '_OLD');
    expect(screen.getByLabelText('Value of variable TAI_PORT_OLD')).toHaveAttribute(
      'type',
      'password',
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({
        env: { TAI_PORT: '', TAI_PORT_OLD: '8000' },
        secret_keys: ['TAI_PORT_OLD'],
      });
    });
  });

  it('does not offer a secret toggle for a settings-owned key', async () => {
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: baseStub(),
    });

    const row = (await screen.findByLabelText('Name of variable TAI_PORT')).closest('li');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(row as HTMLElement).getByText('owned')).toBeInTheDocument();
  });

  it('masks a secret-marked row and reveals it on toggle', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: baseStub(),
    });

    await screen.findByLabelText('Name of variable FOO');
    const container = screen.getByTestId('env-secret-FOO');
    const input = container.querySelector('input');
    expect(input).not.toBeNull();
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveValue('bar');

    await user.click(screen.getByTestId('env-secret-FOO-toggle'));
    expect(container.querySelector('input')).toHaveAttribute('type', 'text');
  });

  it('re-seeds from the save-triggered refetch without detaching the operator', async () => {
    // The refetch that follows a save returns the SERVER's shape of what was just
    // written (here, a trimmed value), so the state the editor is seeded from
    // moves under it. The re-seed has to land WITHOUT tearing the editor down: the
    // operator is standing on the Save button, and the save's own fleet report is
    // rendered by this component's mutation state.
    const user = userEvent.setup();
    const getEnvConfig = vi
      .fn()
      .mockResolvedValueOnce({ env: { A: '1' }, secret_keys: [], deployment_keys: [] })
      .mockResolvedValue({ env: { A: 'trimmed' }, secret_keys: [], deployment_keys: [] });
    const client = stubClient({
      getEnvConfig: getEnvConfig as ApiClient['getEnvConfig'],
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      setEnvConfig: vi.fn(degradedSave),
    });
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, { client });

    const valueInput = await screen.findByLabelText('Value of variable A');
    await user.clear(valueInput);
    await user.type(valueInput, ' 1 ');
    const save = screen.getByRole('button', { name: 'Save' });
    await user.click(save);

    // The refetch landed and the rows carry the server's value, not the draft.
    await waitFor(() => {
      expect(screen.getByLabelText('Value of variable A')).toHaveValue('trimmed');
    });
    // The keyboard caret is still on Save, not on the body.
    expect(save).toHaveFocus();
    // The save's own report survived the re-seed.
    expect(screen.getByRole('alert')).toHaveTextContent('did not converge');
  });

  it('disables every control in read-only mode', async () => {
    const setEnvConfig = vi.fn(saved);
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={true} />, {
      client: baseStub(setEnvConfig),
    });

    expect(await screen.findByLabelText('Name of variable FOO')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add variable' })).not.toBeInTheDocument();
    expect(setEnvConfig).not.toHaveBeenCalled();
  });
});

/** A save that rolled a worker recycle; every worker's reload row states the fact that its env moved. */
function rolledSave(stopped: boolean): ReturnType<ApiClient['setEnvConfig']> {
  const awaiting = { status: 'ok', env_keys: 1, awaiting_respawn: ['BACKEND_MANIFEST_KEY'] };
  return Promise.resolve({
    span_release_error: null,
    roll_deferred: false,
    roll_deferred_to: null,
    status: 'ok',
    env_keys: 1,
    // The operation's verdict: a converged roll leaves nobody waiting; a stopped one leaves
    // the workers it did not recycle (here every worker, the writer included).
    awaiting_respawn: stopped
      ? [
          { name: 'backend-1', keys: ['BACKEND_MANIFEST_KEY'] },
          { name: 'backend-2', keys: ['BACKEND_MANIFEST_KEY'] },
          { name: 'serve-1', keys: ['BACKEND_MANIFEST_KEY'] },
        ]
      : [],
    fanout: {
      mode: 'fleet',
      op: 'reload_config',
      reachable: true,
      local_only: false,
      results: [
        { name: 'serve-1', outcome: 'applied', payload: awaiting, error: null, detail: null },
        { name: 'backend-1', outcome: 'applied', payload: awaiting, error: null, detail: null },
        { name: 'backend-2', outcome: 'applied', payload: awaiting, error: null, detail: null },
      ],
      error: null,
    },
    recycle: stopped
      ? {
          recycle: [
            {
              name: 'backend-1',
              kind: 'backend',
              status: 'timed-out',
              generation_before: 3,
              keys: ['BACKEND_MANIFEST_KEY'],
              detail: 'its old life was still present after 90s',
            },
          ],
          skipped: [],
          fresh: [],
          recycle_stopped: {
            kind: 'backend',
            name: 'backend-1',
            detail: 'its old life was still present after 90s',
          },
        }
      : {
          recycle: [
            {
              name: 'backend-1',
              kind: 'backend',
              status: 'recycled',
              generation_before: 3,
              keys: ['BACKEND_MANIFEST_KEY'],
              detail: null,
            },
            {
              name: 'backend-2',
              kind: 'backend',
              status: 'recycled',
              generation_before: 1,
              keys: ['BACKEND_MANIFEST_KEY'],
              detail: null,
            },
            {
              name: 'serve-1',
              kind: 'serve',
              status: 'self-deferred',
              generation_before: 2,
              keys: ['BACKEND_MANIFEST_KEY'],
              detail: null,
            },
          ],
          skipped: [],
          fresh: [
            { name: 'backend-1', kind: 'backend', generation: 4 },
            { name: 'backend-2', kind: 'backend', generation: 2 },
          ],
          recycle_stopped: null,
        },
  });
}

/**
 * The env with TAI_PORT and its alias PORT stored while the deployment's own environment
 * sets the field: the server names both stored keys in `deployment_keys`.
 */
function deploymentEnv(): EnvConfig {
  return {
    env: { OPENAI_API_KEY: 'sk-openai', TAI_PORT: '8000', PORT: '8001', FOO: 'bar' },
    secret_keys: ['FOO'],
    deployment_keys: ['PORT', 'TAI_PORT'],
  };
}

describe('EnvironmentTab — a key the deployment sets', () => {
  function deploymentStub(setEnvConfig?: ApiClient['setEnvConfig']): ApiClient {
    return stubClient({
      getEnvConfig: vi.fn(() => Promise.resolve(deploymentEnv())),
      getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      ...(setEnvConfig === undefined ? {} : { setEnvConfig }),
    });
  }

  it('locks every row the server names: read-only, the badge, the note, and Remove kept', async () => {
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: deploymentStub(),
    });

    await screen.findByLabelText('Name of variable TAI_PORT');
    // The alias PORT is no settings field's env var, yet the server names it, so it locks too.
    for (const key of ['TAI_PORT', 'PORT']) {
      const name = screen.getByLabelText(`Name of variable ${key}`);
      expect(name).toBeDisabled();
      expect(screen.getByLabelText(`Value of variable ${key}`)).toBeDisabled();
      const row = within(name.closest('li') as HTMLElement);
      expect(row.getByText('Set by the deployment')).toBeInTheDocument();
      expect(
        row.getByText("Stored value not used; the deployment's value applies."),
      ).toBeInTheDocument();
      expect(row.getByRole('button', { name: `Remove variable ${key}` })).toBeEnabled();
    }
    // A key the server does not name stays editable, without the lock or its note.
    const other = screen.getByLabelText('Name of variable FOO');
    expect(other).toBeEnabled();
    const otherRow = within(other.closest('li') as HTMLElement);
    expect(otherRow.queryByText('Set by the deployment')).toBeNull();
    expect(
      otherRow.queryByText("Stored value not used; the deployment's value applies."),
    ).toBeNull();
  });

  it('describes a locked row inputs by the lock text and its note', async () => {
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: deploymentStub(),
    });

    const lock = "Set by the deployment Stored value not used; the deployment's value applies.";
    expect(await screen.findByLabelText('Name of variable TAI_PORT')).toHaveAccessibleDescription(
      lock,
    );
    expect(screen.getByLabelText('Value of variable TAI_PORT')).toHaveAccessibleDescription(lock);
    expect(screen.getByLabelText('Name of variable FOO')).toHaveAccessibleDescription('');
    expect(screen.getByLabelText('Value of variable FOO')).toHaveAccessibleDescription('');
  });

  it('locks by the server list alone, not by the settings schema', async () => {
    const schema = schemaFixture();
    const [group] = schema.groups;
    if (group === undefined) throw new Error('fixture has no group');
    const deploymentSchema: SettingsSchema = {
      groups: [
        {
          ...group,
          fields: group.fields.map((field) => ({ ...field, value_source: 'deployment' })),
        },
      ],
    };
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        getEnvConfig: vi.fn(() => Promise.resolve(envFixture())),
        getSettingsSchema: vi.fn(() => Promise.resolve(deploymentSchema)),
      }),
    });

    const name = await screen.findByLabelText('Name of variable TAI_PORT');
    expect(name).toBeEnabled();
    expect(
      within(name.closest('li') as HTMLElement).queryByText('Set by the deployment'),
    ).toBeNull();
  });

  it('carries the locked rows unchanged on Save', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: deploymentStub(setEnvConfig),
    });

    await user.type(await screen.findByLabelText('Value of variable FOO'), '2');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({
        env: { OPENAI_API_KEY: 'sk-openai', TAI_PORT: '8000', PORT: '8001', FOO: 'bar2' },
        secret_keys: ['FOO'],
      });
    });
  });

  it('deletes the stored copy of a locked key through Remove', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: deploymentStub(setEnvConfig),
    });

    await user.click(await screen.findByRole('button', { name: 'Remove variable TAI_PORT' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({
        env: { OPENAI_API_KEY: 'sk-openai', PORT: '8001', FOO: 'bar', TAI_PORT: '' },
        secret_keys: ['FOO'],
      });
    });
  });

  it('keeps a new row editable while its typed name passes through a locked key', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: deploymentStub(),
    });

    await screen.findByLabelText('Name of variable TAI_PORT');
    await user.click(screen.getByRole('button', { name: 'Add variable' }));
    await user.type(screen.getByLabelText('Name of new variable 5'), 'TAI_PORT_EXTRA');

    const name = screen.getByLabelText('Name of variable TAI_PORT_EXTRA');
    expect(name).toHaveValue('TAI_PORT_EXTRA');
    expect(name).toBeEnabled();
    expect(screen.getByLabelText('Value of variable TAI_PORT_EXTRA')).toBeEnabled();
    expect(
      within(name.closest('li') as HTMLElement).queryByText('Set by the deployment'),
    ).toBeNull();
  });

  it('keeps a new row that names a locked key editable, and saves the value typed', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(saved);
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: deploymentStub(setEnvConfig),
    });

    await user.click(await screen.findByRole('button', { name: 'Remove variable TAI_PORT' }));
    await user.click(screen.getByRole('button', { name: 'Add variable' }));
    await user.type(screen.getByLabelText('Name of new variable 4'), 'TAI_PORT');

    const name = screen.getByLabelText('Name of variable TAI_PORT');
    expect(name).toBeEnabled();
    expect(
      within(name.closest('li') as HTMLElement).queryByText('Set by the deployment'),
    ).toBeNull();
    const value = screen.getByLabelText('Value of variable TAI_PORT');
    expect(value).toBeEnabled();
    await user.type(value, '9000');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({
        env: { OPENAI_API_KEY: 'sk-openai', PORT: '8001', FOO: 'bar', TAI_PORT: '9000' },
        secret_keys: ['FOO'],
      });
    });
  });
});

describe('EnvironmentTab — a save that rolls a worker recycle', () => {
  it('shows every recycled worker and the writer recycling itself, and no restart list', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: baseStub(vi.fn(() => rolledSave(false))),
    });
    await screen.findByLabelText('Name of variable OPENAI_API_KEY');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const section = await screen.findByRole('region', { name: 'Worker recycle — environment' });
    expect(section).toHaveTextContent(
      'Some changed settings take effect only in a fresh worker process, so the fleet restarts the workers that need it, one at a time.',
    );
    const rows = within(section).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('backend-1');
    expect(rows[0]).toHaveTextContent('recycled');
    expect(rows[0]).toHaveTextContent('life 3 to 4');
    expect(rows[2]).toHaveTextContent('self-deferred');
    expect(rows[2]).toHaveTextContent(
      'restarts once its own in-flight change has replied, which this report cannot confirm',
    );
    // The server's verdict is empty for a converged roll: no restart panel, whatever the rows say.
    expect(screen.queryByText(/need a restart/)).toBeNull();
  });

  it('says where a stopped recycle stopped and lists the workers still waiting for a restart', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: baseStub(vi.fn(() => rolledSave(true))),
    });
    await screen.findByLabelText('Name of variable OPENAI_API_KEY');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const stopped = await screen.findByTestId('recycle-stopped');
    expect(stopped).toHaveTextContent('The recycle stopped at backend-1 (backend workers)');
    expect(stopped).toHaveTextContent('its old life was still present after 90s');
    const restart = screen.getByText(/workers need a restart/).closest('[role="status"]');
    expect(restart).not.toBeNull();
    expect(restart).toHaveTextContent('serve-1');
    expect(restart).toHaveTextContent('backend-1');
    expect(restart).toHaveTextContent('backend-2');
  });

  it('shows no recycle section for a save that carried no recycle-class key', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: baseStub(vi.fn(saved)),
    });
    await screen.findByLabelText('Name of variable OPENAI_API_KEY');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    });
    expect(screen.queryByRole('region', { name: /^Worker recycle/ })).toBeNull();
  });
});

describe('EnvironmentTab — a failed save that carries a recycle roll', () => {
  it('shows the roll beside the error', async () => {
    const user = userEvent.setup();
    const setEnvConfig = vi.fn(() => Promise.reject(failureWithRoll()));
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: baseStub(setEnvConfig),
    });

    const row = (await screen.findByLabelText('Name of variable OPENAI_API_KEY')).closest('li');
    expect(row).not.toBeNull();
    await user.click(within(row as HTMLElement).getByRole('checkbox', { name: 'Secret' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText(reportHeading(`${ROLL_FAILURE_HEADING} — environment`)),
    ).toBeInTheDocument();
    expect(screen.getByText(ROLL_FAILURE_MESSAGE)).toBeInTheDocument();
  });
});

describe('EnvironmentTab — the rows while a save runs', () => {
  afterEach(() => {
    onlineManager.setOnline(true);
  });

  async function pressSave() {
    const user = userEvent.setup();
    const save = heldWrite();
    const getEnvConfig = vi.fn(() => Promise.resolve(envFixture()));
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        getEnvConfig,
        getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
        setEnvConfig: save.write,
      }),
    });
    await user.type(await screen.findByLabelText('Value of variable TAI_PORT'), '1');
    const button = screen.getByRole('button', { name: 'Save' });
    button.focus();
    await user.keyboard('{Enter}');
    return { user, save, getEnvConfig, button };
  }

  const READING_BACK = 'The variables can be edited once they are read back from the server.';
  const storedAfterSave = { ...envFixture(), env: { ...envFixture().env, TAI_PORT: '80001' } };

  function rowControls(): HTMLElement[] {
    return [
      screen.getByRole('button', { name: 'Add variable' }),
      screen.getByLabelText('Name of variable TAI_PORT'),
      screen.getByLabelText('Value of variable TAI_PORT'),
      screen.getByRole('button', { name: 'Remove variable TAI_PORT' }),
    ];
  }

  it('are held until the variables it left are read back, the focus on Save', async () => {
    const { user, save, getEnvConfig, button } = await pressSave();
    for (const control of rowControls()) expect(control).toBeDisabled();
    expect(button).toHaveFocus();
    await user.type(screen.getByLabelText('Value of variable TAI_PORT'), '2');
    expect(screen.getByLabelText('Value of variable TAI_PORT')).toHaveValue('80001');
    button.focus();

    const reread = deferred<EnvConfig>();
    getEnvConfig.mockReturnValueOnce(reread.promise);
    await save.land(await saved());
    expect(button).toHaveAccessibleName('Save');
    for (const control of rowControls()) expect(control).toBeDisabled();
    expect(button).toHaveFocus();
    expect(screen.getByText(READING_BACK)).toHaveAttribute('role', 'status');

    await act(async () => {
      reread.resolve(storedAfterSave);
      await reread.promise;
    });
    await waitFor(() => {
      for (const control of rowControls()) expect(control).toBeEnabled();
    });
    expect(screen.getByLabelText('Value of variable TAI_PORT')).toHaveValue('80001');
    expect(button).toHaveFocus();
    expect(screen.queryByText(READING_BACK)).not.toBeInTheDocument();
  });

  it.each([400, 403, 409])(
    'are free at once after a refusal (%i), the edit kept',
    async (status) => {
      const { save, getEnvConfig, button } = await pressSave();
      for (const control of rowControls()) expect(control).toBeDisabled();
      await save.refuse(new ApiError('refused', status));
      for (const control of rowControls()) expect(control).toBeEnabled();
      expect(screen.queryByText(READING_BACK)).not.toBeInTheDocument();
      expect(getEnvConfig).toHaveBeenCalledOnce();
      expect(screen.getByLabelText('Value of variable TAI_PORT')).toHaveValue('80001');
      expect(button).toHaveFocus();
    },
  );

  it.each([
    ['its reload failed (500)', new ApiError('Internal Server Error', 500)],
    ['a gateway answered (502)', new ApiError('bad gateway', 502)],
  ])('are held after a stored save %s, until it is read back', async (_answer, failure) => {
    const { user, save, getEnvConfig, button } = await pressSave();
    const reread = deferred<EnvConfig>();
    getEnvConfig.mockResolvedValue(storedAfterSave);
    getEnvConfig.mockReturnValueOnce(reread.promise);
    await save.refuse(failure);
    for (const control of rowControls()) expect(control).toBeDisabled();
    expect(screen.getByText(READING_BACK)).toHaveAttribute('role', 'status');
    expect(screen.getByText(failure.message)).toBeInTheDocument();
    expect(button).toHaveFocus();

    await act(async () => {
      reread.resolve(storedAfterSave);
      await reread.promise;
    });
    await waitFor(() => {
      for (const control of rowControls()) expect(control).toBeEnabled();
    });
    expect(screen.queryByText(READING_BACK)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Value of variable TAI_PORT'), '9');
    refocusWindow();
    await settleReads();
    expect(getEnvConfig).toHaveBeenCalledTimes(3);
    expect(screen.getByLabelText('Value of variable TAI_PORT')).toHaveValue('800019');
    expect(screen.getByText(failure.message)).toBeInTheDocument();
  });

  it('are free with the edit kept, once a failed save is read back as not stored', async () => {
    const { save, getEnvConfig } = await pressSave();
    await save.refuse(new ApiError('Internal Server Error', 500));
    await waitFor(() => {
      for (const control of rowControls()) expect(control).toBeEnabled();
    });
    expect(getEnvConfig).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText('Value of variable TAI_PORT')).toHaveValue('80001');
    expect(screen.queryByText(READING_BACK)).not.toBeInTheDocument();
  });

  it('stay held over a re-read that failed, until Retry reads them back', async () => {
    const { user, save, getEnvConfig } = await pressSave();
    getEnvConfig.mockRejectedValueOnce(new ApiError('bad gateway', 502));
    await save.land(await saved());
    expect(await findRefreshNotice()).toHaveTextContent('bad gateway');
    for (const control of rowControls()) expect(control).toBeDisabled();
    expect(screen.getByText(READING_BACK)).toBeInTheDocument();

    getEnvConfig.mockResolvedValue(storedAfterSave);
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      for (const control of rowControls()) expect(control).toBeEnabled();
    });
    expect(screen.queryByText(READING_BACK)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Value of variable TAI_PORT'), '2');
    refocusWindow();
    await settleReads();
    expect(getEnvConfig).toHaveBeenCalledTimes(4);
    expect(screen.getByLabelText('Value of variable TAI_PORT')).toHaveValue('800012');
  });

  it('stay held where the save is answered offline, until they are read back online', async () => {
    const { save, getEnvConfig } = await pressSave();
    getEnvConfig.mockResolvedValue(storedAfterSave);
    act(() => {
      onlineManager.setOnline(false);
    });
    await save.land(await saved());
    for (const control of rowControls()) expect(control).toBeDisabled();
    expect(screen.getByText(READING_BACK)).toBeInTheDocument();

    act(() => {
      onlineManager.setOnline(true);
    });
    await waitFor(() => {
      for (const control of rowControls()) expect(control).toBeEnabled();
    });
    expect(screen.getByLabelText('Value of variable TAI_PORT')).toHaveValue('80001');
    expect(screen.queryByText(READING_BACK)).not.toBeInTheDocument();
  });

  it('are not held by a re-read no save started', async () => {
    const getEnvConfig = vi.fn(() => Promise.resolve(envFixture()));
    renderWithProviders(<EnvironmentTab lineEnds={unheldLineEnds} readOnly={false} />, {
      client: stubClient({
        getEnvConfig,
        getSettingsSchema: vi.fn(() => Promise.resolve(schemaFixture())),
      }),
    });
    await screen.findByLabelText('Value of variable TAI_PORT');
    getEnvConfig.mockReturnValueOnce(new Promise<never>(() => undefined));
    refocusWindow();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');
    });
    for (const control of rowControls()) expect(control).toBeEnabled();
  });
});
