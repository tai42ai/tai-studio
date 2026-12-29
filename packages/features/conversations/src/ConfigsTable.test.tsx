/**
 * The per-target config surface's state machine and its CRUD flows — loading, the
 * loud failure, the 403/404 capability boundaries, the empty state, the rows, and
 * create / edit / delete behind the confirm — mirroring the route table's coverage.
 */
import { ApiError, type MeProjection, type TargetConversationConfig } from '@tai42/api-client';
import { refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ConfigsTable } from './ConfigsTable';
import {
  agentListing,
  fullProjection,
  makeConfig,
  PageWriteEnds,
  pickOption,
  renderWithProviders,
  scopedProjection,
  type StubApiClient,
} from './test-utils';

function renderTable(client: StubApiClient) {
  return renderWithProviders(
    <PageWriteEnds>{(ends) => <ConfigsTable line={ends.line} />}</PageWriteEnds>,
    { client },
  );
}

/** Render the table under a full (admin) projection, so its write affordances show. */
function renderCrud(client: StubApiClient) {
  return renderWithProviders(
    <PageWriteEnds>{(ends) => <ConfigsTable line={ends.line} />}</PageWriteEnds>,
    { client, projection: fullProjection() },
  );
}

describe('ConfigsTable', () => {
  it("keeps the configs over a failed re-read, said on the screen's line", async () => {
    renderTable({
      listConversationConfigs: vi
        .fn()
        .mockResolvedValueOnce({ items: [makeConfig()], total: 1 })
        .mockRejectedValue(new ApiError('configs down', 502)),
    });
    const table = await screen.findByTestId('conversation-configs-table');
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh conversations: configs down'),
    ).toBeInTheDocument();
    expect(within(table).getByText('agent: assistant')).toBeInTheDocument();
  });

  it('reads a 403 on a re-read as the capability boundary, never the line', async () => {
    renderTable({
      listConversationConfigs: vi
        .fn()
        .mockResolvedValueOnce({ items: [makeConfig()], total: 1 })
        .mockRejectedValue(new ApiError('forbidden', 403)),
    });
    await screen.findByTestId('conversation-configs-table');
    refocusWindow();
    expect(await screen.findByText('Not available to this session')).toBeInTheDocument();
    expect(screen.queryByText(/^Could not refresh/)).toBeNull();
  });

  it('shows a skeleton while the configs load', () => {
    renderTable({ listConversationConfigs: vi.fn().mockReturnValue(new Promise(() => undefined)) });
    expect(document.querySelector('.tai-skeleton')).not.toBeNull();
  });

  it('renders a config row: its target, multichannel flag and greeting', async () => {
    renderTable({
      listConversationConfigs: vi.fn().mockResolvedValue({
        items: [makeConfig({ multichannel: true, greeting_template: 'Hi {pairing_code}' })],
        total: 1,
      }),
    });
    const table = await screen.findByTestId('conversation-configs-table');
    expect(within(table).getByText('agent: assistant')).toBeInTheDocument();
    expect(within(table).getByText('On')).toBeInTheDocument();
    expect(within(table).getByText('Hi {pairing_code}')).toBeInTheDocument();
  });

  it('shows a placeholder where a config carries no greeting', async () => {
    renderTable({
      listConversationConfigs: vi
        .fn()
        .mockResolvedValue({ items: [makeConfig({ greeting_template: null })], total: 1 }),
    });
    const table = await screen.findByTestId('conversation-configs-table');
    expect(within(table).getByText('—')).toBeInTheDocument();
    expect(within(table).getByText('Off')).toBeInTheDocument();
  });

  it('explains an empty catalogue rather than a bare table', async () => {
    renderTable({ listConversationConfigs: vi.fn().mockResolvedValue({ items: [], total: 0 }) });
    expect(await screen.findByText('No per-target configs')).toBeInTheDocument();
  });

  it('raises a real failure loudly and offers a retry', async () => {
    const user = userEvent.setup();
    const list = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('backend exploded', 500))
      .mockResolvedValue({ items: [makeConfig()], total: 1 });
    renderTable({ listConversationConfigs: list });
    expect(await screen.findByRole('alert')).toHaveTextContent('backend exploded');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('conversation-configs-table')).toBeInTheDocument();
  });

  it('reads a 403 as a capability boundary, not a failure', async () => {
    renderTable({
      listConversationConfigs: vi.fn().mockRejectedValue(new ApiError('forbidden', 403)),
    });
    expect(await screen.findByText('Not available to this session')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('ConfigsTable — CRUD', () => {
  it('opens the blank create dialog and cancels it', async () => {
    const user = userEvent.setup();
    renderCrud({ listConversationConfigs: vi.fn().mockResolvedValue({ items: [], total: 0 }) });

    await user.click(await screen.findByRole('button', { name: 'Create config' }));
    expect(await screen.findByRole('combobox', { name: 'Target kind' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('combobox', { name: 'Target kind' })).not.toBeInTheDocument();
    });
  });

  it('dismisses the create dialog on Escape', async () => {
    const user = userEvent.setup();
    renderCrud({ listConversationConfigs: vi.fn().mockResolvedValue({ items: [], total: 0 }) });

    await user.click(await screen.findByRole('button', { name: 'Create config' }));
    expect(await screen.findByRole('combobox', { name: 'Target kind' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('combobox', { name: 'Target kind' })).not.toBeInTheDocument();
    });
  });

  it('dismisses the edit dialog on Escape', async () => {
    const user = userEvent.setup();
    renderCrud({
      listConversationConfigs: vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 }),
    });

    await user.click(await screen.findByRole('button', { name: 'Edit config agent:assistant' }));
    expect(await screen.findByDisplayValue('assistant')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByDisplayValue('assistant')).not.toBeInTheDocument();
    });
  });

  it('opens the edit dialog with the key pinned read-only', async () => {
    const user = userEvent.setup();
    renderCrud({
      listConversationConfigs: vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 }),
    });

    await user.click(await screen.findByRole('button', { name: 'Edit config agent:assistant' }));
    // The target name rides in as a read-only const field.
    expect(await screen.findByDisplayValue('assistant')).toBeDisabled();
  });

  it('creates a config and refreshes the list', async () => {
    const user = userEvent.setup();
    const setConversationConfig = vi.fn().mockResolvedValue({
      created: true,
      target_kind: 'agent',
      target_name: 'assistant',
      config: makeConfig(),
    });
    const list = vi.fn().mockResolvedValue({ items: [], total: 0 });
    renderCrud({
      listConversationConfigs: list,
      setConversationConfig,
      listAgents: vi.fn().mockResolvedValue(agentListing(['assistant'])),
    });

    await user.click(await screen.findByRole('button', { name: 'Create config' }));
    await pickOption(user, 'Agent', 'assistant v1');
    // The card button and the dialog's submit share a label; scope to the dialog.
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Create config' }));

    await waitFor(() => {
      expect(setConversationConfig).toHaveBeenCalled();
    });
    // The default target_kind ('agent') and the picked name reach the body.
    expect(setConversationConfig.mock.calls[0]?.[0]).toMatchObject({
      target_kind: 'agent',
      target_name: 'assistant',
      multichannel: false,
      greeting_template: null,
    });
    await waitFor(() => {
      expect(list.mock.calls.length).toBeGreaterThan(1);
    });
  });

  it('warns that a create over a target with a config replaces it, and still saves in one press', async () => {
    const user = userEvent.setup();
    const setConversationConfig = vi.fn().mockResolvedValue({});
    const list = vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 });
    renderCrud({
      listConversationConfigs: list,
      setConversationConfig,
      listAgents: vi.fn().mockResolvedValue(agentListing(['assistant', 'relay'])),
    });

    await user.click(await screen.findByRole('button', { name: 'Create config' }));
    const dialog = within(await screen.findByRole('dialog'));
    const line = 'A config for agent assistant already exists. Saving will replace it.';
    await pickOption(user, 'Agent', 'relay v1');
    expect(dialog.queryByText(line)).not.toBeInTheDocument();

    await pickOption(user, 'Agent', 'assistant v1');
    expect(dialog.getByText(line)).toHaveAttribute('role', 'status');
    // The dialog draws on the list the table holds: opening it reads nothing again.
    expect(list).toHaveBeenCalledOnce();

    await user.click(dialog.getByRole('button', { name: 'Create config' }));
    await waitFor(() => {
      expect(setConversationConfig).toHaveBeenCalledOnce();
    });
  });

  it('gives no replace warning for a config of the same name and another kind', async () => {
    const user = userEvent.setup();
    renderCrud({
      listConversationConfigs: vi
        .fn()
        .mockResolvedValue({ items: [makeConfig({ target_kind: 'tool' })], total: 1 }),
      listAgents: vi.fn().mockResolvedValue(agentListing(['assistant'])),
    });

    await user.click(await screen.findByRole('button', { name: 'Create config' }));
    await pickOption(user, 'Agent', 'assistant v1');
    expect(screen.queryByText(/Saving will replace it/)).not.toBeInTheDocument();
  });

  it('gives no replace warning on an edit', async () => {
    const user = userEvent.setup();
    renderCrud({
      listConversationConfigs: vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 }),
    });

    await user.click(await screen.findByRole('button', { name: 'Edit config agent:assistant' }));
    expect(await screen.findByDisplayValue('assistant')).toBeInTheDocument();
    expect(screen.queryByText(/Saving will replace it/)).not.toBeInTheDocument();
  });

  it('blocks a create with no target picked (no API call)', async () => {
    const user = userEvent.setup();
    const setConversationConfig = vi.fn();
    renderCrud({
      listConversationConfigs: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      setConversationConfig,
      listAgents: vi.fn().mockResolvedValue(agentListing(['assistant'])),
    });

    await user.click(await screen.findByRole('button', { name: 'Create config' }));
    await screen.findByRole('combobox', { name: 'Agent' });
    // Submit with no target picked (scope to the dialog — the card button shares the label).
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Create config' }));

    expect(await screen.findByText('A target name is required.')).toBeInTheDocument();
    expect(setConversationConfig).not.toHaveBeenCalled();
  });

  it('after a refused create, a create blocked by a blank target name shows the name error and no refusal', async () => {
    const user = userEvent.setup();
    const refusal = 'config already exists';
    const setConversationConfig = vi.fn().mockRejectedValue(new ApiError(refusal, 409));
    renderCrud({
      listConversationConfigs: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      setConversationConfig,
      listAgents: vi.fn().mockResolvedValue(agentListing(['assistant'])),
      listTools: vi.fn().mockResolvedValue(['lookup_record']),
      listToolTags: vi.fn().mockResolvedValue([]),
    });

    await user.click(await screen.findByRole('button', { name: 'Create config' }));
    await pickOption(user, 'Agent', 'assistant v1');
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Create config' }));
    expect(await dialog.findByText(refusal)).toBeInTheDocument();

    // A new target kind clears the picked name.
    await pickOption(user, 'Target kind', 'Tool');
    await user.click(dialog.getByRole('button', { name: 'Create config' }));

    expect(await dialog.findByText('A target name is required.')).toBeInTheDocument();
    expect(dialog.queryByText(refusal)).not.toBeInTheDocument();
    expect(setConversationConfig).toHaveBeenCalledOnce();
  });

  it('wears the low-emphasis (ghost) style on the row Delete, not filled danger', async () => {
    renderCrud({
      listConversationConfigs: vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 }),
    });

    // Row-level destructive actions stay low-emphasis; the danger emphasis lives in the
    // ConfirmDialog's confirm button, not on the persistent row control.
    const rowDelete = await screen.findByRole('button', {
      name: 'Delete config agent:assistant',
    });
    expect(rowDelete).toHaveClass('tai-btn-ghost');
    expect(rowDelete).not.toHaveClass('tai-btn-danger');
  });

  it('deletes a config behind the confirm and refreshes the list', async () => {
    const user = userEvent.setup();
    const deleteConversationConfig = vi
      .fn()
      .mockResolvedValue({ removed: true, target_kind: 'agent', target_name: 'assistant' });
    const list = vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 });
    renderCrud({ listConversationConfigs: list, deleteConversationConfig });

    await user.click(await screen.findByRole('button', { name: 'Delete config agent:assistant' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'Delete the config for agent: assistant? New visitors to this target get no greeting, it no longer links a participant across channels, and any state binding it holds is removed. It cannot be undone.',
    );

    await user.click(screen.getByRole('button', { name: 'Delete config' }));
    await waitFor(() => {
      expect(deleteConversationConfig).toHaveBeenCalledWith('agent', 'assistant');
    });
    await waitFor(() => {
      expect(list.mock.calls.length).toBeGreaterThan(1);
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('surfaces a delete failure loudly and keeps the confirm open', async () => {
    const user = userEvent.setup();
    const deleteConversationConfig = vi
      .fn()
      .mockRejectedValue(new ApiError('config is locked', 409));
    renderCrud({
      listConversationConfigs: vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 }),
      deleteConversationConfig,
    });

    await user.click(await screen.findByRole('button', { name: 'Delete config agent:assistant' }));
    await user.click(screen.getByRole('button', { name: 'Delete config' }));

    expect(await screen.findByText('config is locked')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete config' })).toBeInTheDocument();
  });

  it("does not leak a failed delete error into a different config's confirm", async () => {
    const user = userEvent.setup();
    const deleteConversationConfig = vi
      .fn()
      .mockRejectedValue(new ApiError('config is locked', 409));
    renderCrud({
      listConversationConfigs: vi.fn().mockResolvedValue({
        items: [
          makeConfig({ target_kind: 'agent', target_name: 'alpha' }),
          makeConfig({ target_kind: 'tool', target_name: 'beta' }),
        ],
        total: 2,
      }),
      deleteConversationConfig,
    });

    await user.click(await screen.findByRole('button', { name: 'Delete config agent:alpha' }));
    await user.click(screen.getByRole('button', { name: 'Delete config' }));
    expect(await screen.findByText('config is locked')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByText(/any state binding it holds is removed/)).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Delete config tool:beta' }));

    expect(screen.getByText(/any state binding it holds is removed/)).toBeInTheDocument();
    expect(screen.queryByText('config is locked')).not.toBeInTheDocument();
  });

  it('cancels a pending delete without calling the API', async () => {
    const user = userEvent.setup();
    const deleteConversationConfig = vi.fn();
    renderCrud({
      listConversationConfigs: vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 }),
      deleteConversationConfig,
    });

    await user.click(await screen.findByRole('button', { name: 'Delete config agent:assistant' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByText(/any state binding it holds is removed/)).not.toBeInTheDocument();
    });
    expect(deleteConversationConfig).not.toHaveBeenCalled();
  });
});

describe('ConfigsTable — write gating (projection ⊆ gate)', () => {
  it('withdraws create, edit and delete for a read-only projection', async () => {
    // A scoped, non-admin projection reaches no config write door, so every control that
    // could only 403 on submit is withdrawn — the read table itself stays visible.
    renderWithProviders(
      <PageWriteEnds>{(ends) => <ConfigsTable line={ends.line} />}</PageWriteEnds>,
      {
        client: {
          listConversationConfigs: vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 }),
        },
        projection: scopedProjection(),
      },
    );

    // The row (a read surface) renders…
    expect(await screen.findByTestId('conversation-configs-table')).toBeInTheDocument();
    expect(screen.getByText('agent: assistant')).toBeInTheDocument();
    // …but no write affordance is offered.
    expect(screen.queryByRole('button', { name: 'Create config' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Edit config agent:assistant' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delete config agent:assistant' }),
    ).not.toBeInTheDocument();
  });

  it('offers create, edit and delete for a full (admin) projection', async () => {
    // The harness defaults to a total (admin) projection.
    renderCrud({
      listConversationConfigs: vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 }),
    });

    expect(
      await screen.findByRole('button', { name: 'Edit config agent:assistant' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create config' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Delete config agent:assistant' }),
    ).toBeInTheDocument();
  });

  describe('landing on a named config', () => {
    const configs = () => ({
      listConversationConfigs: vi.fn().mockResolvedValue({
        items: [makeConfig(), makeConfig({ target_kind: 'tool', target_name: 'relay' })],
        total: 2,
      }),
    });

    it('marks the named row and no other', async () => {
      renderWithProviders(
        <PageWriteEnds>
          {(ends) => <ConfigsTable highlight="tool:relay" line={ends.line} />}
        </PageWriteEnds>,
        { client: configs() },
      );
      const cell = await screen.findByText('tool: relay');
      expect(cell.closest('tr')).toHaveAttribute('aria-current', 'true');
      expect(screen.getByText('agent: assistant').closest('tr')).not.toHaveAttribute(
        'aria-current',
      );
      expect(screen.queryByText(/^No config named/)).not.toBeInTheDocument();
    });

    it('says so when no config has that name', async () => {
      renderWithProviders(
        <PageWriteEnds>
          {(ends) => <ConfigsTable highlight="agent:gone" line={ends.line} />}
        </PageWriteEnds>,
        { client: configs() },
      );
      expect(await screen.findByText("No config named 'agent:gone'.")).toBeInTheDocument();
      expect(document.querySelector('tr[aria-current]')).toBeNull();
    });
  });
});

describe('ConfigsTable — the create grant', () => {
  const FIRST =
    "A config sets a target's first-contact greeting, whether it links a participant across channels, and its state binding.";
  const INVITATION = 'Create one for an agent or tool.';
  const CREATE_LINE = 'Creating a per-target config is outside your access.';

  function renderAs(projection: MeProjection, items: TargetConversationConfig[] = []) {
    renderWithProviders(
      <PageWriteEnds>{(ends) => <ConfigsTable line={ends.line} />}</PageWriteEnds>,
      {
        client: {
          listConversationConfigs: vi.fn().mockResolvedValue({ items, total: items.length }),
        },
        projection,
      },
    );
  }

  it('an empty table invites a caller who may create one', async () => {
    renderAs(fullProjection());
    expect(await screen.findByText('No per-target configs')).toBeInTheDocument();
    expect(await screen.findByText(`${FIRST} ${INVITATION}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create config' })).toBeInTheDocument();
    expect(screen.queryByText(CREATE_LINE)).not.toBeInTheDocument();
  });

  it('an empty table invites no caller who may not, and says why', async () => {
    renderAs(scopedProjection());
    expect(await screen.findByText(CREATE_LINE)).toBeInTheDocument();
    expect(await screen.findByText('No per-target configs')).toBeInTheDocument();
    expect(screen.getByText(FIRST)).toBeInTheDocument();
  });

  it('says creating is outside the access over a table with rows too', async () => {
    renderAs(scopedProjection(), [makeConfig()]);
    expect(await screen.findByTestId('conversation-configs-table')).toBeInTheDocument();
    expect(await screen.findByText(CREATE_LINE)).toBeInTheDocument();
  });
});
