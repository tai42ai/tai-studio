/**
 * State-binding behaviour of the conversation-config dialog: the shared binding
 * section for both target kinds, the edit path's prefill from the stored binding,
 * and the binding the upsert body carries — the edited one, or `null` once cleared.
 * Driven on the dialog directly.
 */
import type { StateBinding } from '@tai42/api-client';
import { refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ConfigFormDialog } from './ConfigFormDialog';
import {
  agentListing,
  makeConfig,
  openSelect,
  pickOption,
  renderWithProviders,
  type StubApiClient,
} from './test-utils';

// The dialog mounts the radix dialog, the schema form and the binding editor in one
// pass — correct but heavy, so CI contention alone can exceed the default test
// budget. The ceiling bounds runner slowness, never the assertions.
const SUBMIT_FLOW_TIMEOUT_MS = 15_000;

const storedBinding: StateBinding = {
  states: [
    {
      state: 'counters',
      templates: [],
      subject_expr: { content: '.thread_id' },
      scope_expr: null,
      input_injections: [],
      updates: [],
    },
  ],
};

/** The target pickers' and binding section's catalog doors, plus the upsert spy. */
function bindingClient(overrides: StubApiClient = {}): StubApiClient {
  return {
    listAgents: vi.fn().mockResolvedValue(agentListing(['assistant'])),
    listTools: vi.fn().mockResolvedValue(['lookup_record', 'lookup_account']),
    listToolTags: vi.fn().mockResolvedValue([]),
    listStates: vi.fn().mockResolvedValue([{ name: 'counters' }, { name: 'tally' }]),
    listStateTemplates: vi.fn().mockResolvedValue([]),
    getStorageInfo: vi.fn().mockResolvedValue({ present: false }),
    listPresets: vi.fn().mockResolvedValue([]),
    getToolSchema: vi.fn().mockResolvedValue({ input: {}, output: null, description: null }),
    setConversationConfig: vi.fn().mockResolvedValue({}),
    ...overrides,
  };
}

/** The body the dialog's single upsert sent. */
function sentBody(spy: StubApiClient['setConversationConfig']): { state_binding?: unknown } {
  const mock = spy as ReturnType<typeof vi.fn>;
  return mock.mock.calls[0]?.[0] as { state_binding?: unknown };
}

describe('ConfigFormDialog — state binding section', () => {
  it('shows the binding section for an agent target on create', async () => {
    renderWithProviders(<ConfigFormDialog onClose={vi.fn()} onFailed={vi.fn()} />, {
      client: bindingClient(),
    });
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByRole('button', { name: 'Bind state (optional)' })).toBeInTheDocument();
  });

  it('shows the binding section for a tool target on edit', async () => {
    renderWithProviders(
      <ConfigFormDialog
        initial={makeConfig({ target_kind: 'tool', target_name: 'lookup' })}
        onClose={vi.fn()}
        onFailed={vi.fn()}
      />,
      { client: bindingClient() },
    );
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByRole('button', { name: 'Bind state (optional)' })).toBeInTheDocument();
  });

  it('prefills the editor from the stored binding on edit', async () => {
    renderWithProviders(
      <ConfigFormDialog
        initial={makeConfig({ state_binding: storedBinding })}
        onClose={vi.fn()}
        onFailed={vi.fn()}
      />,
      { client: bindingClient() },
    );
    const dialog = within(await screen.findByRole('dialog'));
    // A stored binding opens the disclosure and shows its attached state.
    expect(dialog.getByRole('button', { name: 'Bind state (optional)' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(
      await dialog.findByRole('button', { name: 'Remove state counters' }),
    ).toBeInTheDocument();
  });
});

describe('ConfigFormDialog — state binding on the wire', () => {
  it(
    "re-reads a bound state's attachments once the save lands",
    async () => {
      const user = userEvent.setup({ delay: null });
      const client = bindingClient({ listStateAttachments: vi.fn().mockResolvedValue([]) });
      renderWithProviders(
        <ConfigFormDialog
          initial={makeConfig({ state_binding: storedBinding })}
          onClose={vi.fn()}
          onFailed={vi.fn()}
        />,
        { client },
      );
      const dialog = within(await screen.findByRole('dialog'));
      await dialog.findByRole('button', { name: 'Remove state counters' });
      await waitFor(() => {
        expect(client.listStateAttachments).toHaveBeenCalledTimes(1);
      });
      await user.click(dialog.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => {
        expect(client.listStateAttachments).toHaveBeenCalledTimes(2);
      });
      expect(client.listStateAttachments).toHaveBeenLastCalledWith('counters', expect.anything());
    },
    SUBMIT_FLOW_TIMEOUT_MS,
  );

  it(
    'keeps the stored binding when the edit leaves it untouched',
    async () => {
      const user = userEvent.setup({ delay: null });
      const client = bindingClient();
      renderWithProviders(
        <ConfigFormDialog
          initial={makeConfig({ state_binding: storedBinding })}
          onClose={vi.fn()}
          onFailed={vi.fn()}
        />,
        { client },
      );
      const dialog = within(await screen.findByRole('dialog'));
      await dialog.findByRole('button', { name: 'Remove state counters' });
      await user.click(dialog.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => {
        expect(client.setConversationConfig).toHaveBeenCalled();
      });
      expect(sentBody(client.setConversationConfig).state_binding).toEqual(storedBinding);
    },
    SUBMIT_FLOW_TIMEOUT_MS,
  );

  it(
    'sends the edited binding in the upsert body',
    async () => {
      const user = userEvent.setup({ delay: null });
      const client = bindingClient();
      renderWithProviders(
        <ConfigFormDialog
          initial={makeConfig({ state_binding: storedBinding })}
          onClose={vi.fn()}
          onFailed={vi.fn()}
        />,
        { client },
      );
      const dialog = within(await screen.findByRole('dialog'));
      await dialog.findByRole('button', { name: 'Remove state counters' });

      await user.click(dialog.getByRole('button', { name: 'Attach a state' }));
      const stateSelects = dialog.getAllByRole('combobox', { name: 'State' });
      const added = stateSelects[stateSelects.length - 1];
      if (added === undefined) throw new Error('the attached state has no State picker');
      await user.click(added);
      await user.click(await screen.findByRole('option', { name: 'tally' }));

      await user.click(dialog.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => {
        expect(client.setConversationConfig).toHaveBeenCalled();
      });
      const binding = sentBody(client.setConversationConfig).state_binding as StateBinding;
      expect(binding.states.map((attach) => attach.state)).toEqual(['counters', 'tally']);
    },
    SUBMIT_FLOW_TIMEOUT_MS,
  );

  it(
    'sends null once the binding is cleared',
    async () => {
      const user = userEvent.setup({ delay: null });
      const client = bindingClient();
      renderWithProviders(
        <ConfigFormDialog
          initial={makeConfig({ state_binding: storedBinding })}
          onClose={vi.fn()}
          onFailed={vi.fn()}
        />,
        { client },
      );
      const dialog = within(await screen.findByRole('dialog'));
      await user.click(await dialog.findByRole('button', { name: 'Remove state counters' }));
      expect(dialog.getByText('No state bound')).toBeInTheDocument();

      await user.click(dialog.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => {
        expect(client.setConversationConfig).toHaveBeenCalled();
      });
      expect(sentBody(client.setConversationConfig).state_binding).toBeNull();
    },
    SUBMIT_FLOW_TIMEOUT_MS,
  );
});

describe('ConfigFormDialog — state binding field sources', () => {
  it("reads a tool target's schema for the binding pickers, and none for an agent", async () => {
    const toolClient = bindingClient();
    const { unmount } = renderWithProviders(
      <ConfigFormDialog
        initial={makeConfig({ target_kind: 'tool', target_name: 'lookup' })}
        onClose={vi.fn()}
        onFailed={vi.fn()}
      />,
      { client: toolClient },
    );
    await waitFor(() => {
      expect(toolClient.getToolSchema).toHaveBeenCalledWith('lookup', expect.anything());
    });
    unmount();

    const agentClient = bindingClient();
    renderWithProviders(
      <ConfigFormDialog initial={makeConfig()} onClose={vi.fn()} onFailed={vi.fn()} />,
      {
        client: agentClient,
      },
    );
    await screen.findByRole('dialog');
    expect(agentClient.getToolSchema).not.toHaveBeenCalled();
  });
});

describe('ConfigFormDialog — state binding catalogs and inheritance', () => {
  it('lists the stored templates once a storage backend is present', async () => {
    const listTemplates = vi.fn().mockResolvedValue([]);
    renderWithProviders(<ConfigFormDialog onClose={vi.fn()} onFailed={vi.fn()} />, {
      client: bindingClient({
        getStorageInfo: vi.fn().mockResolvedValue({ present: true }),
        listTemplates,
      }),
    });
    await waitFor(() => {
      expect(listTemplates).toHaveBeenCalled();
    });
  });

  it("warns where the binding overrides a preset target's own binding", async () => {
    renderWithProviders(
      <ConfigFormDialog
        initial={makeConfig({
          target_kind: 'tool',
          target_name: 'tally-preset',
          state_binding: storedBinding,
        })}
        onClose={vi.fn()}
        onFailed={vi.fn()}
      />,
      {
        client: bindingClient({
          listPresets: vi.fn().mockResolvedValue([{ name: 'tally-preset' }]),
          listPresetVersions: vi.fn().mockResolvedValue([
            {
              version: 1,
              is_current: false,
              tags: [],
              created_at: '',
              body: { state_binding: null },
            },
            {
              version: 2,
              is_current: true,
              tags: [],
              created_at: '',
              body: { state_binding: storedBinding },
            },
          ]),
        }),
      },
    );
    expect(await screen.findByText('Overrides the preset’s subject')).toBeInTheDocument();
  });

  it("keeps the edited binding over a failed re-read of its states, said on the dialog's line", async () => {
    const listStates = vi
      .fn()
      .mockResolvedValueOnce([{ name: 'counters' }, { name: 'tally' }])
      .mockRejectedValue(new Error('states down'));
    renderWithProviders(
      <ConfigFormDialog
        initial={makeConfig({ state_binding: storedBinding })}
        onClose={vi.fn()}
        onFailed={vi.fn()}
      />,
      { client: bindingClient({ listStates }) },
    );
    const dialog = within(await screen.findByRole('dialog'));
    await waitFor(() => {
      expect(listStates).toHaveBeenCalledTimes(1);
    });
    refocusWindow();
    expect(await dialog.findByText('Could not refresh this form: states down')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Bind state (optional)' })).toBeInTheDocument();
  });
});

describe('ConfigFormDialog — target picked on create', () => {
  it("says a failed re-read of the tool descriptions on the dialog's line", async () => {
    const user = userEvent.setup({ delay: null });
    const listToolTags = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockRejectedValue(new Error('tags down'));
    renderWithProviders(<ConfigFormDialog onClose={vi.fn()} onFailed={vi.fn()} />, {
      client: bindingClient({ listToolTags }),
    });
    const dialog = within(await screen.findByRole('dialog'));
    await pickOption(user, 'Target kind', 'Tool');
    await waitFor(() => {
      expect(listToolTags).toHaveBeenCalledTimes(1);
    });
    refocusWindow();
    expect(await dialog.findByText('Could not refresh this form: tags down')).toBeInTheDocument();
  });

  it(
    "reads no tool schema while the tool is searched, and the chosen tool's once picked",
    async () => {
      const user = userEvent.setup({ delay: null });
      const client = bindingClient();
      renderWithProviders(<ConfigFormDialog onClose={vi.fn()} onFailed={vi.fn()} />, { client });
      const dialog = within(await screen.findByRole('dialog'));
      await user.click(dialog.getByRole('button', { name: 'Bind state (optional)' }));

      await pickOption(user, 'Target kind', 'Tool');
      await openSelect(user, 'Tool');
      await user.type(screen.getByRole('combobox', { name: 'Search tools' }), 'lookup_r');
      expect(client.getToolSchema).not.toHaveBeenCalled();

      await user.click(screen.getByRole('option', { name: 'lookup_record' }));
      await waitFor(() => {
        expect(client.getToolSchema).toHaveBeenCalledWith('lookup_record', expect.anything());
      });
      expect(client.getToolSchema).toHaveBeenCalledTimes(1);
      expect(dialog.queryByText("Couldn't load the tool's fields.")).not.toBeInTheDocument();
    },
    SUBMIT_FLOW_TIMEOUT_MS,
  );

  it('offers no retry choice for a tool target: a config calls no tool', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<ConfigFormDialog onClose={vi.fn()} onFailed={vi.fn()} />, {
      client: bindingClient(),
    });
    await pickOption(user, 'Target kind', 'Tool');
    expect(screen.getByRole('combobox', { name: 'Tool' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Try again if the tool fails' })).toBeNull();
  });

  it('clears the chosen name when the target kind changes', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<ConfigFormDialog onClose={vi.fn()} onFailed={vi.fn()} />, {
      client: bindingClient(),
    });
    await screen.findByRole('dialog');

    await pickOption(user, 'Target kind', 'Tool');
    await pickOption(user, 'Tool', 'lookup_record');
    await pickOption(user, 'Target kind', 'Agent');
    expect(screen.getByRole('combobox', { name: 'Agent' })).not.toHaveTextContent('lookup_record');
  });
});

describe('ConfigFormDialog — when a bound update applies', () => {
  it('offers the Applies choice with no turn line: a conversation turn has a reply outcome', async () => {
    const binding: StateBinding = {
      states: [
        {
          state: 'counters',
          templates: [],
          subject_expr: { content: '.thread_id' },
          scope_expr: null,
          input_injections: [],
          updates: [{ template_jq: 'settle', jq: null, adapter: null, op_id: null, on: 'outcome' }],
        },
      ],
    };
    renderWithProviders(
      <ConfigFormDialog
        initial={makeConfig({ state_binding: binding })}
        onClose={vi.fn()}
        onFailed={vi.fn()}
      />,
      { client: bindingClient() },
    );
    const dialog = within(await screen.findByRole('dialog'));
    expect(await dialog.findByTestId('update-row-0')).toBeInTheDocument();
    expect(dialog.getByRole('combobox', { name: 'Applies' })).toBeInTheDocument();
    expect(
      dialog.queryByText(
        "Applies only when this run is part of a conversation turn, or a conversation turn resumes it. Otherwise the run fails and none of this binding's updates apply.",
      ),
    ).not.toBeInTheDocument();
  });
});
