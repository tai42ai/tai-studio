/**
 * The include/exclude tool lists of each MCP server entry: their pickers follow the
 * status read, and the names they list are checked against the server's advertised
 * tools in both the form and the raw JSON view.
 */
import { ApiError } from '@tai42/api-client';
import { mcpAdvertisedToolsKey } from '@tai42/studio-sdk';
import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { McpServersSection } from './mcp-servers';
import {
  advertisedTools,
  MANIFEST,
  MANIFEST_CONFIGURED,
  MCP_SCHEMA,
  renderWithProviders,
} from './test-utils-mcp-servers';

describe('McpServersSection — the include/exclude tool pickers follow the status read', () => {
  const editorClient = (getMcpStatus: () => Promise<never>) => ({
    getMcpStatus,
    getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST_CONFIGURED),
    getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
    listExtensions: vi.fn().mockResolvedValue([]),
  });

  it('reads "Loading tools…" in a disabled picker while the status read is in flight', async () => {
    const pending = new Promise<never>(() => undefined);
    renderWithProviders(<McpServersSection />, {
      client: editorClient(vi.fn(() => pending)),
    });

    await screen.findByTestId('mcp-entry-0');
    const picker = screen.getByRole('combobox', { name: 'Included tools: choose a tool' });
    expect(picker).toHaveTextContent('Loading tools…');
    expect(picker).toBeDisabled();
    expect(screen.queryByText(/This server advertises no tools/)).toBeNull();
  });

  it('says that an empty include list binds every tool that is not excluded', async () => {
    renderWithProviders(<McpServersSection />, {
      client: editorClient(vi.fn(() => new Promise<never>(() => undefined))),
    });
    await screen.findByTestId('mcp-entry-0');
    expect(
      screen.getByText(
        /^Bind only these tools from this server\. An empty list binds every tool that is not excluded\./,
      ),
    ).toBeInTheDocument();
  });

  it('states the failed status read in place of each picker, not the empty line', async () => {
    renderWithProviders(<McpServersSection />, {
      client: editorClient(vi.fn(() => Promise.reject(new ApiError('status down', 500)))),
    });

    await screen.findByTestId('mcp-entry-0');
    const notes = await screen.findAllByText(
      "This server's tools could not be read: status down. Existing entries above stay editable.",
    );
    expect(notes.length).toBeGreaterThan(0);
    for (const note of notes) expect(note).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('combobox', { name: /choose a tool/ })).toBeNull();
    expect(screen.queryByText(/This server advertises no tools/)).toBeNull();
  });
});

describe('McpServersSection — the include/exclude lists are checked against the advertised tools', () => {
  const manifestWith = (entry: Record<string, unknown>) => ({ ...MANIFEST, mcp: [entry] });
  const editorClient = (
    entry: Record<string, unknown>,
    tools: readonly { readonly name: string; readonly description?: string }[],
  ) => ({
    // The status binds only the included tool; the server advertises more.
    getMcpStatus: vi.fn().mockResolvedValue({ bound: { srv: ['a'] }, failed: [] }),
    getManifestPreserved: vi.fn().mockResolvedValue(manifestWith(entry)),
    getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
    listExtensions: vi.fn().mockResolvedValue([]),
    listMcpAdvertisedTools: vi.fn((title: string) =>
      Promise.resolve(advertisedTools(title, tools)),
    ),
  });

  it('flags an included name the server does not advertise and warns that it binds nothing', async () => {
    renderWithProviders(<McpServersSection />, {
      client: editorClient({ title: 'srv', include: ['a', 'ghost:chain'] }, [
        { name: 'a' },
        { name: 'b' },
      ]),
    });

    const warning = await screen.findByText(/This server does not advertise ghost:chain/);
    expect(warning).toHaveAttribute('role', 'alert');
    expect(warning).toHaveTextContent(
      'This server does not advertise ghost:chain. Saving keeps it, but it binds no tool from this server.',
    );
    expect(screen.getByText('ghost:chain (not advertised)')).toBeInTheDocument();
    expect(screen.getByText('a')).toBeInTheDocument();
  });

  it('flags an excluded name the server does not advertise and warns that it hides nothing', async () => {
    renderWithProviders(<McpServersSection />, {
      client: editorClient({ title: 'srv', exclude: ['b', 'gone', 'lost'] }, [
        { name: 'a' },
        { name: 'b' },
      ]),
    });

    const warning = await screen.findByText(/This server does not advertise gone, lost/);
    expect(warning).toHaveAttribute('role', 'alert');
    expect(warning).toHaveTextContent(
      'This server does not advertise gone, lost. Saving keeps them, but they hide nothing.',
    );
    expect(screen.getByText('gone (not advertised)')).toBeInTheDocument();
  });

  it('checks the names the raw JSON view lists, reusing each server read', async () => {
    const user = userEvent.setup();
    const client = editorClient({ title: 'srv', include: ['a'] }, [{ name: 'a' }, { name: 'b' }]);
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await waitFor(() => {
      expect(client.listMcpAdvertisedTools).toHaveBeenCalledTimes(1);
    });
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    const textarea = await screen.findByRole('textbox', { name: 'MCP config' });
    fireEvent.change(textarea, { target: { value: '[{"title":"srv","include":["a","gh"]}]' } });
    fireEvent.change(textarea, {
      target: {
        value:
          '[{"title":"srv","include":["a","ghost"],"exclude":["gone","b"]},{"title":"fresh","include":["x"]}]',
      },
    });

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.map((alert) => alert.textContent)).toEqual([
      'The server “srv” does not advertise ghost in its include list. Saving keeps it, but it binds no tool from this server.',
      'The server “srv” does not advertise gone in its exclude list. Saving keeps it, but it hides nothing.',
    ]);
    // One read per server across both views and every keystroke; a server the status
    // does not carry is not read.
    expect(client.listMcpAdvertisedTools).toHaveBeenCalledTimes(1);
    expect(client.listMcpAdvertisedTools).toHaveBeenCalledWith('srv', expect.anything());
  });

  it("states a failed server read in the raw JSON view in place of that server's check", async () => {
    const user = userEvent.setup();
    const client = {
      ...editorClient({ title: 'srv', include: ['a'] }, []),
      listMcpAdvertisedTools: vi.fn().mockRejectedValue(new Error('session refused')),
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('button', { name: 'JSON' }));

    const failure = await screen.findByText(
      'The tools of the server “srv” could not be read: session refused. Its listed names are not checked.',
    );
    const alert = failure.closest('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(within(alert as HTMLElement).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it("says a failed re-read of the server's tools on the screen's line, keeping the list, and reads it again on Retry", async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const listMcpAdvertisedTools = vi
      .fn()
      .mockImplementationOnce((title: string) =>
        Promise.resolve(advertisedTools(title, [{ name: 'a' }, { name: 'b' }])),
      )
      .mockRejectedValueOnce(new Error('tools down'))
      .mockImplementation((title: string) =>
        Promise.resolve(advertisedTools(title, [{ name: 'a' }, { name: 'b' }])),
      );
    renderWithProviders(<McpServersSection />, {
      client: { ...editorClient({ title: 'srv', include: ['a'] }, []), listMcpAdvertisedTools },
      queryClient,
    });
    const picker = await screen.findByRole('combobox', { name: 'Included tools: choose a tool' });
    await waitFor(() => {
      expect(picker).toBeEnabled();
    });

    await act(() => queryClient.invalidateQueries({ queryKey: mcpAdvertisedToolsKey('srv') }));

    const line = await screen.findByText('Could not refresh manifest: tools down');
    expect(line.closest('[role="alert"]')).not.toBeNull();
    expect(screen.getByRole('combobox', { name: 'Included tools: choose a tool' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.queryByText('Could not refresh manifest: tools down')).toBeNull();
    });
    expect(listMcpAdvertisedTools).toHaveBeenCalledTimes(3);
  });

  it("says each server's failed re-read in the JSON view on the screen's line, every distinct text", async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const refusals: Readonly<Record<string, string>> = {
      alpha: 'alpha: upstream timeout',
      beta: 'beta: 502 bad gateway',
    };
    let refusing = false;
    const listMcpAdvertisedTools = vi.fn((title: string) =>
      refusing
        ? Promise.reject(new Error(refusals[title]))
        : Promise.resolve(advertisedTools(title, [{ name: 'a' }])),
    );
    renderWithProviders(<McpServersSection />, {
      client: {
        getMcpStatus: vi
          .fn()
          .mockResolvedValue({ bound: { alpha: ['a'], beta: ['a'] }, failed: [] }),
        getManifestPreserved: vi.fn().mockResolvedValue({
          ...MANIFEST,
          mcp: [
            { title: 'alpha', include: ['a'] },
            { title: 'beta', include: ['a'] },
          ],
        }),
        getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
        listExtensions: vi.fn().mockResolvedValue([]),
        listMcpAdvertisedTools,
      },
      queryClient,
    });
    await screen.findByTestId('mcp-entry-1');
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    await waitFor(() => {
      expect(listMcpAdvertisedTools.mock.calls.map(([title]) => title)).toEqual(
        expect.arrayContaining(['alpha', 'beta']),
      );
    });

    refusing = true;
    await act(() =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: mcpAdvertisedToolsKey('alpha') }),
        queryClient.invalidateQueries({ queryKey: mcpAdvertisedToolsKey('beta') }),
      ]),
    );

    const line = await screen.findByText(/^Could not refresh manifest: /);
    await waitFor(() => {
      expect(line.textContent).toBe(
        'Could not refresh manifest: alpha: upstream timeout; beta: 502 bad gateway',
      );
    });
  });

  it.each([
    ['Included', 'Add to included tools'],
    ['Excluded', 'Add to excluded tools'],
  ])('keeps the focus on the add button of the %s list once it has added', async (list, act) => {
    const user = userEvent.setup();
    renderWithProviders(<McpServersSection />, {
      client: editorClient({ title: 'srv' }, [{ name: 'a' }]),
    });
    await screen.findByTestId('mcp-entry-0');
    await user.click(await screen.findByRole('combobox', { name: `${list} tools: choose a tool` }));
    await user.click(await screen.findByRole('option', { name: 'a' }));
    const add = screen.getByRole('button', { name: act });
    add.focus();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('button', { name: 'Remove a' })).toBeInTheDocument();
    expect(add).toHaveFocus();
    expect(add).not.toHaveAttribute('disabled');
    expect(add).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    expect(screen.getAllByRole('button', { name: 'Remove a' })).toHaveLength(1);
  });

  it('moves the focus to the next tool as one is removed, then to the last, and keeps it in the page', async () => {
    const user = userEvent.setup();
    renderWithProviders(<McpServersSection />, {
      client: editorClient({ title: 'srv', exclude: ['a', 'b', 'c'] }, [
        { name: 'a' },
        { name: 'b' },
        { name: 'c' },
      ]),
    });
    await screen.findByRole('button', { name: 'Remove a' });
    screen.getByRole('button', { name: 'Remove b' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove c' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove a' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('button', { name: 'Remove a' })).toBeNull();
    expect(document.body).not.toHaveFocus();
  });

  it('offers every advertised tool to include, found by its description too', async () => {
    const user = userEvent.setup();
    renderWithProviders(<McpServersSection />, {
      client: editorClient({ title: 'srv', include: ['a'] }, [
        { name: 'a' },
        { name: 'b', description: 'Sends a ping' },
      ]),
    });

    await screen.findByTestId('mcp-entry-0');
    await user.click(
      await screen.findByRole('combobox', { name: 'Included tools: choose a tool' }),
    );
    await user.keyboard('ping');
    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['bSends a ping']);
  });

  it('says a server the status does not carry is not mounted yet, keeping its list editable', async () => {
    const client = editorClient({ title: 'fresh', exclude: ['x'] }, []);
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    expect(
      await screen.findAllByText(
        'This server is not mounted yet, so its tools cannot be listed. Save it to pick from its tools. Existing entries above stay editable.',
      ),
    ).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Remove x' })).toBeInTheDocument();
    expect(client.listMcpAdvertisedTools).not.toHaveBeenCalled();
  });

  it('says a server whose tools read is refused because the answering worker has not loaded it is not loaded, with no read failure', async () => {
    const user = userEvent.setup();
    const client = {
      ...editorClient({ title: 'srv', exclude: ['x'] }, []),
      listMcpAdvertisedTools: vi
        .fn()
        .mockRejectedValue(
          new ApiError(
            "mcp server 'srv' did not list its tools: MCP server 'srv' is not loaded on this worker; a reload binds it",
            503,
            'mcp-server-not-loaded',
          ),
        ),
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    expect(
      await screen.findAllByText(
        'This server is not loaded on the worker that answered, so its tools cannot be listed until a reload loads it. Existing entries above stay editable.',
      ),
    ).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Remove x' })).toBeInTheDocument();
    expect(screen.queryByText(/could not be read/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    expect(
      await screen.findByText(
        'The server “srv” is not loaded on the worker that answered, so its tools cannot be listed until a reload loads it. Its listed names are not checked.',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/could not be read/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(client.listMcpAdvertisedTools).toHaveBeenCalledWith('srv', expect.anything());
  });

  it.each([
    [
      'form',
      'This server is still starting, so its tools cannot be listed yet. Existing entries above stay editable.',
    ],
    [
      'JSON',
      'The server “srv” is still starting, so its tools cannot be listed yet. Its listed names are not checked.',
    ],
  ])(
    "says a server still starting on a re-read by its own note in the %s view, never on the screen's line",
    async (view, note) => {
      const user = userEvent.setup();
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const listMcpAdvertisedTools = vi
        .fn()
        .mockImplementationOnce((title: string) =>
          Promise.resolve(advertisedTools(title, [{ name: 'a' }])),
        )
        .mockRejectedValue(
          new ApiError(
            "mcp server 'srv' did not list its tools: MCP server 'srv' start still in progress after 10s",
            503,
            'mcp-server-starting',
          ),
        );
      renderWithProviders(<McpServersSection />, {
        client: { ...editorClient({ title: 'srv', include: ['a'] }, []), listMcpAdvertisedTools },
        queryClient,
      });
      const picker = await screen.findByRole('combobox', {
        name: 'Included tools: choose a tool',
      });
      await waitFor(() => {
        expect(picker).toBeEnabled();
      });
      if (view === 'JSON') await user.click(screen.getByRole('button', { name: 'JSON' }));

      await act(() => queryClient.invalidateQueries({ queryKey: mcpAdvertisedToolsKey('srv') }));

      expect((await screen.findAllByText(note)).length).toBeGreaterThan(0);
      expect(screen.queryByText(/^Could not refresh/)).toBeNull();
    },
  );

  it('says a server whose tools read is refused because it is still starting is starting, with no read failure', async () => {
    const user = userEvent.setup();
    const client = {
      ...editorClient({ title: 'srv', exclude: ['x'] }, []),
      listMcpAdvertisedTools: vi
        .fn()
        .mockRejectedValue(
          new ApiError(
            "mcp server 'srv' did not list its tools: MCP server 'srv' start still in progress after 10s",
            503,
            'mcp-server-starting',
          ),
        ),
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    expect(
      await screen.findAllByText(
        'This server is still starting, so its tools cannot be listed yet. Existing entries above stay editable.',
      ),
    ).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Remove x' })).toBeInTheDocument();
    expect(screen.queryByText(/could not be read/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    expect(
      await screen.findByText(
        'The server “srv” is still starting, so its tools cannot be listed yet. Its listed names are not checked.',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/could not be read/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(client.listMcpAdvertisedTools).toHaveBeenCalledWith('srv', expect.anything());
  });
});
