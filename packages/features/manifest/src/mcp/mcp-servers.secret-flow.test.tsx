// Each secret op mounts the full MCP config editor — a schema-driven form that
// re-renders on every keystroke, plus the async paste → confirm-re-read → save/sweep
// chain — so userEvent runs without its inter-key delay; correctness stays gated by the
// real assertions and awaited signals below.
import { ApiError } from '@tai42/api-client';
import { heldWrite, refocusWindow, settleReads } from '@tai42/test-support';
import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { McpServersSection } from './mcp-servers';
import {
  reload,
  renderWithProviders,
  SECRET_SCHEMA,
  status,
  withEnvBlank,
  withEnvMarker,
} from './test-utils-mcp-servers';

describe('McpServersSection — secret op lifecycle + blocking', () => {
  it('shuts the Save door while a paste op is in flight, then sweeps the key it generated', async () => {
    const user = userEvent.setup({ delay: null });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    // The combined op is held open, so the whole in-flight window is observable: the draft
    // still carries the pre-paste leaf and the paste's key is not yet sweep-eligible.
    let commitPaste = (): void => undefined;
    const setMcpSecretEnv = vi.fn().mockImplementation(
      () =>
        new Promise<ReturnType<typeof reload>>((resolve) => {
          commitPaste = () => {
            resolve(reload(1));
          };
        }),
    );
    const setMcpConfig = vi.fn().mockResolvedValue(reload(0));
    const setEnvConfig = vi.fn().mockResolvedValue(reload(0));
    const getManifestPreserved = vi
      .fn()
      .mockResolvedValueOnce(withEnvBlank)
      .mockResolvedValue(withEnvMarker);
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved,
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi
        .fn()
        .mockResolvedValueOnce({ env: {}, secret_keys: [], deployment_keys: [] })
        .mockResolvedValue({ env: {}, secret_keys: ['SECRET_1'], deployment_keys: [] }),
      setMcpSecretEnv,
      setMcpConfig,
      setEnvConfig,
    };
    renderWithProviders(<McpServersSection />, { client, queryClient });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('API_KEY'), 'supersecret-PLAINTEXT');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));
    await waitFor(() => {
      expect(setMcpSecretEnv).toHaveBeenCalledTimes(1);
    });

    // In flight: saving now would write the pre-paste leaf back over the marker the op is
    // writing, so the door is shut.
    expect(screen.getByRole('button', { name: /Save config/ })).toBeDisabled();

    act(() => {
      commitPaste();
    });
    // It reopens only once the op has fully settled — the preserved re-read landed and the
    // generated key was recorded as this session's.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Save config/ })).toBeEnabled();
    });
    // The record rides an authoritative re-read of the preserved manifest, taken by the
    // paste itself before any cache refresh.
    expect(getManifestPreserved.mock.calls.length).toBeGreaterThan(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['env-config'] });

    // The key IS this session's, so removing its sole reference sweeps it.
    await user.click(screen.getByRole('button', { name: 'Remove entry 1' }));
    await user.click(screen.getByRole('button', { name: /Save config/ }));
    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({ env: { SECRET_1: '' } });
    });
    // Wait out the save's success state, which lands only once its reload broadcast and the
    // post-save re-reads have settled, so no in-flight cache write is still draining when the
    // test ends.
    await screen.findByText(/Saved \(/, undefined, { timeout: 5000 });
  });

  it('keeps a generated key whose marker gains a default — it is still referenced', async () => {
    const user = userEvent.setup({ delay: null });
    const setMcpSecretEnv = vi.fn().mockResolvedValue(reload(1));
    const setMcpConfig = vi.fn().mockResolvedValue(reload(0));
    const setEnvConfig = vi.fn().mockResolvedValue(reload(0));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi
        .fn()
        .mockResolvedValueOnce(withEnvBlank)
        .mockResolvedValue(withEnvMarker),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      setMcpSecretEnv,
      setMcpConfig,
      setEnvConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('API_KEY'), 'supersecret-PLAINTEXT');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Save config/ })).toBeEnabled();
    });
    expect(setMcpSecretEnv).toHaveBeenCalledTimes(1);

    // The generated key's marker gains a default in the raw view: the key is still in use.
    await user.click(screen.getByRole('button', { name: 'JSON' }));
    const textarea = await screen.findByRole('textbox', { name: 'MCP config' });
    fireEvent.change(textarea, {
      target: {
        value: '[{"title":"srv","config":{"env":{"API_KEY":"!ENV ${SECRET_1:fallback}"}}}]',
      },
    });
    await user.click(screen.getByRole('button', { name: /Save config/ }));
    await waitFor(() => {
      expect(setMcpConfig).toHaveBeenCalledTimes(1);
    });
    await screen.findByText(/Saved \(/, undefined, { timeout: 5000 });
    expect(setEnvConfig).not.toHaveBeenCalled();
  });

  it('raises when the paste cannot be confirmed, keeping the Save and paste doors shut', async () => {
    const reloading = 'reloading — the server is applying a config reload; retry shortly';
    const user = userEvent.setup({ delay: null });
    const setMcpSecretEnv = vi.fn().mockResolvedValue(reload(1));
    const setMcpConfig = vi.fn().mockResolvedValue(reload(0));
    const setEnvConfig = vi.fn().mockResolvedValue(reload(0));
    // The op succeeds server-side; every confirmation re-read is refused by the reload
    // gate (`Retry-After: 0` here so the retries run instantly), so the editor never
    // learns which key was generated.
    const getManifestPreserved = vi
      .fn()
      .mockResolvedValueOnce(withEnvBlank)
      .mockRejectedValue(
        new ApiError(reloading, 503, undefined, 0, { error: reloading, reloading: true }),
      );
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved,
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      setMcpSecretEnv,
      setMcpConfig,
      setEnvConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('API_KEY'), 'supersecret-PLAINTEXT');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));

    // The refusal is loud, and the doors stay shut over a draft that still carries the
    // pre-paste leaf: saving it would write that leaf back over the server's marker.
    // Loud on both surfaces the refusal reached: the paste's own error and the section's
    // read banner over the last-good config.
    expect((await screen.findAllByText(reloading)).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Save config/ })).toBeDisabled();
    });
    expect(setMcpConfig).not.toHaveBeenCalled();
  });

  it('confirms the paste past a retriable refusal of the re-read', async () => {
    const user = userEvent.setup({ delay: null });
    const setMcpSecretEnv = vi.fn().mockResolvedValue(reload(1));
    const setMcpConfig = vi.fn().mockResolvedValue(reload(0));
    const setEnvConfig = vi.fn().mockResolvedValue(reload(0));
    // The first confirmation read hits the gate's retriable 503; the retry lands the
    // marker the server wrote.
    const getManifestPreserved = vi
      .fn()
      .mockResolvedValueOnce(withEnvBlank)
      .mockRejectedValueOnce(new ApiError('config is reloading', 503, undefined, 0))
      .mockResolvedValue(withEnvMarker);
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved,
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi
        .fn()
        .mockResolvedValueOnce({ env: {}, secret_keys: [], deployment_keys: [] })
        .mockResolvedValue({ env: {}, secret_keys: ['SECRET_1'], deployment_keys: [] }),
      setMcpSecretEnv,
      setMcpConfig,
      setEnvConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('API_KEY'), 'supersecret-PLAINTEXT');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Save config/ })).toBeEnabled();
    });

    // The key was confirmed through the retry, so removing its sole reference sweeps it.
    await user.click(screen.getByRole('button', { name: 'Remove entry 1' }));
    await user.click(screen.getByRole('button', { name: /Save config/ }));
    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({ env: { SECRET_1: '' } });
    });
  });

  it('refuses a second paste while the first is still storing', async () => {
    const user = userEvent.setup({ delay: null });
    let commitPaste = (): void => undefined;
    const setMcpSecretEnv = vi.fn().mockImplementation(
      () =>
        new Promise<ReturnType<typeof reload>>((resolve) => {
          commitPaste = () => {
            resolve(reload(1));
          };
        }),
    );
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi
        .fn()
        .mockResolvedValueOnce(withEnvBlank)
        .mockResolvedValue(withEnvMarker),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi
        .fn()
        .mockResolvedValue({ env: {}, secret_keys: ['SHARED_KEY'], deployment_keys: [] }),
      setMcpSecretEnv,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('API_KEY'), 'supersecret-PLAINTEXT');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));
    await waitFor(() => {
      expect(setMcpSecretEnv).toHaveBeenCalledTimes(1);
    });

    // A second paste while the first is storing would target a pointer the first op is
    // rewriting and strand its key: the door is shut, with the reason on the field.
    await user.type(screen.getByLabelText('API_KEY'), 'second-PLAINTEXT');
    expect(screen.getByText('Storing the previous secret')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use secret' })).toBeDisabled();

    commitPaste();
    await waitFor(() => {
      expect(setMcpSecretEnv).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps the editor (and its paste provenance) alive when a manifest refetch fails', async () => {
    const user = userEvent.setup({ delay: null });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const setMcpSecretEnv = vi.fn().mockResolvedValue(reload(1));
    const setMcpConfig = vi.fn().mockResolvedValue(reload(0));
    const setEnvConfig = vi.fn().mockResolvedValue(reload(0));
    // The load and the paste's re-read succeed; a LATER background re-read fails the way
    // the reload gate fails one (these queries do not retry).
    const getManifestPreserved = vi
      .fn()
      .mockResolvedValueOnce(withEnvBlank)
      .mockResolvedValueOnce(withEnvMarker)
      .mockRejectedValue(new ApiError('config is reloading', 503, undefined, 0));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved,
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi
        .fn()
        .mockResolvedValueOnce({ env: {}, secret_keys: [], deployment_keys: [] })
        .mockResolvedValue({ env: {}, secret_keys: ['SECRET_1'], deployment_keys: [] }),
      setMcpSecretEnv,
      setMcpConfig,
      setEnvConfig,
    };
    renderWithProviders(<McpServersSection />, { client, queryClient });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('API_KEY'), 'supersecret-PLAINTEXT');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));
    await screen.findByRole('button', { name: 'Change reference' });

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['manifest', 'preserved'] });
    });

    // The failure is loud, but the editor still stands on its last-good read.
    expect(await screen.findByText(/config is reloading/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save config/ })).toBeInTheDocument();

    // The paste's provenance survived with it, so the key it generated is still swept.
    await user.click(screen.getByRole('button', { name: 'Remove entry 1' }));
    await user.click(screen.getByRole('button', { name: /Save config/ }));
    await waitFor(() => {
      expect(setEnvConfig).toHaveBeenCalledWith({ env: { SECRET_1: '' } });
    });
  });

  it('shows a combined op refused while an MCP server is still starting as that start, not an error', async () => {
    const user = userEvent.setup({ delay: null });
    const message =
      "tool selection of 'srv' cannot be checked: the server did not list its tools: MCP server 'srv' start still in progress after 10s; it continues up to the start budget 60s";
    const setMcpSecretEnv = vi
      .fn()
      .mockRejectedValue(new ApiError(message, 503, 'mcp-server-starting'));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(withEnvBlank),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      setMcpSecretEnv,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('API_KEY'), 'plaintext');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));

    const refusal = (await screen.findByText(message)).closest('[role="alert"]');
    expect(refusal).toHaveClass('tai-warn-state');
    expect(refusal).toHaveTextContent('An MCP server is still starting');
    expect(refusal).toHaveTextContent('Nothing was changed. Try again once it has started.');
    expect(screen.queryByText('Something went wrong')).toBeNull();
  });

  const reloading = 'reloading — the server is applying a config reload; retry shortly';
  const heldUnpick = "tool selection of 'srv' cannot unpick 'srv_search' — held by:\n  hook 'h1'";
  const stillStarting =
    "tool selection of 'srv' cannot be checked: the server did not list its tools: MCP server 'srv' start still in progress after 10s";
  const notLoaded =
    "tool selection of 'srv' cannot be checked: the server did not list its tools: MCP server 'srv' is not loaded on this worker; a reload binds it";
  const leaving = 'leaving — this worker is leaving (recycle) and begins no change; retry shortly';

  it.each([
    {
      refusal: 'the reload gate (503)',
      error: new ApiError(reloading, 503, undefined, 5, { error: reloading, reloading: true }),
      shown: reloading,
    },
    {
      refusal: 'a server start in progress (503 mcp-server-starting)',
      error: new ApiError(stillStarting, 503, 'mcp-server-starting', undefined, {
        error: stillStarting,
        code: 'mcp-server-starting',
      }),
      shown: stillStarting,
    },
    {
      refusal: 'a server this worker has not loaded (503 mcp-server-not-loaded)',
      error: new ApiError(notLoaded, 503, 'mcp-server-not-loaded', undefined, {
        error: notLoaded,
        code: 'mcp-server-not-loaded',
      }),
      shown: notLoaded,
    },
    {
      refusal: 'a leaving worker (503 leaving)',
      error: new ApiError(leaving, 503, undefined, undefined, {
        error: leaving,
        leaving: 'recycle',
      }),
      shown: leaving,
    },
    {
      refusal: 'the boundary validator (400)',
      error: new ApiError('refused: dangling !ENV reference', 400),
      shown: 'refused: dangling !ENV reference',
    },
    {
      refusal: 'an access taken away while the page is open (403)',
      error: new ApiError('this role may not write the configuration', 403),
      shown: 'this role may not write the configuration',
    },
    {
      refusal: 'a held unpick (409)',
      error: new ApiError(heldUnpick, 409, undefined, undefined, {
        detail: heldUnpick,
        holders: [{ kind: 'hook', tag: 'hooks', name: 'h1', locator: {}, summary: "hook 'h1'" }],
      }),
      shown: "tool selection of 'srv' cannot unpick 'srv_search' — held by:",
    },
  ])(
    'leaves the paste and Save doors open after $refusal refuses the combined op, so a resend commits the leaf',
    async ({ error, shown }) => {
      const user = userEvent.setup({ delay: null });
      const setMcpSecretEnv = vi.fn().mockRejectedValueOnce(error).mockResolvedValue(reload(1));
      const client = {
        getMcpStatus: vi.fn().mockResolvedValue(status()),
        getManifestPreserved: vi
          .fn()
          .mockResolvedValueOnce(withEnvBlank)
          .mockResolvedValue(withEnvMarker),
        getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
        listExtensions: vi.fn().mockResolvedValue([]),
        getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
        setMcpSecretEnv,
        setMcpConfig: vi.fn().mockResolvedValue(reload(0)),
      };
      renderWithProviders(<McpServersSection />, { client });

      await screen.findByTestId('mcp-entry-0');
      await user.type(screen.getByLabelText('API_KEY'), 'plaintext');
      await user.click(screen.getByRole('button', { name: 'Use secret' }));

      // The refusal wrote nothing: the editor says what the server said, never that a stored
      // secret is unconfirmed, and both doors stay open for the resend.
      expect(await screen.findByText(shown)).toBeInTheDocument();
      expect(screen.queryByText(/could not be confirmed/)).toBeNull();
      expect(screen.getByRole('button', { name: /Save config/ })).toBeEnabled();

      await user.type(screen.getByLabelText('API_KEY'), 'plaintext');
      const useSecret = screen.getByRole('button', { name: 'Use secret' });
      expect(useSecret).toBeEnabled();
      await user.click(useSecret);

      await waitFor(() => {
        expect(setMcpSecretEnv).toHaveBeenCalledTimes(2);
      });
      expect(await screen.findByRole('button', { name: 'Change reference' })).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Save config/ })).toBeEnabled();
      });
      expect(screen.queryByText(shown)).toBeNull();
    },
  );

  it('shuts the paste and Save doors on a 503 that carries no mark of the server', async () => {
    const user = userEvent.setup({ delay: null });
    // A proxy in front of the server answers this shape when the upstream drops mid-request,
    // which can be after the server wrote.
    const setMcpSecretEnv = vi.fn().mockRejectedValue(new ApiError('Service Unavailable', 503));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(withEnvBlank),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      setMcpSecretEnv,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('API_KEY'), 'plaintext');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));

    expect(await screen.findByText('Service Unavailable')).toBeInTheDocument();
    expect(
      screen.getByText('A stored secret could not be confirmed — reload the page'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save config/ })).toBeDisabled();
    await user.type(screen.getByLabelText('API_KEY'), 'plaintext');
    expect(screen.getByRole('button', { name: 'Use secret' })).toBeDisabled();
  });

  it('leaves the doors open when a paste after a confirmed one is refused by the reload gate', async () => {
    const user = userEvent.setup({ delay: null });
    const setMcpSecretEnv = vi
      .fn()
      .mockResolvedValueOnce(reload(1))
      .mockRejectedValueOnce(
        new ApiError(reloading, 503, undefined, 5, { error: reloading, reloading: true }),
      );
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi
        .fn()
        .mockResolvedValueOnce(withEnvBlank)
        .mockResolvedValue(withEnvMarker),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      setMcpSecretEnv,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('API_KEY'), 'plaintext');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));
    await user.click(await screen.findByRole('button', { name: 'Change reference' }));
    await user.click(screen.getByRole('button', { name: 'Paste new secret' }));
    await user.type(screen.getByLabelText('API_KEY'), 'rotated');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));

    // The second op answered nothing, so the first reply must not stand for it.
    expect(await screen.findByText(reloading)).toBeInTheDocument();
    expect(screen.queryByText(/could not be confirmed/)).toBeNull();
    expect(screen.getByRole('button', { name: /Save config/ })).toBeEnabled();
    expect(setMcpSecretEnv).toHaveBeenCalledTimes(2);
  });

  it('shuts the paste and Save doors when the op fails after the server may have written', async () => {
    const user = userEvent.setup({ delay: null });
    const setMcpSecretEnv = vi
      .fn()
      .mockRejectedValue(new ApiError('the env write stands; the manifest write failed', 500));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(withEnvBlank),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      setMcpSecretEnv,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('API_KEY'), 'plaintext');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));

    expect(
      await screen.findByText('the env write stands; the manifest write failed'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('A stored secret could not be confirmed — reload the page'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save config/ })).toBeDisabled();
    await user.type(screen.getByLabelText('API_KEY'), 'plaintext');
    expect(screen.getByRole('button', { name: 'Use secret' })).toBeDisabled();
  });

  it('shows the first line and the holders of a combined op refused for a held unpick', async () => {
    const user = userEvent.setup({ delay: null });
    const setMcpSecretEnv = vi.fn().mockRejectedValue(
      new ApiError(heldUnpick, 409, undefined, undefined, {
        detail: heldUnpick,
        holders: [{ kind: 'hook', tag: 'hooks', name: 'h1', locator: {}, summary: "hook 'h1'" }],
      }),
    );
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(withEnvBlank),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      setMcpSecretEnv,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('API_KEY'), 'plaintext');
    await user.click(screen.getByRole('button', { name: 'Use secret' }));

    const firstLine = await screen.findByText(
      "tool selection of 'srv' cannot unpick 'srv_search' — held by:",
    );
    expect(firstLine.closest('[role="alert"]')).not.toHaveTextContent("hook 'h1'");
    const holders = screen.getByRole('list', {
      name: 'Holders of the tools this change would unpick',
    });
    expect(within(holders).getByText(/h1/)).toBeInTheDocument();
  });

  it('surfaces a server dangling-!ENV refusal of the manifest save loudly', async () => {
    const user = userEvent.setup({ delay: null });
    const setMcpConfig = vi
      .fn()
      .mockRejectedValue(new ApiError('manifest invalid: dangling !ENV reference to MISSING', 400));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(withEnvMarker),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi
        .fn()
        .mockResolvedValue({ env: {}, secret_keys: ['SECRET_1'], deployment_keys: [] }),
      setMcpConfig,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.click(screen.getByRole('button', { name: /Save config/ }));

    expect(
      await screen.findByText('manifest invalid: dangling !ENV reference to MISSING'),
    ).toBeInTheDocument();
  });

  it('blocks pasting a new secret while the editor has unsaved edits', async () => {
    const user = userEvent.setup({ delay: null });
    const setMcpSecretEnv = vi.fn().mockResolvedValue(reload(1));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(withEnvBlank),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      setMcpSecretEnv,
    };
    renderWithProviders(<McpServersSection />, { client });

    const entry = await screen.findByTestId('mcp-entry-0');
    // A field edit dirties the editor: the paste target index may no longer match the
    // saved manifest, so pasting a new secret is blocked until the edit is saved.
    await user.type(within(entry).getByLabelText('Title'), '-x');
    await user.type(screen.getByLabelText('API_KEY'), 'plaintext');

    const useSecret = screen.getByRole('button', { name: 'Use secret' });
    expect(useSecret).toBeDisabled();
    expect(screen.getByText('Save changes before adding a secret')).toBeInTheDocument();
    await user.click(useSecret);
    expect(setMcpSecretEnv).not.toHaveBeenCalled();
  });

  it('blocks the paste Use-secret action until the env entry has a key', async () => {
    const user = userEvent.setup({ delay: null });
    const setMcpSecretEnv = vi.fn().mockResolvedValue(reload(1));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      // A blank-key env row: pasting would emit `key_hint: ''` + pointer `mcp/0/config/env/`.
      getManifestPreserved: vi.fn().mockResolvedValue({
        mcp: [{ title: 'srv', config: { env: { '': '' } } }],
        user_tools: [],
        extension_settings: {
          extensions_modules: [],
          backend_module: null,
          tools: [],
          mcp: [],
          api_tools: {},
        },
      }),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      setMcpSecretEnv,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByTestId('mcp-entry-0');
    await user.type(screen.getByLabelText('Secret value'), 'plaintext');

    const useSecret = screen.getByRole('button', { name: 'Use secret' });
    expect(useSecret).toBeDisabled();
    expect(screen.getByText('Name this variable before adding a secret')).toBeInTheDocument();
    await user.click(useSecret);
    expect(setMcpSecretEnv).not.toHaveBeenCalled();
  });

  it('soft-degrades to paste-only when getEnvConfig rejects (the editor is not walled)', async () => {
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(withEnvBlank),
      getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockRejectedValue(new Error('env boom')),
    };
    renderWithProviders(<McpServersSection />, { client });

    // The editor still renders — an envConfig failure is a soft degrade, not a wall.
    const entry = await screen.findByTestId('mcp-entry-0');
    expect(within(entry).getByLabelText('Title')).toHaveValue('srv');
    // SecretRefField falls closed to paste-only: the password input is offered but no
    // key-reference mode toggle (key picking is unavailable).
    expect(screen.getByLabelText('API_KEY')).toHaveAttribute('type', 'password');
    expect(screen.queryByRole('button', { name: 'Reference existing key' })).toBeNull();
  });

  /** The editor over `srv` with a blank API_KEY; `serve` sets what every later read holds. */
  async function renderBlank(over: Readonly<Record<string, ReturnType<typeof vi.fn>>>) {
    const user = userEvent.setup({ delay: null });
    const read = vi.fn().mockResolvedValue(withEnvBlank);
    const setMcpConfig = vi.fn().mockImplementation((sent: unknown[]) => {
      read.mockResolvedValue({ ...withEnvBlank, mcp: structuredClone(sent) });
      return Promise.resolve(reload(0));
    });
    const setEnvConfig = vi.fn().mockResolvedValue(reload(0));
    renderWithProviders(<McpServersSection />, {
      client: {
        getMcpStatus: vi.fn().mockResolvedValue(status()),
        getManifestPreserved: read,
        getMcpConfigSchema: vi.fn().mockResolvedValue(SECRET_SCHEMA),
        listExtensions: vi.fn().mockResolvedValue([]),
        getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
        setMcpConfig,
        setEnvConfig,
        ...over,
      },
    });
    await screen.findByTestId('mcp-entry-0');
    const serve = (apiKey: string, title = 'srv'): void => {
      read.mockResolvedValue({
        ...withEnvBlank,
        mcp: [{ title, config: { env: { API_KEY: apiKey } } }],
      });
    };
    const paste = async (secret: string): Promise<void> => {
      await user.type(screen.getByLabelText('API_KEY'), secret);
      await user.click(screen.getByRole('button', { name: 'Use secret' }));
    };
    const save = (): Promise<void> =>
      user.click(screen.getByRole('button', { name: /Save config/ }));
    return { user, serve, paste, save, setMcpConfig, setEnvConfig };
  }

  it('sweeps a stored secret that another paste replaced, once', async () => {
    const { user, serve, paste, save, setEnvConfig } = await renderBlank({
      setMcpSecretEnv: vi.fn().mockResolvedValue(reload(1)),
    });
    serve('!ENV ${SECRET_1}');
    await paste('one');
    await user.click(await screen.findByRole('button', { name: 'Change reference' }));
    await user.click(screen.getByRole('button', { name: 'Paste new secret' }));
    serve('!ENV ${SECRET_2}');
    await paste('two');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Save config/ })).toBeEnabled();
    });
    await save();
    await screen.findByText(/^Saved \(/);
    expect(setEnvConfig).toHaveBeenCalledExactlyOnceWith({ env: { SECRET_1: '' } });
    await save();
    await screen.findByText(/^Saved \(/);
    expect(setEnvConfig).toHaveBeenCalledOnce();
  });

  it('sends a refused delete again with the next save, the config read again between them', async () => {
    const setEnvConfig = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('delete refused', 400))
      .mockResolvedValue(reload(0));
    const { user, serve, paste, save } = await renderBlank({
      setMcpSecretEnv: vi.fn().mockResolvedValue(reload(1)),
      setEnvConfig,
    });
    serve('!ENV ${SECRET_1}');
    await paste('one');
    await screen.findByRole('button', { name: 'Change reference' });
    await user.click(screen.getByRole('button', { name: 'Remove entry 1' }));
    await save();
    expect(await screen.findByText(/delete refused/)).toBeInTheDocument();
    refocusWindow();
    await settleReads();
    await save();
    await screen.findByText(/^Saved \(/);
    expect(setEnvConfig).toHaveBeenCalledTimes(2);
    expect(setEnvConfig).toHaveBeenLastCalledWith({ env: { SECRET_1: '' } });
  });

  const CONFLICT = /changed on the server while you had unsaved edits/;

  it('keeps a secret stored while the form is edited, beside the edits', async () => {
    const op = heldWrite();
    const { user, serve, paste, save, setMcpConfig, setEnvConfig } = await renderBlank({
      setMcpSecretEnv: op.write,
    });
    await paste('one');
    await user.type(screen.getByLabelText(/^Title/), 'X');
    serve('!ENV ${SECRET_1}');
    await op.land(reload(1));
    expect(await screen.findByRole('button', { name: 'Change reference' })).toBeInTheDocument();
    expect(screen.queryByText(CONFLICT)).toBeNull();
    await save();
    await screen.findByText(/^Saved \(/);
    expect(setMcpConfig).toHaveBeenCalledExactlyOnceWith([
      { title: 'srvX', config: { env: { API_KEY: '!ENV ${SECRET_1}' } } },
    ]);
    expect(setEnvConfig).not.toHaveBeenCalled();
  });

  it("says another's change that comes with the stored secret, keeping both the secret and the edits", async () => {
    const op = heldWrite();
    const { user, serve, paste } = await renderBlank({ setMcpSecretEnv: op.write });
    await paste('one');
    await user.type(screen.getByLabelText(/^Title/), 'X');
    serve('!ENV ${SECRET_1}', 'other');
    await op.land(reload(1));
    expect(await screen.findByText(CONFLICT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change reference' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Title/)).toHaveValue('srvX');
  });
});
