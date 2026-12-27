/**
 * Tests for the app-tool admin card: the fenced reload/remove doors are reachable
 * only for a writer, reload POSTs the kind+name, and remove runs only behind the
 * house confirm. A stub client records each call; the capability projection gates
 * whether the card renders at all.
 */
import { cancelDialog, heldWrite, reportHeading } from '@tai42/test-support';
import { useQuery } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { toolSchemaKey } from './keys';
import { fullProjection, renderWithProviders, scopedProjection } from './test-utils';
import { ToolAdminCard } from './ToolAdminCard';

/** A broadcast one worker never confirmed. */
const unconverged = (op: string) => ({
  op,
  reachable: true,
  local_only: false,
  results: [{ name: 'serve-b', outcome: 'timed_out', payload: null, error: null, detail: null }],
  error: null,
});

const fleetOk = (op: string) => ({
  op,
  reachable: true,
  local_only: true,
  results: [{ name: 'serve-a', outcome: 'applied', payload: null, error: null, detail: null }],
  error: null,
});

describe('ToolAdminCard', () => {
  it('reloads a tool by kind + name through the fenced door', async () => {
    const user = userEvent.setup();
    const reloadTool = vi.fn().mockResolvedValue(fleetOk('reload_tool'));
    renderWithProviders(<ToolAdminCard />, {
      client: { reloadTool },
      projection: fullProjection(),
    });

    await screen.findByText('App tool administration');
    await user.type(screen.getByLabelText('Kind'), 'example_tool');
    await user.type(screen.getByLabelText('Name'), 'echo');
    await user.click(screen.getByRole('button', { name: 'Reload tool' }));

    expect(reloadTool).toHaveBeenCalledWith({ kind: 'example_tool', name: 'echo' });
  });

  it("reads the reloaded tool's schema again, once, and no other tool's", async () => {
    const user = userEvent.setup();
    const getToolSchema = vi.fn((_name: string) =>
      Promise.resolve({
        input: { type: 'object', properties: {} },
        output: null,
        description: null,
      }),
    );
    function OpenTool({ name }: { readonly name: string }): ReactNode {
      useQuery({ queryKey: toolSchemaKey(name), queryFn: () => getToolSchema(name) });
      return null;
    }
    renderWithProviders(
      <>
        <OpenTool name="echo" />
        <OpenTool name="ping" />
        <ToolAdminCard />
      </>,
      {
        client: { reloadTool: vi.fn().mockResolvedValue(fleetOk('reload_tool')) },
        projection: fullProjection(),
      },
    );
    await screen.findByText('App tool administration');
    await user.type(screen.getByLabelText('Kind'), 'example_tool');
    await user.type(screen.getByLabelText('Name'), 'echo');
    await user.click(screen.getByRole('button', { name: 'Reload tool' }));

    await screen.findByText('Reloaded');
    expect(getToolSchema.mock.calls).toEqual([['echo'], ['ping'], ['echo']]);
  });

  it('removes a tool only after the house confirm', async () => {
    const user = userEvent.setup();
    const removeTool = vi.fn().mockResolvedValue(fleetOk('remove_tool'));
    renderWithProviders(<ToolAdminCard />, {
      client: { removeTool },
      projection: fullProjection(),
    });

    await screen.findByText('App tool administration');
    await user.type(screen.getByLabelText('Kind'), 'example_tool');
    await user.type(screen.getByLabelText('Name'), 'echo');
    await user.click(screen.getByRole('button', { name: 'Remove tool' }));

    // The row click opens the confirm but fires nothing — a destructive remove never
    // runs on the button click alone.
    expect(removeTool).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remove tool' }));
    expect(removeTool).toHaveBeenCalledWith({ kind: 'example_tool', name: 'echo' });
  });

  it('advises re-running the remove, never a reload, on a non-converged remove', async () => {
    const user = userEvent.setup();
    const removeTool = vi.fn().mockResolvedValue({
      ok: true,
      op: 'remove_tool',
      reachable: true,
      local_only: false,
      results: [
        { name: 'serve-a', outcome: 'applied', payload: null, error: null, detail: null },
        { name: 'serve-b', outcome: 'timed_out', payload: null, error: null, detail: null },
      ],
      error: null,
    });
    renderWithProviders(<ToolAdminCard />, {
      client: { removeTool },
      projection: fullProjection(),
    });

    await screen.findByText('App tool administration');
    await user.type(screen.getByLabelText('Kind'), 'example_tool');
    await user.type(screen.getByLabelText('Name'), 'echo');
    await user.click(screen.getByRole('button', { name: 'Remove tool' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remove tool' }));

    // A reload would re-register the removed tool — the stranded-worker advice
    // must point back at the remove itself.
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/re-run the remove to converge it/)).toBeInTheDocument();
    expect(within(alert).queryByText(/re-run the reload/)).not.toBeInTheDocument();
  });

  it('names the reload and the remove whose unconverged reports stack', async () => {
    const user = userEvent.setup();
    const unconverged = {
      ok: true,
      reachable: true,
      local_only: false,
      results: [
        { name: 'serve-a', outcome: 'applied', payload: null, error: null, detail: null },
        { name: 'serve-b', outcome: 'timed_out', payload: null, error: null, detail: null },
      ],
      error: null,
    };
    renderWithProviders(<ToolAdminCard />, {
      client: {
        reloadTool: vi.fn().mockResolvedValue({ ...unconverged, op: 'reload_tool' }),
        removeTool: vi.fn().mockResolvedValue({ ...unconverged, op: 'remove_tool' }),
      },
      projection: fullProjection(),
    });

    await screen.findByText('App tool administration');
    await user.type(screen.getByLabelText('Kind'), 'example_tool');
    await user.type(screen.getByLabelText('Name'), 'echo');
    await user.click(screen.getByRole('button', { name: 'Reload tool' }));
    const heading = (scope: string) => reportHeading(`1 worker did not converge — ${scope}`);
    await screen.findByText(heading('reload tool echo'));

    await user.click(screen.getByRole('button', { name: 'Remove tool' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remove tool' }));

    expect(await screen.findByText(heading('remove tool echo'))).toBeVisible();
    expect(screen.getByText(heading('reload tool echo'))).toBeVisible();
  });

  it('disables both actions until kind AND name are filled', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ToolAdminCard />, {
      client: { reloadTool: vi.fn() },
      projection: fullProjection(),
    });

    await screen.findByText('App tool administration');
    expect(screen.getByRole('button', { name: 'Reload tool' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove tool' })).toBeDisabled();
    await user.type(screen.getByLabelText('Kind'), 'example_tool');
    // Only kind filled — still disabled (both identifiers are required).
    expect(screen.getByRole('button', { name: 'Reload tool' })).toBeDisabled();
    await user.type(screen.getByLabelText('Name'), 'echo');
    expect(screen.getByRole('button', { name: 'Reload tool' })).toBeEnabled();
  });

  it('is withdrawn entirely for a reader whose projection cannot reach either door', async () => {
    renderWithProviders(<ToolAdminCard />, {
      client: { reloadTool: vi.fn() },
      // A scoped (non-admin) projection with no matching route pattern.
      projection: scopedProjection(),
    });

    // The capability context reaches `ready` (getMe resolves), then the card stays
    // absent — a card whose every door can only refuse is never offered.
    await waitFor(() => {
      expect(screen.queryByText('App tool administration')).not.toBeInTheDocument();
    });
  });

  it('offers only Reload when the projection reaches the reload door but not remove', async () => {
    renderWithProviders(<ToolAdminCard />, {
      client: { reloadTool: vi.fn() },
      // Reload is reachable; Remove is a distinct door this projection cannot reach.
      projection: scopedProjection({ routes: [{ path: '/api/tools/reload', methods: ['POST'] }] }),
    });

    await screen.findByText('App tool administration');
    expect(screen.getByRole('button', { name: 'Reload tool' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove tool' })).not.toBeInTheDocument();
  });

  it('offers only Remove when the projection reaches the remove door but not reload', async () => {
    renderWithProviders(<ToolAdminCard />, {
      client: { removeTool: vi.fn() },
      // Remove is reachable on its OWN route; Reload is not — the card offers Remove alone.
      projection: scopedProjection({ routes: [{ path: '/api/tools/remove', methods: ['POST'] }] }),
    });

    await screen.findByText('App tool administration');
    expect(screen.getByRole('button', { name: 'Remove tool' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload tool' })).not.toBeInTheDocument();
  });
});

describe('ToolAdminCard — a remove that ends after its confirm was cancelled', () => {
  async function removeEcho(removeTool: ReturnType<typeof heldWrite>['write']) {
    renderWithProviders(<ToolAdminCard />, {
      client: { removeTool },
      projection: fullProjection(),
    });
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await screen.findByText('App tool administration');
    await user.type(screen.getByLabelText('Kind'), 'example_tool');
    await user.type(screen.getByLabelText('Name'), 'echo');
    await user.click(screen.getByRole('button', { name: 'Remove tool' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove tool' }),
    );
    await cancelDialog(screen.getByRole('dialog'));
    return user;
  }

  it('leaves the confirm opened since', async () => {
    const remove = heldWrite();
    const user = await removeEcho(remove.write);
    await user.click(screen.getByRole('button', { name: 'Remove tool' }));

    await remove.land(fleetOk('remove_tool'));
    expect(screen.getByRole('dialog', { name: 'Remove app tool' })).toBeInTheDocument();
  });

  it('says a refusal on the card, naming the tool, until the next remove opens', async () => {
    const remove = heldWrite();
    const user = await removeEcho(remove.write);
    await user.type(screen.getByLabelText('Name'), '-two');

    await remove.refuse(new Error('unknown kind'));
    const line = 'Could not remove tool echo: unknown kind';
    expect(screen.getByText(line)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove tool' }));
    expect(screen.queryByText(line)).not.toBeInTheDocument();
  });

  /** Cancel `echo`'s remove while it runs, then send `echo-two`'s. */
  async function removeBoth() {
    const echo = heldWrite();
    const two = heldWrite();
    const user = await removeEcho(
      vi.fn((tool: unknown) =>
        (tool as { name: string }).name === 'echo' ? echo.write() : two.write(),
      ),
    );
    await user.type(screen.getByLabelText('Name'), '-two');
    await user.click(screen.getByRole('button', { name: 'Remove tool' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove tool' }),
    );
    return { echo, two };
  }

  it('keeps a refusal where a later remove lands', async () => {
    const { echo, two } = await removeBoth();
    await echo.refuse(new Error('unknown kind'));
    await two.land(fleetOk('remove_tool'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Could not remove tool echo: unknown kind')).toBeInTheDocument();
  });

  it('keeps the report of a remove that did not converge where a later one converges, naming its tool', async () => {
    const { echo, two } = await removeBoth();
    await echo.land(unconverged('remove_tool'));
    await two.land(fleetOk('remove_tool'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByText(reportHeading('1 worker did not converge — remove tool echo')),
    ).toBeInTheDocument();
  });
});

describe('ToolAdminCard — a reload names the tool it was sent for', () => {
  async function reloadEcho() {
    const reload = heldWrite();
    renderWithProviders(<ToolAdminCard />, {
      client: { reloadTool: reload.write },
      projection: fullProjection(),
    });
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    await user.type(await screen.findByLabelText('Kind'), 'example_tool');
    await user.type(screen.getByLabelText('Name'), 'echo');
    await user.click(screen.getByRole('button', { name: 'Reload tool' }));
    await user.type(screen.getByLabelText('Name'), '-two');
    return reload;
  }

  it('in its refusal', async () => {
    const reload = await reloadEcho();
    await reload.refuse(new Error('unknown kind'));
    expect(screen.getByText('Could not reload tool echo: unknown kind')).toBeInTheDocument();
  });

  it('in its report', async () => {
    const reload = await reloadEcho();
    await reload.land(unconverged('reload_tool'));
    expect(
      screen.getByText(reportHeading('1 worker did not converge — reload tool echo')),
    ).toBeInTheDocument();
  });
});
