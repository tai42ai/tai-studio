import { flushResizeObservers, setElementOverflow } from '@tai42/studio-sdk/testing';
import {
  cancelDialog,
  failureWithRoll,
  heldWrite,
  reportHeading,
  ROLL_FAILURE_HEADING,
  settleReads,
} from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { assert, describe, expect, it, vi } from 'vitest';

import { McpServersSection } from './mcp-servers';
import {
  connector,
  connectorsAnswer,
  failedReport,
  fleetOk,
  MANIFEST,
  MCP_SCHEMA,
  renderWithProviders,
  status,
} from './test-utils-mcp-servers';

describe('McpServersSection — mounted + failed status', () => {
  it('lists mounted servers with their status', async () => {
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<McpServersSection />, { client });

    expect(await screen.findByText('srv')).toBeInTheDocument();
    // Every table is inside a `ScrollRegion`: a bare table on a 320 px page
    // widens the document instead of scrolling inside its own box.
    for (const table of document.querySelectorAll('table')) {
      expect(table.closest('.tai-scroll-region')).not.toBeNull();
    }
    // The hidden Actions header wears the published clip class, not a partial
    // hand-rolled copy of it that stays selectable and readable to a magnifier.
    expect(screen.getAllByText('Actions')[0]).toHaveClass('tai-visually-hidden');
    // The mounted table shows the BOUND server's tool count; failed servers live in
    // their own health section (this test leaves it empty via the harness default).
    expect(screen.getByText('2 tools')).toBeInTheDocument();
    expect(screen.queryByText('Unbound servers')).not.toBeInTheDocument();
  });

  it("shows a connector's mounted server with its tools, and its card beside the entries", async () => {
    const client = {
      getMcpStatus: vi
        .fn()
        .mockResolvedValue({ bound: { srv: ['a', 'b'], acme_files: ['a'] }, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
    };
    renderWithProviders(<McpServersSection />, { client });

    const row = (await screen.findByRole('cell', { name: 'acme_files' })).closest('tr');
    expect(row).toHaveTextContent('1 tool');
    const card = await screen.findByRole('group', { name: /^Connector Acme Files/ });
    expect(within(card).getByText('acme_files')).toBeInTheDocument();
  });

  it('points to custom connectors under its heading', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(<McpServersSection />, {
      client: {
        getMcpStatus: vi.fn().mockResolvedValue(status()),
        getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
        getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
        listExtensions: vi.fn().mockResolvedValue([]),
      },
    });
    const link = screen.getByRole('link', { name: 'custom connector' });
    expect(link.parentElement).toHaveTextContent(
      'A server for yourself or your team is a custom connector.',
    );
    await user.click(link);
    expect(navigate.mock.calls[0]?.[0]).toBe('connectors');
    await settleReads();
  });

  it('names the scrolling table apart from the section, so each region is listed once', async () => {
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<McpServersSection />, { client });

    const pane = (await screen.findByText('srv')).closest('.tai-scroll-region');
    if (!(pane instanceof HTMLElement)) throw new Error('The mounted table has no pane');
    setElementOverflow(pane, true);
    act(() => {
      flushResizeObservers();
    });
    expect(screen.getByRole('region', { name: 'MCP servers, table' })).toBe(pane);
    expect(screen.getByRole('region', { name: 'MCP servers' })).toContainElement(pane);
  });

  it('surfaces failed servers in a dedicated health section with reload + deregister', async () => {
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: { srv: ['a', 'b'] }, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(failedReport([{ title: 'bad', status: 'timeout' }])),
    };
    renderWithProviders(<McpServersSection />, { client });

    expect(await screen.findByText('Unbound servers')).toBeInTheDocument();
    // The section sits under the "MCP servers" section heading, a level below it.
    expect(screen.getByRole('heading', { level: 2, name: 'MCP servers' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Unbound servers' })).toBeInTheDocument();
    expect(screen.getByText('bad')).toBeInTheDocument();
    expect(screen.getByText('timeout')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deregister bad' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload all unbound' })).toBeInTheDocument();
  });

  it('reloads one failed server and re-reads both the failed roster and the status', async () => {
    const user = userEvent.setup();
    const reloadMcp = vi.fn().mockResolvedValue(fleetOk('reload_mcp'));
    const listFailedMcps = vi
      .fn()
      .mockResolvedValue(failedReport([{ title: 'bad', status: 'timeout' }]));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps,
      reloadMcp,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    // The failed row's Reload (not the "Reload all unbound" button).
    const rowReload = within(screen.getByText('bad').closest('tr') as HTMLElement).getByRole(
      'button',
      { name: /Reload/ },
    );
    await user.click(rowReload);

    expect(reloadMcp).toHaveBeenCalledWith('bad');
    await waitFor(() => {
      expect(listFailedMcps.mock.calls.length).toBeGreaterThan(1);
    });
    expect(client.getMcpStatus.mock.calls.length).toBeGreaterThan(1);
  });

  it('reloads the whole failed roster via Reload all unbound', async () => {
    const user = userEvent.setup();
    const reloadFailedMcps = vi.fn().mockResolvedValue(fleetOk('reload_failed_mcps'));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(failedReport([{ title: 'bad', status: 'timeout' }])),
      reloadFailedMcps,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    await user.click(screen.getByRole('button', { name: 'Reload all unbound' }));
    expect(reloadFailedMcps).toHaveBeenCalledTimes(1);
  });

  it('deregisters a failed server only after the house confirm', async () => {
    const user = userEvent.setup();
    const deregisterMcp = vi.fn().mockResolvedValue(fleetOk('deregister_mcp'));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(failedReport([{ title: 'bad', status: 'timeout' }])),
      deregisterMcp,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    await user.click(screen.getByRole('button', { name: 'Deregister bad' }));
    // The confirm is open but nothing has fired yet — a destructive detach never runs
    // on the row click alone.
    expect(deregisterMcp).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Deregister' }));
    expect(deregisterMcp).toHaveBeenCalledWith('bad');
  });

  it('names a failed deregister in the report its reply carries', async () => {
    const user = userEvent.setup();
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(failedReport([{ title: 'bad', status: 'timeout' }])),
      deregisterMcp: vi.fn().mockRejectedValue(failureWithRoll()),
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    await user.click(screen.getByRole('button', { name: 'Deregister bad' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Deregister' }));

    expect(
      await within(dialog).findByText(reportHeading(`${ROLL_FAILURE_HEADING} — deregister`)),
    ).toBeVisible();
  });

  it('surfaces a non-converged deregister as a fleet report naming the stranded worker', async () => {
    const user = userEvent.setup();
    // A partial fan-out: detached on serve-a but serve-b never finished — the tools are
    // still live there. The dialog must NOT close on a silent success; the report names
    // the stranded worker so the operator can converge it.
    const deregisterMcp = vi.fn().mockResolvedValue({
      op: 'deregister_mcp',
      reachable: true,
      local_only: false,
      results: [
        { name: 'serve-a', outcome: 'applied', payload: null, error: null, detail: null },
        { name: 'serve-b', outcome: 'timed_out', payload: null, error: null, detail: null },
      ],
      error: null,
    });
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(failedReport([{ title: 'bad', status: 'timeout' }])),
      deregisterMcp,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    await user.click(screen.getByRole('button', { name: 'Deregister bad' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Deregister' }));

    // The dialog stays OPEN on a non-converged detach so the operator sees the stranded
    // worker in context and closes explicitly.
    const openDialog = await screen.findByRole('dialog');
    // The detach broadcast is reported loudly INSIDE the dialog — a partial fan-out is
    // never swallowed, and the report lives beside the confirm it came from.
    const alert = await within(openDialog).findByRole('alert');
    expect(alert).toHaveTextContent('1 worker did not converge — deregister');
    expect(within(alert).getByText('serve-b')).toBeInTheDocument();
    // Nothing was "saved" — a detach is never a config save.
    expect(within(alert).queryByText(/Change saved/)).not.toBeInTheDocument();
    // The remediation must be to RE-RUN THE DEREGISTER, not a reload: a reload would
    // re-attach the very server being detached, converging the fleet the wrong way.
    expect(within(alert).getByText(/re-run the deregister to converge it/)).toBeInTheDocument();
    expect(within(alert).queryByText(/re-run the reload/)).not.toBeInTheDocument();

    // Explicit close: the operator dismisses the dialog, and the report goes with it.
    await cancelDialog(openDialog);
  });

  it('reports a converged deregister calmly, with no fleet-failure alert', async () => {
    const user = userEvent.setup();
    // A lone-worker (converged) detach: the report renders nothing — the surface shows
    // its own success, never a spurious fleet-failure panel.
    const deregisterMcp = vi.fn().mockResolvedValue(fleetOk('deregister_mcp'));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(failedReport([{ title: 'bad', status: 'timeout' }])),
      deregisterMcp,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    await user.click(screen.getByRole('button', { name: 'Deregister bad' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Deregister' }));

    // The detach ran…
    await waitFor(() => {
      expect(deregisterMcp).toHaveBeenCalledWith('bad');
    });
    // …and the confirm closed (the shared mutation's success clears the target).
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    // A converged fan-out raises no fleet-failure alert.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps failed servers out of the mounted table (bound only)', async () => {
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: { srv: ['a'] }, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(failedReport([{ title: 'bad', status: 'timeout' }])),
    };
    renderWithProviders(<McpServersSection />, { client });

    // The mounted table lists the bound server; the failed one appears only under the
    // health section, never mixed into the mounted rows.
    await screen.findByText('srv');
    const mounted = screen.getByText('Mounted servers').closest('div');
    assert.exists(mounted);
    expect(within(mounted).getByText('srv')).toBeInTheDocument();
    expect(within(mounted).queryByText('bad')).not.toBeInTheDocument();
    // The failed server shows up under its own health section instead.
    expect(screen.getByText('Unbound servers')).toBeInTheDocument();
    expect(screen.getByText('bad')).toBeInTheDocument();
  });

  it('reloads a server via its per-server button', async () => {
    const user = userEvent.setup();
    const reloadMcp = vi.fn().mockResolvedValue({
      op: 'reload_mcp',
      reachable: true,
      local_only: false,
      results: [{ name: 'serve-a', outcome: 'applied', payload: null, error: null, detail: null }],
      error: null,
    });
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      reloadMcp,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('srv');
    const [firstReload] = screen.getAllByRole('button', { name: /Reload/ });
    if (firstReload === undefined) throw new Error('expected a reload button');
    await user.click(firstReload);

    expect(reloadMcp).toHaveBeenCalledWith('srv');
    // The invalidation re-runs the status query.
    await waitFor(() => {
      expect(client.getMcpStatus.mock.calls.length).toBeGreaterThan(1);
    });
  });

  it('reports a non-converged reload with the reload framing, not "Change saved"', async () => {
    const user = userEvent.setup();
    const reloadMcp = vi.fn().mockResolvedValue({
      op: 'reload_mcp',
      reachable: true,
      local_only: false,
      results: [
        { name: 'serve-a', outcome: 'applied', payload: null, error: null, detail: null },
        { name: 'serve-b', outcome: 'timed_out', payload: null, error: null, detail: null },
      ],
      error: null,
    });
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      reloadMcp,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('srv');
    const [firstReload] = screen.getAllByRole('button', { name: /Reload/ });
    if (firstReload === undefined) throw new Error('expected a reload button');
    await user.click(firstReload);

    // A single-MCP reload persists nothing, so the alert must NOT claim a save.
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/1 worker did not converge/)).toBeInTheDocument();
    expect(within(alert).queryByText(/Change saved/)).not.toBeInTheDocument();
    expect(within(alert).getByText('serve-b')).toBeInTheDocument();
  });

  it('shows an empty state when no servers are mounted', async () => {
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<McpServersSection />, { client });

    expect(await screen.findByText('No MCP servers are bound')).toBeInTheDocument();
  });

  it('surfaces a status fetch failure as a loud error', async () => {
    const client = {
      getMcpStatus: vi.fn().mockRejectedValue(new Error('status boom')),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<McpServersSection />, { client });

    expect(await screen.findByText('status boom')).toBeInTheDocument();
  });

  it('surfaces a config-schema fetch failure as a loud error', async () => {
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockRejectedValue(new Error('schema boom')),
    };
    renderWithProviders(<McpServersSection />, { client });

    expect(await screen.findByText('schema boom')).toBeInTheDocument();
  });
});

/** Renders the section over `mcpStatus` and `failed`, clicks the Reload of `title`'s row
 *  and expects the reload to read the failed roster and the mounted status once each. */
async function expectOneReadOfEachViewPerReload(
  title: string,
  mcpStatus: { bound: Record<string, string[]>; failed: { title: string; status: string }[] },
  failed: ReturnType<typeof failedReport>,
): Promise<void> {
  const user = userEvent.setup();
  const getMcpStatus = vi.fn().mockResolvedValue(mcpStatus);
  const listFailedMcps = vi.fn().mockResolvedValue(failed);
  const client = {
    getMcpStatus,
    getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
    getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
    listExtensions: vi.fn().mockResolvedValue([]),
    listFailedMcps,
    reloadMcp: vi.fn().mockResolvedValue(fleetOk('reload_mcp')),
  };
  renderWithProviders(<McpServersSection />, { client });
  const row = (await screen.findByText(title)).closest('tr') as HTMLElement;
  await waitFor(() => {
    expect(listFailedMcps).toHaveBeenCalledOnce();
  });
  const failedReads = listFailedMcps.mock.calls.length;
  const statusReads = getMcpStatus.mock.calls.length;
  const reload = within(row).getByRole('button', { name: /Reload/ });

  await user.click(reload);

  await waitFor(() => {
    expect(getMcpStatus).toHaveBeenCalledTimes(statusReads + 1);
    expect(reload).not.toHaveAttribute('aria-disabled');
  });
  expect(listFailedMcps).toHaveBeenCalledTimes(failedReads + 1);
}

describe('McpServersSection — one read of each view per reload', () => {
  it("re-reads each view once on a bound row's Reload", async () => {
    await expectOneReadOfEachViewPerReload('srv', status(), failedReport([]));
  });

  it("re-reads each view once on an unbound row's Reload", async () => {
    await expectOneReadOfEachViewPerReload(
      'bad',
      { bound: {}, failed: [] },
      failedReport([{ title: 'bad', status: 'timeout' }]),
    );
  });
});

describe('McpServersSection — failed-mount detail', () => {
  it.each(['auth', 'unreachable', 'error'])(
    'shows the %s category and the status as danger badges beside the failed title',
    async (category) => {
      const client = {
        getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
        getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
        getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
        listExtensions: vi.fn().mockResolvedValue([]),
        listFailedMcps: vi
          .fn()
          .mockResolvedValue(failedReport([{ title: 'bad', status: 'unavailable', category }])),
      };
      renderWithProviders(<McpServersSection />, { client });

      await screen.findByText('Unbound servers');
      const row = screen.getByText('bad').closest('tr') as HTMLElement;
      expect(within(row).getByText(category)).toHaveAttribute('data-variant', 'danger');
      expect(within(row).getByText('unavailable')).toHaveAttribute('data-variant', 'danger');
    },
  );

  it('reads a server start still in progress as starting, in the neutral tint, keeping its remediation', async () => {
    const message =
      'MCP server slow start still in progress after 10s; it continues up to the start budget 60s; it binds once its start lists its tools';
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(
          failedReport([{ title: 'slow', status: 'unavailable', category: 'starting', message }]),
        ),
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    const row = screen.getByText('slow').closest('tr') as HTMLElement;
    expect(within(row).getByText('starting')).toHaveAttribute('data-variant', 'neutral');
    expect(within(row).getByText('unavailable')).toHaveAttribute('data-variant', 'neutral');
    expect(row.querySelector('[data-variant="danger"]')).toBeNull();
    expect(within(row).getByText(message)).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Deregister slow' })).toBeInTheDocument();
  });

  it('renders the redacted message as a muted secondary line carrying the full text in its title', async () => {
    const message = 'auth failed for the upstream host: the token the server returned was rejected';
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(
          failedReport([{ title: 'bad', status: 'unavailable', category: 'auth', message }]),
        ),
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    const line = screen.getByText(message);
    expect(line).toHaveClass('tai-muted');
    expect(line).toHaveAttribute('title', message);
    // The message has no fixed width cap; its Server cell is greedy (width:100%,
    // maxWidth:0) so the single line ellipsises at the Status edge, not a fraction of
    // the row.
    expect(line.style.maxWidth).toBe('');
    const cell = line.closest('td') as HTMLElement;
    expect(cell.style.width).toBe('100%');
    expect(cell.style.maxWidth).toBe('0px');
  });

  it('leaves the row unchanged when the server omits the category (no badge)', async () => {
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(failedReport([{ title: 'bad', status: 'unavailable' }])),
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    const row = screen.getByText('bad').closest('tr') as HTMLElement;
    for (const word of ['auth', 'unreachable', 'error']) {
      expect(within(row).queryByText(word)).not.toBeInTheDocument();
    }
    expect(row.querySelector('.tai-muted')).toBeNull();
  });

  it('renders no secondary line when the failure carries no message', async () => {
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(
          failedReport([{ title: 'bad', status: 'unavailable', category: 'error' }]),
        ),
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    const row = screen.getByText('bad').closest('tr') as HTMLElement;
    expect(within(row).getByText('error')).toBeInTheDocument();
    expect(row.querySelector('.tai-muted')).toBeNull();
  });

  it('names the reload of a bound server in its unconverged report', async () => {
    const user = userEvent.setup();
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue(status()),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      reloadMcp: vi.fn().mockResolvedValue({
        ok: true,
        op: 'mcp_reload',
        reachable: true,
        local_only: false,
        results: [
          { name: 'serve-a', outcome: 'applied', payload: null, error: null, detail: null },
          { name: 'serve-b', outcome: 'timed_out', payload: null, error: null, detail: null },
        ],
        error: null,
      }),
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('srv');
    const [firstReload] = screen.getAllByRole('button', { name: /Reload/ });
    if (firstReload === undefined) throw new Error('expected a reload button');
    await user.click(firstReload);

    expect(
      await screen.findByText(reportHeading('1 worker did not converge — reload bound server')),
    ).toBeVisible();
  });

  it('names the reload and the reload-all whose unconverged reports stack', async () => {
    const user = userEvent.setup();
    const unconverged = {
      ok: true,
      op: 'mcp_reload',
      reachable: true,
      local_only: false,
      results: [
        { name: 'serve-a', outcome: 'applied', payload: null, error: null, detail: null },
        { name: 'serve-b', outcome: 'timed_out', payload: null, error: null, detail: null },
      ],
      error: null,
    };
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(failedReport([{ title: 'bad', status: 'timeout' }])),
      reloadMcp: vi.fn().mockResolvedValue(unconverged),
      reloadFailedMcps: vi.fn().mockResolvedValue(unconverged),
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    const heading = (scope: string) => reportHeading(`1 worker did not converge — ${scope}`);
    await user.click(screen.getByRole('button', { name: 'Reload all unbound' }));
    await screen.findByText(heading('reload all unbound'));

    await user.click(screen.getByRole('button', { name: 'Reload' }));

    expect(await screen.findByText(heading('reload unbound server'))).toBeVisible();
    expect(screen.getByText(heading('reload all unbound'))).toBeVisible();
  });
});

/** The table row holding `title`. */
function rowOf(title: string): HTMLElement {
  return screen.getByText(title).closest('tr') as HTMLElement;
}

/** The alert in the row directly after `row` — the row's reload verdict — or `null`. */
function verdictAfter(row: HTMLElement): HTMLElement | null {
  const next = row.nextElementSibling as HTMLElement | null;
  return next === null ? null : within(next).queryByRole('alert');
}

/** Waits for the verdict in the row directly after `title`'s row. */
async function findVerdictAfter(title: string): Promise<HTMLElement> {
  return waitFor(() => {
    const verdict = verdictAfter(rowOf(title));
    if (verdict === null) throw new Error(`no verdict under ${title}`);
    return verdict;
  });
}

/** A reload that stays in flight until the test settles it. */
function deferredReload() {
  let resolve: (result: unknown) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise((resolveReload, rejectReload) => {
    resolve = resolveReload;
    reject = rejectReload;
  });
  return { promise, resolve, reject };
}

const UNCONVERGED_RELOAD = {
  op: 'reload_mcp',
  reachable: true,
  local_only: false,
  results: [
    { name: 'serve-a', outcome: 'applied', payload: null, error: null, detail: null },
    { name: 'serve-b', outcome: 'timed_out', payload: null, error: null, detail: null },
  ],
  error: null,
};

describe('McpServersSection — each row owns its reload', () => {
  it('keeps a bound reload in flight while another row reloads', async () => {
    const user = userEvent.setup();
    const slow = deferredReload();
    const other = deferredReload();
    const reloadMcp = vi
      .fn()
      .mockImplementation((title: string) => (title === 'srv-a' ? slow.promise : other.promise));
    const client = {
      getMcpStatus: vi
        .fn()
        .mockResolvedValue({ bound: { 'srv-a': ['a'], 'srv-b': ['b'] }, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      reloadMcp,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('srv-a');
    const reloadOf = (title: string) =>
      within(rowOf(title)).getByRole('button', { name: /Reload/ });

    await user.click(reloadOf('srv-a'));
    expect(reloadOf('srv-a')).toHaveAttribute('aria-disabled', 'true');
    expect(reloadOf('srv-a')).toHaveAccessibleName('Reloading srv-a…');

    await user.click(reloadOf('srv-b'));
    expect(reloadOf('srv-a')).toHaveAttribute('aria-disabled', 'true');
    expect(reloadOf('srv-a')).toHaveAccessibleName('Reloading srv-a…');
    expect(reloadOf('srv-b')).toHaveAttribute('aria-disabled', 'true');

    slow.reject(new Error('reload boom'));
    other.resolve(fleetOk('reload_mcp'));
    const verdict = await findVerdictAfter('srv-a');
    await waitFor(() => {
      expect(reloadOf('srv-b')).not.toHaveAttribute('aria-disabled');
    });
    expect(within(verdict).getByText('Something went wrong')).toBeInTheDocument();
    expect(within(verdict).getByText('reload boom')).toBeInTheDocument();
    expect(verdictAfter(rowOf('srv-b'))).toBeNull();
    expect(reloadMcp).toHaveBeenCalledWith('srv-a');
    expect(reloadMcp).toHaveBeenCalledWith('srv-b');
  });

  it('shows each bound reload verdict under its own row', async () => {
    const user = userEvent.setup();
    const reloadMcp = vi
      .fn()
      .mockImplementation((title: string) =>
        title === 'srv-a'
          ? Promise.resolve(UNCONVERGED_RELOAD)
          : Promise.reject(new Error('boom-b')),
      );
    const client = {
      getMcpStatus: vi
        .fn()
        .mockResolvedValue({ bound: { 'srv-a': ['a'], 'srv-b': ['b'] }, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      reloadMcp,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('srv-a');
    await user.click(within(rowOf('srv-a')).getByRole('button', { name: /Reload/ }));
    await user.click(within(rowOf('srv-b')).getByRole('button', { name: /Reload/ }));

    const verdictA = await findVerdictAfter('srv-a');
    const verdictB = await findVerdictAfter('srv-b');
    expect(within(verdictA).getByText(/1 worker did not converge/)).toBeInTheDocument();
    expect(within(verdictA).getByText('serve-b')).toBeInTheDocument();
    expect(within(verdictA).queryByText(/Change saved/)).not.toBeInTheDocument();
    expect(within(verdictA).queryByText('boom-b')).not.toBeInTheDocument();
    expect(within(verdictB).getByText('boom-b')).toBeInTheDocument();
    expect(within(verdictB).queryByText(/1 worker did not converge/)).not.toBeInTheDocument();
  });

  it('keeps an unbound reload in flight while another row reloads', async () => {
    const user = userEvent.setup();
    const slow = deferredReload();
    const other = deferredReload();
    const reloadMcp = vi
      .fn()
      .mockImplementation((title: string) => (title === 'bad-a' ? slow.promise : other.promise));
    const reloadFailedMcps = vi.fn().mockResolvedValue(fleetOk('reload_failed_mcps'));
    const client = {
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listFailedMcps: vi.fn().mockResolvedValue(
        failedReport([
          { title: 'bad-a', status: 'timeout' },
          { title: 'bad-b', status: 'timeout' },
        ]),
      ),
      reloadMcp,
      reloadFailedMcps,
    };
    renderWithProviders(<McpServersSection />, { client });

    await screen.findByText('Unbound servers');
    const reloadOf = (title: string) =>
      within(rowOf(title)).getByRole('button', { name: /Reload/ });

    await user.click(reloadOf('bad-a'));
    expect(reloadOf('bad-a')).toHaveAttribute('aria-disabled', 'true');
    expect(reloadOf('bad-a')).toHaveAccessibleName('Reloading bad-a…');

    await user.click(reloadOf('bad-b'));
    expect(reloadOf('bad-a')).toHaveAttribute('aria-disabled', 'true');
    expect(reloadOf('bad-a')).toHaveAccessibleName('Reloading bad-a…');
    expect(reloadOf('bad-b')).toHaveAttribute('aria-disabled', 'true');

    slow.reject(new Error('reload boom'));
    other.resolve(fleetOk('reload_mcp'));
    const verdict = await findVerdictAfter('bad-a');
    await waitFor(() => {
      expect(reloadOf('bad-b')).not.toHaveAttribute('aria-disabled');
    });
    expect(within(verdict).getByText('Something went wrong')).toBeInTheDocument();
    expect(within(verdict).getByText('reload boom')).toBeInTheDocument();
    expect(verdictAfter(rowOf('bad-b'))).toBeNull();
    expect(reloadMcp).toHaveBeenCalledWith('bad-a');
    expect(reloadMcp).toHaveBeenCalledWith('bad-b');
    expect(reloadFailedMcps).not.toHaveBeenCalled();
  });
});

describe('McpServersSection — a deregister that ends after its confirm was cancelled', () => {
  async function deregisterFirst(deregisterMcp: ReturnType<typeof heldWrite>['write']) {
    renderWithProviders(<McpServersSection />, {
      client: {
        getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
        getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
        getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
        listExtensions: vi.fn().mockResolvedValue([]),
        listFailedMcps: vi.fn().mockResolvedValue(
          failedReport([
            { title: 'first', status: 'timeout' },
            { title: 'second', status: 'timeout' },
          ]),
        ),
        deregisterMcp,
      },
    });
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await user.click(await screen.findByRole('button', { name: 'Deregister first' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Deregister' }),
    );
    await cancelDialog(screen.getByRole('dialog'));
    return user;
  }

  it('leaves the confirm opened since', async () => {
    const deregister = heldWrite();
    const user = await deregisterFirst(deregister.write);
    await user.click(screen.getByRole('button', { name: 'Deregister second' }));

    await deregister.land(fleetOk('deregister_mcp'));
    expect(within(screen.getByRole('dialog')).getByText('second')).toBeInTheDocument();
  });

  it('says a refusal under the table, naming the server, until the next deregister opens', async () => {
    const deregister = heldWrite();
    const user = await deregisterFirst(deregister.write);

    await deregister.refuse(new Error('the registry is locked'));
    const line = 'Could not deregister first: the registry is locked';
    expect(screen.getByText(line)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Deregister second' }));
    expect(screen.queryByText(line)).not.toBeInTheDocument();
  });

  it('reports a fleet that did not converge under the table, never in the confirm opened since', async () => {
    const deregister = heldWrite();
    const user = await deregisterFirst(deregister.write);
    await user.click(screen.getByRole('button', { name: 'Deregister second' }));

    await deregister.land({
      op: 'deregister_mcp',
      reachable: true,
      local_only: false,
      results: [
        { name: 'serve-b', outcome: 'timed_out', payload: null, error: null, detail: null },
      ],
      error: null,
    });
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument();
    await cancelDialog(screen.getByRole('dialog'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      '1 worker did not converge — deregister first',
    );
  });
});

describe('McpServersSection — a verdict whose server left its table', () => {
  /** The section over a roster and a mounted status the test moves servers between. */
  function renderMoving(
    unbound: string[],
    bound: string[],
    over: Record<string, unknown>,
  ): { readonly move: (unbound: string[], bound: string[]) => void } {
    const at = { unbound, bound };
    renderWithProviders(<McpServersSection />, {
      client: {
        getMcpStatus: vi.fn().mockImplementation(() =>
          Promise.resolve({
            bound: Object.fromEntries(at.bound.map((title) => [title, ['a']])),
            failed: [],
          }),
        ),
        listFailedMcps: vi
          .fn()
          .mockImplementation(() =>
            Promise.resolve(
              failedReport(at.unbound.map((title) => ({ title, status: 'timeout' }))),
            ),
          ),
        getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST),
        getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
        listExtensions: vi.fn().mockResolvedValue([]),
        ...over,
      },
    });
    return {
      move: (nextUnbound, nextBound) => {
        at.unbound = nextUnbound;
        at.bound = nextBound;
      },
    };
  }
  const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
  const heading = (scope: string) => reportHeading(`1 worker did not converge — ${scope}`);

  it('keeps an open deregister confirm, and the shortfall it reports, once no server is unbound', async () => {
    const deregister = heldWrite();
    const { move } = renderMoving(['bad'], [], {
      deregisterMcp: deregister.write,
    });
    await user.click(await screen.findByRole('button', { name: 'Deregister bad' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Deregister' }),
    );
    move([], []);
    await deregister.land(UNCONVERGED_RELOAD);
    const dialog = screen.getByRole('dialog', { name: 'Deregister MCP server' });
    expect(within(dialog).getByText(heading('deregister'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload all unbound' })).toBeNull();
    await cancelDialog(dialog);
    expect(screen.queryByText('Unbound servers')).toBeNull();
  });

  it('says a cancelled deregister that fell short once no server is unbound', async () => {
    const deregister = heldWrite();
    const { move } = renderMoving(['bad'], [], { deregisterMcp: deregister.write });
    await user.click(await screen.findByRole('button', { name: 'Deregister bad' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Deregister' }),
    );
    await cancelDialog(screen.getByRole('dialog'));
    move([], []);
    await deregister.land(UNCONVERGED_RELOAD);
    expect(screen.getByText(heading('deregister bad'))).toBeInTheDocument();
    expect(screen.queryByText('bad')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reload all unbound' })).toBeNull();
  });

  it('says a reload-all that did not converge once no server is unbound', async () => {
    const reloadAll = heldWrite();
    const { move } = renderMoving(['bad'], [], { reloadFailedMcps: reloadAll.write });
    await user.click(await screen.findByRole('button', { name: 'Reload all unbound' }));
    move([], ['bad']);
    await reloadAll.land(UNCONVERGED_RELOAD);
    expect(screen.getByText(heading('reload all unbound'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload all unbound' })).toBeNull();
  });

  it("says one server's reload in the table's place, naming it, once no row is left", async () => {
    const reload = heldWrite();
    const { move } = renderMoving(['bad'], [], { reloadMcp: reload.write });
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    move([], ['bad']);
    await reload.land(UNCONVERGED_RELOAD);
    expect(screen.getByText(heading('reload bad'))).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /Unbound/ })).toBeNull();

    await user.click(within(rowOf('bad')).getByRole('button', { name: 'Reload' }));
    expect(screen.queryByText(heading('reload bad'))).toBeNull();
  });

  it("says one server's reload as the table's last row, naming it, while other rows are left", async () => {
    const reload = heldWrite();
    const { move } = renderMoving([], ['first', 'second'], { reloadMcp: reload.write });
    await screen.findByText('first');
    await user.click(within(rowOf('first')).getByRole('button', { name: 'Reload' }));
    move(['first'], ['second']);
    await reload.land(UNCONVERGED_RELOAD);
    expect(
      within(rowOf('second').nextElementSibling as HTMLElement).getByText(heading('reload first')),
    ).toBeInTheDocument();
  });

  const reloadIn = async (title: string): Promise<void> => {
    const row = (await screen.findByText(title)).closest('tr') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'Reload' }));
  };
  const deregister = async (title: string): Promise<void> => {
    await user.click(screen.getByRole('button', { name: `Deregister ${title}` }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Deregister' }),
    );
  };
  const GONE = new Error('the server is gone');
  const ALL_REFUSED = 'Could not reload all unbound servers: the bus is down';

  it('says a refused reload under its row, and nothing where the row has left', async () => {
    const reload = heldWrite();
    const { move } = renderMoving(['bad', 'other'], [], {
      reloadMcp: reload.write,
      deregisterMcp: vi.fn().mockResolvedValue(fleetOk('deregister_mcp')),
    });
    await reloadIn('bad');
    move(['other'], []);
    await deregister('bad');
    await waitFor(() => {
      expect(screen.queryByText('bad')).toBeNull();
    });
    await reload.refuse(GONE);
    expect(screen.queryByText(/the server is gone/)).toBeNull();
  });

  it('drops a refused reload once a reload of all unbound servers lists its server', async () => {
    const { move } = renderMoving(['bad', 'other'], [], {
      reloadMcp: vi.fn().mockRejectedValue(GONE),
      reloadFailedMcps: vi.fn().mockResolvedValue(fleetOk('reload_failed_mcps')),
    });
    await reloadIn('bad');
    expect(await findVerdictAfter('bad')).toHaveTextContent('the server is gone');
    move(['other'], ['bad']);
    await user.click(screen.getByRole('button', { name: 'Reload all unbound' }));
    await settleReads();
    expect(screen.queryByText(/the server is gone/)).toBeNull();
  });

  it.each([
    ['converged', fleetOk('deregister_mcp')],
    ['did not converge', UNCONVERGED_RELOAD],
  ])(
    "drops a server's refused reload as its deregister lands, where it %s",
    async (_end, answer) => {
      renderMoving(['bad', 'other'], [], {
        reloadMcp: vi.fn().mockRejectedValue(GONE),
        deregisterMcp: vi.fn().mockResolvedValue(answer),
      });
      await reloadIn('bad');
      await findVerdictAfter('bad');
      await deregister('bad');
      await settleReads();
      expect(screen.queryByText(/the server is gone/)).toBeNull();
    },
  );

  /** A refused reload of all unbound servers, said under the table. */
  async function refusedReloadAll(over: Record<string, unknown> = {}) {
    const page = renderMoving(['bad'], [], {
      reloadFailedMcps: vi.fn().mockRejectedValue(new Error('the bus is down')),
      ...over,
    });
    await user.click(await screen.findByRole('button', { name: 'Reload all unbound' }));
    expect(await screen.findByText(ALL_REFUSED)).toBeInTheDocument();
    return page;
  }

  it("drops a refused reload of them all as the last server's own reload lands", async () => {
    const { move } = await refusedReloadAll({
      reloadMcp: vi.fn().mockResolvedValue(fleetOk('mcp_reload')),
    });
    move([], ['bad']);
    await reloadIn('bad');
    await waitFor(() => {
      expect(screen.queryByText('Unbound servers')).toBeNull();
    });
    expect(screen.queryByText(ALL_REFUSED)).toBeNull();
  });

  it('drops a refused reload of them all as a deregister opens', async () => {
    await refusedReloadAll();
    await user.click(screen.getByRole('button', { name: 'Deregister bad' }));
    expect(screen.queryByText(ALL_REFUSED)).toBeNull();
  });
});
