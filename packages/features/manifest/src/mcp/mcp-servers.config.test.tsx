import { ApiError, type MarketplaceInstalled } from '@tai42/api-client';
import { StaticToolDisplayNamesProvider } from '@tai42/studio-sdk/testing';
import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { McpServersSection } from './mcp-servers';
import {
  connector,
  connectorsAnswer,
  MANIFEST,
  MANIFEST_CONFIGURED,
  MCP_SCHEMA,
  reload,
  renderWithProviders,
  status,
} from './test-utils-mcp-servers';

/** Render the section over the saved entry `srv` with `lists` beside its config: the server
 *  advertises tools a and b, and the catalog holds the extension `chain`. */
function renderStackable(lists: Record<string, unknown>) {
  const setMcpConfig = vi.fn().mockResolvedValue(reload(0));
  const client = {
    getMcpStatus: vi.fn().mockResolvedValue(status()),
    getManifestPreserved: vi.fn().mockResolvedValue({
      ...MANIFEST_CONFIGURED,
      mcp: [{ title: 'srv', config: { command: 'run' }, ...lists }],
    }),
    getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
    listExtensions: vi
      .fn()
      .mockResolvedValue([{ name: 'chain', kind: 'wrapper', multiple: true, config_schema: null }]),
    setMcpConfig,
  };
  renderWithProviders(<McpServersSection />, { client });
  return setMcpConfig;
}

/** Pick `tool` in the add row of the included tools and tick `chain` for it. */
async function pickWithChain(user: UserEvent, tool: string): Promise<void> {
  await user.click(screen.getByRole('combobox', { name: 'Included tools: choose a tool' }));
  await user.click(await screen.findByRole('option', { name: tool }));
  await user.click(screen.getByRole('checkbox', { name: 'chain' }));
}

/** Include `tool` through the add row with `chain` stacked onto it. */
async function stackChain(user: UserEvent, tool: string): Promise<void> {
  await pickWithChain(user, tool);
  await user.click(screen.getByRole('button', { name: 'Add to included tools' }));
}

describe('McpServersSection — config editor', () => {
  it('renders a schema-driven form per entry from the fetched schema', async () => {
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST_CONFIGURED),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<McpServersSection />, { client });

    const entry = await screen.findByTestId('mcp-entry-0');
    expect(screen.getByText('Server 1')).toBeInTheDocument();
    expect(within(entry).getByLabelText('Title')).toHaveValue('srv');
    expect(within(entry).getByLabelText('Command')).toHaveValue('run');
  });

  it('shows why a server cannot be added when the entry schema admits no finite value', async () => {
    const user = userEvent.setup();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // `config` requires a `Loop`, which requires itself with no null on the way.
    const loopSchema = {
      $defs: {
        Loop: {
          type: 'object',
          properties: { next: { $ref: '#/$defs/Loop' } },
          required: ['next'],
        },
      },
      type: 'object',
      required: ['title', 'config'],
      properties: { title: { type: 'string', title: 'Title' }, config: { $ref: '#/$defs/Loop' } },
    };
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(loopSchema),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<McpServersSection />, { client });
    await screen.findByTestId('mcp-entry-0');

    await user.click(screen.getByRole('button', { name: 'Add server' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'A server cannot be added: SchemaForm: the schema admits no finite value',
    );
    expect(screen.queryByTestId('mcp-entry-1')).toBeNull();
    expect(logged).toHaveBeenCalledWith('A server cannot be added', expect.any(Error));
    logged.mockRestore();
  });

  it('lets a seeding error other than no finite value propagate from Add server', async () => {
    // The required `config` points at a definition the document lacks: seeding an
    // entry resolves it and throws, while the empty list draws no entry form.
    const brokenSchema = {
      type: 'object',
      required: ['title', 'config'],
      properties: {
        title: { type: 'string', title: 'Title' },
        config: { $ref: '#/$defs/Missing' },
      },
    };
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue({ ...MANIFEST, mcp: [] }),
      getMcpConfigSchema: vi.fn().mockResolvedValue(brokenSchema),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<McpServersSection />, { client });
    await screen.findByText('No MCP servers configured');
    const uncaught: unknown[] = [];
    const onError = (event: ErrorEvent): void => {
      event.preventDefault();
      uncaught.push(event.error);
    };
    window.addEventListener('error', onError);
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Add server' }));
    } finally {
      window.removeEventListener('error', onError);
    }
    expect(uncaught).toEqual([new Error('SchemaForm: unresolvable $ref "#/$defs/Missing"')]);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByTestId('mcp-entry-0')).toBeNull();
  });

  it('round-trips add/edit/remove into the saved mcp array', async () => {
    const user = userEvent.setup();
    const setMcpConfig = vi.fn().mockResolvedValue({
      status: 'ok',
      env_keys: 1,
      awaiting_respawn: [],
      recycle: null,
      span_release_error: null,
      fanout: { mode: 'local-only', note: 'lone worker' },
    });
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST_CONFIGURED),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');

    // ADD a second entry (seeded from the schema).
    await user.click(screen.getByRole('button', { name: 'Add server' }));

    // EDIT the new entry's Title.
    const second = await screen.findByTestId('mcp-entry-1');
    await user.type(within(second).getByLabelText('Title'), 'new');

    // REMOVE the first entry.
    await user.click(screen.getByRole('button', { name: 'Remove server 1' }));

    await user.click(screen.getByRole('button', { name: /Save config/ }));

    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledWith([{ title: 'new', config: {} }]);
    });
    expect(await screen.findByText(/Saved \(1 env keys\)/)).toBeInTheDocument();
  });

  it('saves nothing while an entry field holds a refused attachment link', async () => {
    const user = userEvent.setup();
    const setMcpConfig = vi.fn();
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST_CONFIGURED),
      getMcpConfigSchema: vi.fn().mockResolvedValue({
        ...MCP_SCHEMA,
        properties: {
          ...MCP_SCHEMA.properties,
          files: { type: 'array', title: 'Files', items: { 'x-tai42-attachment': true } },
        },
      }),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    const entry = await screen.findByTestId('mcp-entry-0');
    await user.type(within(entry).getByLabelText('Title'), '2');
    const link = within(entry).getByRole('textbox', { name: 'Image URL or stored file' });
    await user.type(link, 'ftp://example.com/a.png{Enter}');
    const save = screen.getByRole('button', { name: /Save config/ });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).not.toHaveAttribute('disabled');
    await user.click(save);
    expect(setMcpConfig).not.toHaveBeenCalled();

    await user.clear(link);
    expect(save).not.toHaveAttribute('aria-disabled');
    expect(save).toBeEnabled();
  });

  it('wears the ghost style on an editable entry Remove server, not filled danger', async () => {
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST_CONFIGURED),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    // The per-entry Remove in the config editor is a routine list-item control; it stays
    // low-emphasis rather than filled danger.
    const rowRemove = screen.getByRole('button', { name: 'Remove server 1' });
    expect(rowRemove).toHaveClass('tai-btn-ghost');
    expect(rowRemove).not.toHaveClass('tai-btn-danger');
  });

  it('re-seeds from the save-triggered refetch without detaching the operator', async () => {
    // The refetch that follows a save returns the config the server now holds, so
    // the state the editor is seeded from moves under it. The re-seed has to land
    // WITHOUT tearing the editor down: the operator is standing on Save config, and
    // the "Saved" note is this component's own mutation state.
    const user = userEvent.setup();
    const setMcpConfig = vi.fn().mockResolvedValue({
      status: 'ok',
      env_keys: 2,
      awaiting_respawn: [],
      recycle: null,
      span_release_error: null,
      fanout: { mode: 'local-only', note: 'lone worker' },
    });
    const getManifestPreserved = vi
      .fn()
      .mockResolvedValueOnce(MANIFEST_CONFIGURED)
      .mockResolvedValue({
        mcp: [{ title: 'srv renamed', config: { command: 'run' } }],
        user_tools: ['echo'],
        extension_settings: {
          extensions_modules: [],
          backend_module: null,
          tools: [],
          mcp: [],
          api_tools: {},
        },
      });
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved,
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    const entry = await screen.findByTestId('mcp-entry-0');
    await user.type(within(entry).getByLabelText('Title'), ' renamed');
    const save = screen.getByRole('button', { name: /Save config/ });
    await user.click(save);

    // The refetch landed and the form carries the server's config.
    await waitFor(() => {
      expect(within(screen.getByTestId('mcp-entry-0')).getByLabelText('Title')).toHaveValue(
        'srv renamed',
      );
    });
    // The save's own note survived the re-seed...
    expect(screen.getByText(/Saved \(2 env keys\)/)).toBeInTheDocument();
    // ...and the keyboard caret is still on Save, not on the body.
    expect(save).toHaveFocus();
  });

  it('warns and confirms before discarding unsaved edits when toggling to JSON', async () => {
    const user = userEvent.setup();
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<McpServersSection />, { client });

    const entry = await screen.findByTestId('mcp-entry-0');
    const title = within(entry).getByLabelText('Title');
    await user.clear(title);
    await user.type(title, 'edited');

    // Toggling with unsaved edits opens the confirm dialog and does NOT switch.
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'MCP config' })).toBeNull();

    // Confirming switches and carries the edit across (serialized to JSON).
    await user.click(screen.getByRole('button', { name: 'Switch view' }));
    const textarea = await screen.findByRole('textbox', { name: 'MCP config' });
    expect((textarea as HTMLTextAreaElement).value).toContain('edited');
  });

  it('rejects invalid config JSON with a loud field error and sends no request', async () => {
    const user = userEvent.setup();
    const setMcpConfig = vi.fn().mockResolvedValue({ status: 'ok', env_keys: 0 });
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('button', { name: 'JSON' }));

    const textarea = await screen.findByRole('textbox', { name: 'MCP config' });
    fireEvent.change(textarea, { target: { value: 'not json' } });
    await user.click(screen.getByRole('button', { name: /Save config/ }));

    expect(await screen.findByText(/Invalid JSON/)).toBeInTheDocument();
    expect(setMcpConfig).not.toHaveBeenCalled();
  });

  it('rejects a non-array config with a loud field error and sends no request', async () => {
    const user = userEvent.setup();
    const setMcpConfig = vi.fn().mockResolvedValue({ status: 'ok', env_keys: 0 });
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('button', { name: 'JSON' }));

    const textarea = await screen.findByRole('textbox', { name: 'MCP config' });
    fireEvent.change(textarea, { target: { value: '{"not":"an array"}' } });
    await user.click(screen.getByRole('button', { name: /Save config/ }));

    expect(await screen.findByText(/must be a JSON array/)).toBeInTheDocument();
    expect(setMcpConfig).not.toHaveBeenCalled();
  });

  it('saves a valid config array through setMcpConfig from the JSON view', async () => {
    const user = userEvent.setup();
    const setMcpConfig = vi.fn().mockResolvedValue({
      status: 'ok',
      env_keys: 3,
      awaiting_respawn: [],
      recycle: null,
      fanout: { mode: 'local-only', note: 'lone worker' },
      span_release_error: null,
    });
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('button', { name: 'JSON' }));

    const textarea = await screen.findByRole('textbox', { name: 'MCP config' });
    fireEvent.change(textarea, { target: { value: '[{"title":"next"}]' } });
    await user.click(screen.getByRole('button', { name: /Save config/ }));

    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledWith([{ title: 'next' }]);
    });
    expect(await screen.findByText(/Saved \(3 env keys\)/)).toBeInTheDocument();
  });

  it('renders a server 400 loudly as escaped text, never an HTML sink', async () => {
    const user = userEvent.setup();
    const evil = 'invalid manifest: <script>alert(1)</script>';
    const setMcpConfig = vi.fn().mockRejectedValue(new ApiError(evil, 400));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST_CONFIGURED),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig,
    };
    const { container } = renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('button', { name: /Save config/ }));

    const alert = await screen.findByText(evil);
    expect(alert).toBeInTheDocument();
    // The message rendered as TEXT — no live <script> element was injected.
    expect(container.querySelector('script')).toBeNull();
  });

  it('shows the first line and the holders of a refused unpick, keeping the draft', async () => {
    const user = userEvent.setup();
    const message = "tool selection of 'docs' cannot unpick 'docs_search' — held by:\n  hook 'h1'";
    const setMcpConfig = vi.fn().mockRejectedValue(
      new ApiError(message, 409, undefined, undefined, {
        detail: message,
        holders: [{ kind: 'hook', tag: 'hooks', name: 'h1', locator: {}, summary: "hook 'h1'" }],
      }),
    );
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    const textarea = await screen.findByRole('textbox', { name: 'MCP config' });
    fireEvent.change(textarea, { target: { value: '[{"title":"docs"}]' } });
    await user.click(screen.getByRole('button', { name: /Save config/ }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      "tool selection of 'docs' cannot unpick 'docs_search' — held by:",
    );
    expect(alert).not.toHaveTextContent("hook 'h1'");
    const holders = screen.getByRole('list', {
      name: 'Holders of the tools this change would unpick',
    });
    expect(within(holders).getByText(/h1/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'MCP config' })).toHaveValue('[{"title":"docs"}]');
  });

  it('shows a save refused while an MCP server is still starting as that start, keeping the draft', async () => {
    const user = userEvent.setup();
    const message =
      "tool selection of 'docs' cannot be checked: the server did not list its tools: MCP server 'docs' start still in progress after 10s; it continues up to the start budget 60s";
    const setMcpConfig = vi
      .fn()
      .mockRejectedValue(new ApiError(message, 503, 'mcp-server-starting'));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    const textarea = await screen.findByRole('textbox', { name: 'MCP config' });
    fireEvent.change(textarea, { target: { value: '[{"title":"docs"}]' } });
    await user.click(screen.getByRole('button', { name: /Save config/ }));

    const refusal = await screen.findByRole('alert');
    expect(refusal).toHaveClass('tai-warn-state');
    expect(refusal).toHaveTextContent('An MCP server is still starting');
    expect(refusal).toHaveTextContent(message);
    expect(refusal).toHaveTextContent('Nothing was changed. Try again once it has started.');
    expect(screen.queryByText('Something went wrong')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'MCP config' })).toHaveValue('[{"title":"docs"}]');
  });

  // The entry an install writes for an `mcp-server` item that uses a connector: titled by the
  // item, its marker names the connector.
  const USES_CONNECTOR_ENTRY = {
    title: 'relay',
    config: { command: 'relay-server', env: { RELAY_REGION: '!ENV ${RELAY_REGION}' } },
    managed: { connector_id: 'tracker-oauth' },
  };

  function installedRow(
    ref: string,
    items: { kind: string; name: string }[],
  ): MarketplaceInstalled['installed'][number] {
    return {
      ref,
      version: '1.0.0',
      source: 'marketplace',
      delivery: 'package',
      route_mounts: {},
      installed_at: '2026-07-01T00:00:00Z',
      latest: null,
      update_available: false,
      incompatible_newer: null,
      missing_upstream: false,
      compat: { status: 'unknown', reason: null },
      items,
    };
  }

  function renderManaged(mcp: unknown[], listInstalled: () => Promise<MarketplaceInstalled>) {
    const setMcpConfig = vi.fn().mockResolvedValue(reload(0));
    const client = {
      setMcpConfig,
      listConnectors: vi
        .fn()
        .mockResolvedValue(
          connectorsAnswer([connector({ id: 'tracker-oauth', display_name: 'Tracker' })]),
        ),
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue({ ...MANIFEST, mcp }),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listInstalledMarketplacePlugins: vi.fn(listInstalled),
      getMcpEnvRefs: vi.fn().mockResolvedValue([
        {
          var: 'RELAY_REGION',
          pointer: '/mcp/0/config/env/RELAY_REGION',
          has_default: false,
          set: false,
        },
      ]),
    };
    const { navigate } = renderWithProviders(<McpServersSection />, { client });
    return { navigate, setMcpConfig };
  }

  it("renders an mcp-server item's entry that uses a connector with its install and env checklist", async () => {
    renderManaged([USES_CONNECTOR_ENTRY], () =>
      Promise.resolve({
        installed: [installedRow('acme/relay-mcp', [{ kind: 'mcp-server', name: 'relay' }])],
      }),
    );

    expect(
      await screen.findByText('Installed from acme/relay-mcp — uninstall to remove'),
    ).toBeInTheDocument();
    const name = await screen.findByRole('link', { name: 'Tracker' });
    expect(name.parentElement).toHaveTextContent('Uses connector Tracker');
    expect(await screen.findByText('RELAY_REGION')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove server 1' })).toBeDisabled();
    expect(screen.queryByTestId('mcp-entry-0')).toBeNull();
  });

  it('edits an entry that uses a connector and that no install wrote, keeping its marker', async () => {
    const user = userEvent.setup();
    const { navigate, setMcpConfig } = renderManaged([USES_CONNECTOR_ENTRY], () =>
      Promise.resolve({ installed: [] }),
    );

    const entry = await screen.findByTestId('mcp-entry-0');
    await user.click(await screen.findByRole('link', { name: 'Tracker' }));
    expect(navigate).toHaveBeenCalledWith('connectors', { connector: 'tracker-oauth' });

    const title = within(entry).getByRole('textbox', { name: /^Title/ });
    await user.type(title, 's');
    await user.click(screen.getByRole('button', { name: 'Save config' }));
    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledWith([{ ...USES_CONNECTOR_ENTRY, title: 'relays' }]);
    });
  });

  it('names a connector out of reach by its id, with no link', async () => {
    renderManaged([{ ...USES_CONNECTOR_ENTRY, managed: { connector_id: 'gone' } }], () =>
      Promise.resolve({ installed: [] }),
    );
    expect(await screen.findByText('Uses connector gone')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'gone' })).toBeNull();
  });

  it('refuses a malformed managed marker from the JSON view, loudly, and sends no request', async () => {
    const user = userEvent.setup();
    const setMcpConfig = vi.fn().mockResolvedValue({ status: 'ok', env_keys: 0 });
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    const textarea = await screen.findByRole('textbox', { name: 'MCP config' });
    fireEvent.change(textarea, {
      target: { value: '[{"title":"srv","config":{},"managed":{"connection_id":"c-1"}}]' },
    });

    // The switch to the form refuses and stays in JSON: no editable card for the entry.
    await user.click(screen.getByRole('button', { name: 'Form' }));
    await user.click(await screen.findByRole('button', { name: 'Switch view' }));
    expect(await screen.findByText(/Server 1 has an invalid "managed" marker/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'MCP config' })).toBeInTheDocument();
    expect(screen.queryByTestId('mcp-entry-0')).toBeNull();

    // The save refuses the same and sends nothing.
    await user.click(screen.getByRole('button', { name: /Save config/ }));
    expect(await screen.findByText(/Server 1 has an invalid "managed" marker/)).toBeInTheDocument();
    expect(setMcpConfig).not.toHaveBeenCalled();
  });

  it('includes a discovered tool and stacks an extension onto it', async () => {
    const user = userEvent.setup();
    const setMcpConfig = renderStackable({});

    await screen.findByTestId('mcp-entry-0');
    await stackChain(user, 'a');

    // The tool lands as a removable chip under its own name, the one the server binds.
    expect(screen.getByRole('button', { name: 'Remove a' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Save config/ }));
    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledWith([
        {
          title: 'srv',
          config: { command: 'run' },
          include: ['a'],
          extensions: { a: [['chain']] },
        },
      ]);
    });
  });

  it('takes the extensions of a removed tool out of the entry with it', async () => {
    const user = userEvent.setup();
    const setMcpConfig = renderStackable({ include: ['b'] });

    await screen.findByTestId('mcp-entry-0');
    await stackChain(user, 'a');
    await user.click(screen.getByRole('button', { name: 'Remove a' }));

    await user.click(screen.getByRole('button', { name: /Save config/ }));
    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledWith([
        { title: 'srv', config: { command: 'run' }, include: ['b'] },
      ]);
    });
  });

  it('keeps the extensions of the other tools when one is removed', async () => {
    const user = userEvent.setup();
    const setMcpConfig = renderStackable({});

    await screen.findByTestId('mcp-entry-0');
    await stackChain(user, 'a');
    await stackChain(user, 'b');
    await user.click(screen.getByRole('button', { name: 'Remove a' }));

    await user.click(screen.getByRole('button', { name: /Save config/ }));
    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledWith([
        {
          title: 'srv',
          config: { command: 'run' },
          include: ['b'],
          extensions: { b: [['chain']] },
        },
      ]);
    });
  });

  it('adds a removed tool back with the same extension', async () => {
    const user = userEvent.setup();
    const setMcpConfig = renderStackable({ include: ['a'], extensions: { a: [['chain']] } });

    await user.click(await screen.findByRole('button', { name: 'Remove a' }));
    await stackChain(user, 'a');

    expect(screen.getByRole('button', { name: 'Remove a' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Save config/ }));
    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledWith([
        {
          title: 'srv',
          config: { command: 'run' },
          include: ['a'],
          extensions: { a: [['chain']] },
        },
      ]);
    });
  });

  it('includes an unlisted tool that carries the picked extension already', async () => {
    const user = userEvent.setup();
    const setMcpConfig = renderStackable({ extensions: { a: [['chain']] } });

    await screen.findByTestId('mcp-entry-0');
    await pickWithChain(user, 'a');

    const included = within(screen.getByTestId('mcp-entry-0-include'));
    const add = included.getByRole('button', { name: 'Add to included tools' });
    expect(add).toBeEnabled();
    expect(included.queryByText('Already in the list.')).toBeNull();
    await user.click(add);

    expect(included.getByRole('button', { name: 'Remove a' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Save config/ }));
    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledWith([
        {
          title: 'srv',
          config: { command: 'run' },
          include: ['a'],
          extensions: { a: [['chain']] },
        },
      ]);
    });
  });

  it('stacks an extension onto a tool that is listed without it', async () => {
    const user = userEvent.setup();
    const setMcpConfig = renderStackable({ include: ['a'] });

    await screen.findByTestId('mcp-entry-0');
    await stackChain(user, 'a');

    await user.click(screen.getByRole('button', { name: /Save config/ }));
    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledWith([
        {
          title: 'srv',
          config: { command: 'run' },
          include: ['a'],
          extensions: { a: [['chain']] },
        },
      ]);
    });
  });

  it('refuses a listed tool with an extension it carries already', async () => {
    const user = userEvent.setup();
    renderStackable({ include: ['a'], extensions: { a: [['chain']] } });

    await screen.findByTestId('mcp-entry-0');
    await pickWithChain(user, 'a');

    const included = within(screen.getByTestId('mcp-entry-0-include'));
    expect(included.getByRole('button', { name: 'Add to included tools' })).toBeDisabled();
    expect(included.getByText('Already in the list.')).toBeInTheDocument();
  });

  it('keeps the extensions an unlisted tool carries when it is included alone', async () => {
    const user = userEvent.setup();
    const setMcpConfig = renderStackable({ extensions: { a: [['chain']] } });

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('combobox', { name: 'Included tools: choose a tool' }));
    await user.click(await screen.findByRole('option', { name: 'a' }));
    await user.click(screen.getByRole('button', { name: 'Add to included tools' }));

    await user.click(screen.getByRole('button', { name: /Save config/ }));
    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledWith([
        {
          title: 'srv',
          config: { command: 'run' },
          include: ['a'],
          extensions: { a: [['chain']] },
        },
      ]);
    });
  });

  it('labels an advertised-tool option "Display (raw)" from the tool-meta overlay', async () => {
    const user = userEvent.setup();
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST_CONFIGURED),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(
      <StaticToolDisplayNamesProvider names={{ a: 'Alpha' }}>
        <McpServersSection />
      </StaticToolDisplayNamesProvider>,
      { client },
    );

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('combobox', { name: 'Included tools: choose a tool' }));
    expect(await screen.findByRole('option', { name: 'Alpha (a)' })).toBeInTheDocument();
    // An advertised tool absent from the overlay keeps its bare raw name.
    expect(screen.getByRole('option', { name: 'b' })).toBeInTheDocument();
  });

  it('keeps the draft and surfaces a conflict when the server config moves under unsaved edits', async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST_CONFIGURED),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<McpServersSection />, { client, queryClient });

    const entry = await screen.findByTestId('mcp-entry-0');
    await user.type(within(entry).getByLabelText('Title'), ' draft');

    // A background cache update lands a DIFFERENT server config under the unsaved edit.
    // The editor seeds from the PRESERVED manifest, so the move arrives on that key.
    act(() => {
      queryClient.setQueryData(['manifest', 'preserved'], {
        mcp: [{ title: 'srv', config: { command: 'server-changed' } }],
        user_tools: ['echo'],
        extension_settings: {
          extensions_modules: [],
          backend_module: null,
          tools: [],
          mcp: [],
          api_tools: {},
        },
      });
    });

    // The draft is preserved (not silently clobbered) and the conflict is surfaced loudly.
    expect(
      await screen.findByText(/changed on the server while you had unsaved edits/),
    ).toBeInTheDocument();
    expect(within(screen.getByTestId('mcp-entry-0')).getByLabelText('Title')).toHaveValue(
      'srv draft',
    );

    // Choosing to load the server version replaces the draft with the server's config.
    await user.click(screen.getByRole('button', { name: /load the server version/ }));
    expect(within(screen.getByTestId('mcp-entry-0')).getByLabelText('Command')).toHaveValue(
      'server-changed',
    );
  });

  it('seeds both the form and the raw JSON view from the PRESERVED manifest (markers intact)', async () => {
    const user = userEvent.setup();
    const preserved = {
      mcp: [{ title: 'srv', config: { command: '!ENV ${API_KEY}' } }],
      user_tools: ['echo'],
      extension_settings: {
        extensions_modules: [],
        backend_module: null,
        tools: [],
        mcp: [],
        api_tools: {},
      },
    };
    const getManifest = vi.fn().mockResolvedValue(MANIFEST_CONFIGURED);
    const getManifestPreserved = vi.fn().mockResolvedValue(preserved);
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifest,
      getManifestPreserved,
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<McpServersSection />, { client });

    // The FORM view is seeded from the preserved read: the `!ENV` reference is
    // intact, not a resolved plaintext secret.
    const entry = await screen.findByTestId('mcp-entry-0');
    expect(within(entry).getByLabelText('Command')).toHaveValue('!ENV ${API_KEY}');
    expect(getManifestPreserved).toHaveBeenCalled();
    // The editor never reads the RESOLVED manifest — that surface is ManifestTab's.
    expect(getManifest).not.toHaveBeenCalled();

    // The RAW view round-trips the same preserved buffer, markers and all.
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    const textarea = await screen.findByRole('textbox', { name: 'MCP config' });
    expect((textarea as HTMLTextAreaElement).value).toContain('!ENV ${API_KEY}');
  });

  it('invalidates BOTH the preserved and the resolved manifest keys on save', async () => {
    const user = userEvent.setup();
    const setMcpConfig = vi.fn().mockResolvedValue({
      status: 'ok',
      env_keys: 0,
      awaiting_respawn: [],
      recycle: null,
      span_release_error: null,
      fanout: { mode: 'local-only', note: 'lone worker' },
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST_CONFIGURED),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      setMcpConfig,
    };
    renderWithProviders(<McpServersSection />, { client, queryClient });

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('button', { name: /Save config/ }));

    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalled();
    });
    // A save moves both manifest views; neither may be left stale.
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['manifest', 'preserved'] });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['manifest'] });
    });
  });
});
