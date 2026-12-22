import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { McpServersSection } from './mcp-servers';
import {
  failedReport,
  MANIFEST_CONFIGURED,
  MCP_SCHEMA,
  renderWithProviders,
  scopedProjection,
} from './test-utils-mcp-servers';

describe('McpServersSection — write gating (projection ⊆ gate)', () => {
  function gatingClient() {
    return {
      // One bound server, so the mounted table's own (gated) Reload is exercised
      // alongside the failed section's controls.
      getMcpStatus: vi.fn().mockResolvedValue({ bound: { steady: ['a_tool'] }, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue(MANIFEST_CONFIGURED),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      getEnvConfig: vi.fn().mockResolvedValue({ env: {}, secret_keys: [], deployment_keys: [] }),
      listFailedMcps: vi
        .fn()
        .mockResolvedValue(failedReport([{ title: 'bad', status: 'timeout' }])),
    };
  }

  it('withdraws every write affordance for a read-only projection', async () => {
    // A scoped, non-admin projection carrying no reachable write routes: every write
    // door reads false, so no control that can only 403 on submit is offered.
    renderWithProviders(<McpServersSection />, {
      client: gatingClient(),
      projection: scopedProjection(),
    });

    // The unbound-server section still renders (a reader may SEE what is not bound)…
    await screen.findByText('Unbound servers');
    expect(screen.getByText('bad')).toBeInTheDocument();
    // …the mounted table lists the bound server without its Reload…
    expect(await screen.findByText('steady')).toBeInTheDocument();
    // …but its remediation doors are all withdrawn.
    expect(screen.queryByRole('button', { name: 'Reload all unbound' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deregister bad' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reload/ })).not.toBeInTheDocument();
    // The config editor renders read-only — its Save door is withdrawn.
    await screen.findByTestId('mcp-entry-0');
    expect(screen.queryByRole('button', { name: /Save config/ })).not.toBeInTheDocument();
    expect(screen.getByText('Saving this config is outside your access.')).toBeInTheDocument();
  });

  it('offers every write affordance for a full (admin) projection', async () => {
    // The harness defaults to a total (admin) projection.
    renderWithProviders(<McpServersSection />, { client: gatingClient() });

    await screen.findByText('Unbound servers');
    expect(screen.getByRole('button', { name: 'Reload all unbound' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deregister bad' })).toBeInTheDocument();
    expect(await screen.findByTestId('mcp-entry-0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save config/ })).toBeInTheDocument();
  });

  const SAVE_LINE = 'Saving this config is outside your access.';
  const UNBOUND = 'Servers still starting or that fail to bind appear under Unbound servers.';
  const ADD_AND_SAVE = 'Add a server, fill in its details, then save.';

  function emptyClient() {
    return {
      ...gatingClient(),
      getMcpStatus: vi.fn().mockResolvedValue({ bound: {}, failed: [] }),
      getManifestPreserved: vi.fn().mockResolvedValue({ ...MANIFEST_CONFIGURED, mcp: [] }),
    };
  }

  it('an empty config invites a caller who may save it to add a server', async () => {
    renderWithProviders(<McpServersSection />, { client: emptyClient() });
    expect(await screen.findByText('No MCP servers are bound')).toBeInTheDocument();
    expect(
      screen.getByText(`Add a server in the config below, then save. ${UNBOUND}`),
    ).toBeInTheDocument();
    expect(await screen.findByText('No MCP servers configured')).toBeInTheDocument();
    expect(screen.getByText(ADD_AND_SAVE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save config' })).toBeInTheDocument();
    expect(screen.queryByText(SAVE_LINE)).not.toBeInTheDocument();
  });

  it('an empty config invites no caller who may not save it, and says why', async () => {
    renderWithProviders(<McpServersSection />, {
      client: emptyClient(),
      projection: scopedProjection(),
    });
    expect(await screen.findByText('No MCP servers are bound')).toBeInTheDocument();
    expect(screen.getByText(UNBOUND)).toBeInTheDocument();
    expect(await screen.findByText('No MCP servers configured')).toBeInTheDocument();
    expect(screen.queryByText(ADD_AND_SAVE)).not.toBeInTheDocument();
    expect(screen.getByText(SAVE_LINE)).toBeInTheDocument();
  });
});
