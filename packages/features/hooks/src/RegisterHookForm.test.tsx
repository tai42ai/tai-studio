/**
 * Behavioural tests for {@link RegisterHookForm} across its create and edit modes:
 * the inline replace (overwrite) notice when a typed name hits an existing hook,
 * prefill and id-gate preservation on save, the inline charset-400 surface, the
 * edit-dialog Cancel/close contract, and the honest "list unavailable" fallback.
 */
import { ApiError } from '@tai42/api-client';
import { StaticToolDisplayNamesProvider } from '@tai42/studio-sdk/testing';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RegisterHookForm } from './RegisterHookForm';
import {
  accountSessionProjection,
  apiKey,
  clickWhenInteractable,
  gateOffProjection,
  hook,
  keySessionProjection,
  openSelect,
  pickTool,
  renderWithProviders,
  type StubApiClient,
} from './test-utils';

/** Open the execution-key Select and pick the seeded svc-events key. */
async function pickExecutionKey(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await openSelect(user, 'Runs as');
  await user.click(await screen.findByRole('option', { name: /svc-events/ }));
}

describe('RegisterHookForm — overwrite notice (create)', () => {
  it('warns that a register replaces an existing hook once the typed name collides', async () => {
    const user = userEvent.setup({ delay: null });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [hook({ name: 'notify-event' })], total: 1 }),
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    // The list must load before overwrite detection is live.
    await waitFor(() => {
      expect(client.listHooks).toHaveBeenCalled();
    });
    expect(screen.queryByText(/current registration is overwritten/)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Name'), 'notify-event');
    expect(await screen.findByText(/current registration is overwritten/)).toHaveTextContent(
      'Replaces the existing hook notify-event — its current registration is overwritten.',
    );

    // A fresh name that hits no existing hook clears the notice.
    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'brand-new');
    await waitFor(() =>
      expect(screen.queryByText(/current registration is overwritten/)).not.toBeInTheDocument(),
    );
  });

  it('says nothing of an overwrite in Edit when the hooks list cannot load: the name is fixed', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockRejectedValue(new Error('list boom')),
      listToolTags: vi.fn().mockRejectedValue(new Error('tags boom')),
    };
    renderWithProviders(<RegisterHookForm initial={hook({ name: 'notify-event' })} />, {
      client,
      projection: accountSessionProjection(),
    });

    // The other read's notice shows, so the notices are drawn and the list has failed too.
    expect(await screen.findByText(/Could not load tool descriptions/)).toBeInTheDocument();
    await waitFor(() => {
      expect(client.listHooks).toHaveBeenCalled();
    });
    expect(screen.queryByText(/Could not load existing hooks/)).not.toBeInTheDocument();
  });

  it('still allows a register when the hooks list cannot load, with a loud fallback', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'greet' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockRejectedValue(new Error('list boom')),
      registerHook,
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    expect(await screen.findByText(/Overwrite detection is/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Name'), 'greet');
    await user.type(screen.getByLabelText('Topic'), 'events.created');
    await pickTool(user, 'notify');
    await pickExecutionKey(user);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
  });

  it('attaches a subject built from the optional Subject group, its target searched', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'greet' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      listConversationRoutes: vi.fn().mockResolvedValue({
        items: [
          { target_kind: 'agent', target_name: 'assistant' },
          { target_kind: 'tool', target_name: 'relay' },
        ],
        total: 2,
      }),
      registerHook,
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    await user.type(await screen.findByLabelText('Name'), 'greet');
    await user.type(screen.getByLabelText('Topic'), 'events.created');
    await pickTool(user, 'notify');
    await pickExecutionKey(user);

    // Expand the Subject group and fill it.
    await user.click(screen.getByText('Subject (optional)'));
    await user.click(await screen.findByRole('combobox', { name: 'Target' }));
    await user.type(screen.getByRole('combobox', { name: 'Search targets' }), 'ASSIST');
    expect(screen.queryByRole('option', { name: 'tool · relay' })).toBeNull();
    await user.click(screen.getByRole('option', { name: 'agent · assistant' }));
    await user.type(screen.getByLabelText('Subject kind'), 'person');
    await user.type(screen.getByRole('textbox', { name: 'Key expression' }), '.actor.id');

    await user.click(screen.getByRole('button', { name: 'Register' }));
    await waitFor(() => {
      expect(registerHook).toHaveBeenCalled();
    });
    expect(registerHook.mock.calls[0]?.[0]).toMatchObject({
      subject: {
        target_kind: 'agent',
        target_name: 'assistant',
        kind: 'person',
        key_expr: { content: '.actor.id' },
      },
    });
  });
});

describe('RegisterHookForm — the subject targets read', () => {
  it("says a failed opening read with the server's text, and reads it again on Retry", async () => {
    const user = userEvent.setup({ delay: null });
    const listConversationRoutes = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('routes are unreadable', 502))
      .mockResolvedValue({ items: [{ target_kind: 'agent', target_name: 'assistant' }], total: 1 });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      listConversationRoutes,
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    await user.click(await screen.findByText('Subject (optional)'));
    expect(await screen.findByText('routes are unreadable')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await user.click(await screen.findByRole('combobox', { name: 'Target' }));
    expect(await screen.findByRole('option', { name: 'agent · assistant' })).toBeInTheDocument();
  });
});

describe("RegisterHookForm — the hooked tool's own binding", () => {
  it('says a failed presets read on the binding editor, and reads it again on Retry', async () => {
    const user = userEvent.setup({ delay: null });
    const listPresets = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('presets are unreadable', 502))
      .mockResolvedValue([]);
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      listStates: vi.fn().mockResolvedValue([]),
      listStateTemplates: vi.fn().mockResolvedValue([]),
      listPresets,
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    // The target's own binding is read once a tool is chosen.
    await pickTool(user, 'notify');
    await user.click(await screen.findByRole('button', { name: 'Bind state (optional)' }));
    const failure = "Could not read the target's own state binding: presets are unreadable";
    expect(await screen.findByText(failure)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.queryByText(failure)).toBeNull();
    });
    expect(listPresets).toHaveBeenCalledTimes(2);
  });
});

describe('RegisterHookForm — tool picker', () => {
  it('offers the registered tools by display name and registers the raw name', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'greet' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(
      <StaticToolDisplayNamesProvider names={{ notify: 'Send Notice' }}>
        <RegisterHookForm />
      </StaticToolDisplayNamesProvider>,
      { client, projection: accountSessionProjection() },
    );

    await user.type(await screen.findByLabelText('Name'), 'greet');
    await user.type(screen.getByLabelText('Topic'), 'events.created');
    await user.click(await screen.findByRole('combobox', { name: 'Tool' }));
    await user.type(screen.getByRole('combobox', { name: 'Search tools' }), 'notice');
    await user.click(screen.getByRole('option', { name: 'Send Notice (notify)' }));
    await pickExecutionKey(user);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledWith(
        expect.objectContaining({ target_kind: 'tool', target_name: 'notify' }),
      );
    });
  });

  it('finds a tool by a word of its declared description', async () => {
    const user = userEvent.setup({ delay: null });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    await user.click(await screen.findByRole('combobox', { name: 'Tool' }));
    await user.type(screen.getByRole('combobox', { name: 'Search tools' }), 'webhook');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveAccessibleName('notify');
    expect(options[0]).toHaveAccessibleDescription('Posts a short notice to a webhook');
  });

  it('states a failed tool-description read and still lists the tools', async () => {
    const user = userEvent.setup({ delay: null });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      listToolTags: vi.fn().mockRejectedValue(new ApiError('boom', 500)),
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load tool descriptions: boom. The tool search matches tool names only.',
    );
    await user.click(await screen.findByRole('combobox', { name: 'Tool' }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'notify',
      'slack.post_message',
    ]);
  });

  it('states a failed tool-description read without the tool search while the tools read is pending', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      listTools: vi.fn().mockReturnValue(new Promise<never>(() => undefined)),
      listToolTags: vi.fn().mockRejectedValue(new ApiError('boom', 500)),
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    const alert = await screen.findByRole('alert');
    await waitFor(() => {
      expect(alert).toHaveTextContent(/^Could not load tool descriptions: boom\.$/);
    });
    expect(screen.getByRole('combobox', { name: 'Tool' })).toBeDisabled();
  });

  it('states a failed tool-description read without the tool search when no tool is registered', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      listTools: vi.fn().mockResolvedValue([]),
      listToolTags: vi.fn().mockRejectedValue(new ApiError('boom', 500)),
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    expect(await screen.findByText('No tools are registered on this deployment.')).toBeVisible();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Could not load tool descriptions: boom\.$/,
    );
  });

  it('states both failures, without the tool search, when the tool and tool-description reads both fail', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      listTools: vi.fn().mockRejectedValue(new ApiError('tools down', 500)),
      listToolTags: vi.fn().mockRejectedValue(new ApiError('tags down', 500)),
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    await waitFor(() => {
      const texts = screen.getAllByRole('alert').map((alert) => alert.textContent);
      expect(texts).toContain('Could not load tool descriptions: tags down.');
      expect(texts.some((text) => text.includes('tools down'))).toBe(true);
    });
  });

  it('flags a stored tool the deployment no longer lists', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    renderWithProviders(
      <RegisterHookForm
        initial={hook({ name: 'old', target_name: 'gone.tool' })}
        onClose={vi.fn()}
      />,
      { client, projection: accountSessionProjection() },
    );

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveTextContent(
        'gone.tool (not registered)',
      );
    });
  });
});

describe('RegisterHookForm — edit mode', () => {
  it('prefills from the hook and saves back over it, carrying id-based gates through', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'notify-event' });
    const onClose = vi.fn();
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    const initial = hook({
      name: 'notify-event',
      topic: 'events.created',
      target_kind: 'tool',
      target_name: 'slack.post_message',
      runs_as: 'svc-events',
      tool_kwargs: { channel: 'ops' },
      // A stored-template condition prefilled into the control; an edit that never
      // touches it must save it back verbatim.
      condition: { id: 'shape.big-event', kwargs: { threshold: 100 } },
    });
    renderWithProviders(<RegisterHookForm initial={initial} onClose={onClose} />, {
      client,
      projection: accountSessionProjection(),
    });

    expect(screen.getByLabelText('Name')).toHaveValue('notify-event');
    expect(screen.getByLabelText('Topic')).toHaveValue('events.created');
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveTextContent(
        'slack.post_message',
      );
    });
    expect(screen.getByLabelText('Tool arguments')).toHaveValue('{\n  "channel": "ops"\n}');

    // Save stays gated until the execution-key list resolves (an empty list would
    // leave nothing to run as); wait for it before submitting.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(registerHook).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'notify-event',
        topic: 'events.created',
        target_kind: 'tool',
        target_name: 'slack.post_message',
        runs_as: 'svc-events',
        tool_kwargs: { channel: 'ops' },
        condition: { id: 'shape.big-event', kwargs: { threshold: 100 } },
      }),
    );
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  it('saves a stored-template subject key expression and its kwargs back unchanged', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'notify-event' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    const subject = {
      target_kind: 'agent' as const,
      target_name: 'assistant',
      kind: 'person',
      key_expr: { id: 'stored-jq', kwargs: { field: 'actor' } },
    };
    renderWithProviders(<RegisterHookForm initial={hook({ runs_as: 'svc-events', subject })} />, {
      client,
      projection: accountSessionProjection(),
    });

    await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(registerHook.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ subject }));
  });

  it("keeps the edited hook's name fixed and draws no overwrite notice on it", async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({
        items: [hook({ name: 'notify-event' })],
        total: 1,
      }),
      registerHook: vi.fn(),
    };
    renderWithProviders(
      <RegisterHookForm initial={hook({ name: 'notify-event' })} onClose={vi.fn()} />,
      { client, projection: accountSessionProjection() },
    );

    await waitFor(() => {
      expect(client.listHooks).toHaveBeenCalled();
    });
    const name = screen.getByLabelText('Name');
    expect(name).toHaveValue('notify-event');
    expect(name).toHaveAttribute('readonly');
    // Saving over its own name is the edit's whole point — no overwrite notice.
    expect(screen.queryByText(/current registration is overwritten/)).not.toBeInTheDocument();
  });

  it('Cancel closes the edit dialog through onClose without registering', async () => {
    const user = userEvent.setup({ delay: null });
    const onClose = vi.fn();
    const registerHook = vi.fn();
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<RegisterHookForm initial={hook()} onClose={onClose} />, {
      client,
      projection: accountSessionProjection(),
    });

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(registerHook).not.toHaveBeenCalled();
  });
});

describe('RegisterHookForm — jq condition and door-contract expression fields', () => {
  // Three code editors typed keystroke by keystroke: each key re-renders the editor, so the
  // round-trip legitimately outlasts the suite's default budget on a loaded runner.
  const ROUND_TRIP_TIMEOUT_MS = 60_000;

  it(
    'round-trips the inline condition and the door jqs through the jq expression fields',
    async () => {
      const user = userEvent.setup({ delay: null });
      const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'greet' });
      const client: StubApiClient = {
        listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
        listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
        registerHook,
      };
      renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

      await user.type(screen.getByLabelText('Name'), 'greet');
      await user.type(screen.getByLabelText('Topic'), 'events.created');
      await pickTool(user, 'notify');
      await openSelect(user, 'Runs as');
      await user.click(await screen.findByRole('option', { name: /svc-events/ }));
      await user.type(screen.getByRole('textbox', { name: 'Condition' }), '.amount > 100');
      await user.type(screen.getByRole('textbox', { name: 'Start' }), '.message.text');
      await user.type(screen.getByRole('textbox', { name: 'Cancel' }), '$parked | first | .id');
      await user.click(screen.getByRole('button', { name: 'Register' }));

      await waitFor(() => {
        expect(registerHook).toHaveBeenCalledOnce();
      });
      expect(registerHook).toHaveBeenCalledWith(
        expect.objectContaining({
          condition: { content: '.amount > 100' },
          start_expr: { content: '.message.text' },
          cancel_expr: { content: '$parked | first | .id' },
          resume_expr: null,
          extras_expr: null,
        }),
      );
    },
    ROUND_TRIP_TIMEOUT_MS,
  );

  it('offers an always-present visual-editor door on EACH jq field (condition + the four door jqs)', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    };

    // JqField is a direct dependency now (no editor-registry door): the visual
    // editor is always available, so every jq field renders its door unconditionally.
    // The door folds its field label into its accessible name
    // ("Open the visual editor for <label>"), so each door is pinned to its own field
    // by name — a bare count could not tell WHICH fields got one.
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    for (const label of ['Condition', 'Start', 'Cancel', 'Resume', 'Extras']) {
      expect(
        await screen.findByRole('button', { name: `Open the visual editor for ${label}` }),
      ).toBeInTheDocument();
    }

    // And exactly five doors total across the form — no other field grew one.
    expect(screen.getAllByRole('button', { name: /Open the visual editor for/i })).toHaveLength(5);
  });
});

describe('RegisterHookForm — which argument wins on one name', () => {
  it('says the stored argument wins, under Tool arguments, under Start and in the Start editor', async () => {
    const user = userEvent.setup({ delay: null });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    expect(await screen.findByLabelText('Tool arguments')).toHaveAccessibleDescription(
      'A JSON object of keyword arguments passed to the tool. Blank means none. An argument given here wins over the same name built by Start or sent by a link.',
    );
    expect(
      screen.getByText(
        "Optional. Builds the fired tool's kwargs from the event; blank fires the stored kwargs. A stored argument of the same name wins. Reads $parked.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open the visual editor for Start' }));
    await user.hover(await screen.findByText('in: event'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      "Must return the fired tool's kwargs, under the stored arguments of the same names; null starts nothing.",
    );
  });
});

describe('RegisterHookForm — charset rule', () => {
  it("surfaces the backend's name/topic charset 400 loudly and inline", async () => {
    const user = userEvent.setup({ delay: null });
    const message = 'hook name may only contain letters, digits, ., _ and -';
    const registerHook = vi.fn().mockRejectedValue(new ApiError(message, 400));
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    await user.type(screen.getByLabelText('Name'), 'bad/name');
    await user.type(screen.getByLabelText('Topic'), 'events.created');
    await pickTool(user, 'notify');
    await pickExecutionKey(user);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

describe('RegisterHookForm — state binding source resolution', () => {
  it("resolves the hook tool's schema into the binding field pickers", async () => {
    const user = userEvent.setup({ delay: null });
    const getToolSchema = vi.fn().mockResolvedValue({
      input: { type: 'object', properties: { memo: { type: 'string' } } },
      output: { type: 'object', properties: { total: { type: 'number' } } },
      description: null,
    });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      listStates: vi.fn().mockResolvedValue([]),
      listStateTemplates: vi.fn().mockResolvedValue([]),
      getToolSchema,
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });
    await pickTool(user, 'notify');
    await waitFor(() => {
      expect(getToolSchema.mock.calls.some((call) => call[0] === 'notify')).toBe(true);
    });
  });
});

describe('RegisterHookForm — inherited advisory + binding serialization', () => {
  const boundHook = () =>
    hook({
      name: 'tally-hook',
      target_kind: 'tool',
      target_name: 'tally-preset',
      state_binding: {
        states: [
          {
            state: 'counters',
            templates: [],
            subject_expr: { content: '.k' },
            scope_expr: null,
            input_injections: [],
            updates: [],
          },
        ],
      },
    });

  const presetClient = (
    registerHook: NonNullable<StubApiClient['registerHook']>,
  ): StubApiClient => ({
    listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
    listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    listStates: vi.fn().mockResolvedValue([]),
    listStateTemplates: vi.fn().mockResolvedValue([]),
    listPresets: vi.fn().mockResolvedValue([{ name: 'tally-preset' }]),
    listPresetVersions: vi.fn().mockResolvedValue([
      {
        version: 1,
        is_current: true,
        tags: [],
        created_at: '',
        body: {
          base_tool: 'echo',
          description: '',
          fixed_kwargs: {},
          extensions: [],
          output_schema: null,
          input_schema: null,
          state_binding: {
            states: [
              {
                state: 'counters',
                templates: [],
                subject_expr: { content: '.preset_key' },
                scope_expr: null,
                input_injections: [],
                updates: [],
              },
            ],
          },
        },
      },
    ]),
    getToolSchema: vi.fn().mockResolvedValue({ input: {}, output: null, description: null }),
    registerHook,
  });

  it('shows the override advisory when the hook and the target preset name the same state', async () => {
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'tally-hook' });
    renderWithProviders(<RegisterHookForm initial={boundHook()} onClose={vi.fn()} />, {
      client: presetClient(registerHook),
      projection: accountSessionProjection(),
    });
    expect(await screen.findByText('Overrides the preset’s subject')).toBeInTheDocument();
    expect(screen.getByText('Preset default:')).toBeInTheDocument();
  });

  it('serializes a SET binding into the register body', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'tally-hook' });
    renderWithProviders(<RegisterHookForm initial={boundHook()} onClose={vi.fn()} />, {
      client: presetClient(registerHook),
      projection: accountSessionProjection(),
    });
    // The fire gate is unsatisfiable — and submit a no-op — until the key list
    // resolves, which is exactly when the picker sheds its disabled state.
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Runs as' })).toBeEnabled();
    });
    await user.click(await screen.findByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(registerHook).toHaveBeenCalled();
    });
    const params = registerHook.mock.calls[0]?.[0] as { state_binding: unknown };
    expect(params.state_binding).toEqual({
      states: [
        {
          state: 'counters',
          templates: [],
          subject_expr: { content: '.k' },
          scope_expr: null,
          input_injections: [],
          updates: [],
        },
      ],
    });
  });
});

describe('RegisterHookForm — after a successful register', () => {
  it('registers the next hook without the binding of the one before it', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'greet' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      listStates: vi.fn().mockResolvedValue([]),
      listStateTemplates: vi.fn().mockResolvedValue([]),
      registerHook,
    };
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });
    const register = async (name: string): Promise<void> => {
      await user.type(await screen.findByLabelText('Name'), name);
      await user.type(screen.getByLabelText('Topic'), 'events.created');
      await pickTool(user, 'notify');
      await pickExecutionKey(user);
      await user.click(screen.getByRole('button', { name: 'Register' }));
    };

    await user.click(screen.getByText('Bind state (optional)'));
    await user.click(await screen.findByRole('button', { name: 'Attach a state' }));
    await register('greet');
    await waitFor(() => {
      expect(screen.getByLabelText('Name')).toHaveValue('');
    });
    expect(registerHook.mock.calls[0]?.[0]).toMatchObject({
      state_binding: { states: [{ state: '' }] },
    });
    expect(screen.queryByRole('button', { name: /^Remove state/ })).toBeNull();

    await register('farewell');
    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledTimes(2);
    });
    expect(registerHook.mock.calls[1]?.[0]).toMatchObject({
      name: 'farewell',
      state_binding: null,
    });
  });
});

describe('RegisterHookForm — execution-key binding', () => {
  const forbiddenKeys = (): Promise<never> => Promise.reject(new ApiError('forbidden', 403));

  async function fillIdentity(
    user: ReturnType<typeof userEvent.setup>,
    name = 'greet',
  ): Promise<void> {
    await user.type(await screen.findByLabelText('Name'), name);
    await user.type(screen.getByLabelText('Topic'), 'events.created');
    await pickTool(user, 'notify');
  }

  function keyClient(
    listTokensPayload: StubApiClient['listTokensPayload'],
    registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'greet' }),
  ) {
    const client: StubApiClient = {
      listTokensPayload,
      listHooks: vi.fn().mockResolvedValue({ items: [hook({ name: 'taken' })], total: 1 }),
      registerHook,
    };
    return { client, registerHook };
  }

  it('access control off: no key field, no key read, registers with no runs_as', async () => {
    const user = userEvent.setup({ delay: null });
    const { client, registerHook } = keyClient(vi.fn().mockResolvedValue([apiKey()]));
    renderWithProviders(<RegisterHookForm />, { client, projection: gateOffProjection() });

    await fillIdentity(user);
    expect(screen.queryByText('Runs as')).not.toBeInTheDocument();
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(registerHook.mock.calls[0]?.[0]).not.toHaveProperty('runs_as');
    expect(client.listTokensPayload).not.toHaveBeenCalled();
  });

  it('registers with a typed tool name when the session may not list tools', async () => {
    const user = userEvent.setup({ delay: null });
    const { client, registerHook } = keyClient(vi.fn().mockResolvedValue([apiKey()]));
    const refusedTools = vi.fn(() => Promise.reject(new ApiError('forbidden', 403)));
    renderWithProviders(<RegisterHookForm />, {
      client: { ...client, listTools: refusedTools },
      projection: gateOffProjection(),
    });

    await user.type(await screen.findByLabelText('Name'), 'greet');
    await user.type(screen.getByLabelText('Topic'), 'events.created');
    const tool = await screen.findByRole('textbox', { name: 'Tool' });
    expect(tool).toHaveAccessibleDescription(/cannot list tools, so type the tool's exact name/);
    await user.type(tool, 'notify');
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(registerHook.mock.calls[0]?.[0]).toMatchObject({
      target_kind: 'tool',
      target_name: 'notify',
    });
  });

  it('access control off: an edit posts no runs_as, under the name it was opened with', async () => {
    const user = userEvent.setup({ delay: null });
    const { client, registerHook } = keyClient(vi.fn().mockResolvedValue([]));
    renderWithProviders(
      <RegisterHookForm initial={hook({ name: 'greet', runs_as: 'svc' })} onClose={vi.fn()} />,
      { client, projection: gateOffProjection() },
    );

    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(registerHook.mock.calls[0]?.[0]).not.toHaveProperty('runs_as');
    expect(registerHook.mock.calls[0]?.[0]).toMatchObject({ name: 'greet' });
  });

  it('with no projection the key field is pending, unread, and Register is off', async () => {
    const user = userEvent.setup({ delay: null });
    const { client } = keyClient(vi.fn().mockResolvedValue([apiKey()]));
    renderWithProviders(<RegisterHookForm />, { client });

    await fillIdentity(user);
    const picker = screen.getByRole('combobox', { name: 'Runs as' });
    expect(picker).toBeDisabled();
    expect(picker).toHaveTextContent('Loading keys…');
    expect(screen.getByRole('button', { name: 'Register' })).toBeDisabled();
    expect(client.listTokensPayload).not.toHaveBeenCalled();
  });

  for (const [label, read] of [
    ['an empty key list', () => vi.fn().mockResolvedValue([])],
    ['a refused key list', () => vi.fn().mockImplementation(forbiddenKeys)],
  ] as const) {
    it(`a key session over ${label} registers as its own identity`, async () => {
      const user = userEvent.setup({ delay: null });
      const { client, registerHook } = keyClient(read());
      renderWithProviders(<RegisterHookForm />, { client, projection: keySessionProjection() });

      await fillIdentity(user);
      await openSelect(user, 'Runs as');
      await user.click(
        await screen.findByRole('option', { name: "alice-key — this session's identity" }),
      );
      await clickWhenInteractable(user, screen.getByRole('button', { name: 'Register' }));

      await waitFor(() => {
        expect(registerHook).toHaveBeenCalledOnce();
      });
      expect(registerHook.mock.calls[0]?.[0]).toMatchObject({ runs_as: 'alice-key' });
    });

    it(`a key session over ${label} with the key left blank sends no key and shows the server's refusal under the picker`, async () => {
      const user = userEvent.setup({ delay: null });
      const refusal = 'a hook needs a key to run as: set runs_as';
      const { client, registerHook } = keyClient(
        read(),
        vi
          .fn()
          .mockRejectedValue(
            new ApiError(refusal, 400, undefined, undefined, { error: refusal, field: 'runs_as' }),
          ),
      );
      renderWithProviders(<RegisterHookForm />, { client, projection: keySessionProjection() });

      await fillIdentity(user);
      await clickWhenInteractable(user, screen.getByRole('button', { name: 'Register' }));

      await waitFor(() => {
        expect(registerHook).toHaveBeenCalledOnce();
      });
      expect(registerHook.mock.calls[0]?.[0]).not.toHaveProperty('runs_as');
      expect(await screen.findByText(refusal)).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: 'Runs as' })).toHaveAccessibleDescription(
        expect.stringContaining(refusal) as string,
      );
      expect(screen.getAllByText(refusal)).toHaveLength(1);
    });

    it(`a key session over ${label} shows a refusal naming another member under the form`, async () => {
      const user = userEvent.setup({ delay: null });
      const refusal = 'tool_kwargs names an argument notify does not take';
      const { client } = keyClient(
        read(),
        vi.fn().mockRejectedValue(
          new ApiError(refusal, 400, undefined, undefined, {
            error: refusal,
            field: 'tool_kwargs',
          }),
        ),
      );
      renderWithProviders(<RegisterHookForm />, { client, projection: keySessionProjection() });

      await fillIdentity(user);
      await clickWhenInteractable(user, screen.getByRole('button', { name: 'Register' }));

      expect(await screen.findByText(refusal)).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: 'Runs as' })).not.toHaveAccessibleDescription(
        expect.stringContaining(refusal) as string,
      );
    });
  }

  it('after the refusal, a submit with a key picked and no name shows the name error, and the refusal nowhere', async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'a hook needs a key to run as: set runs_as';
    const { client, registerHook } = keyClient(
      vi.fn().mockResolvedValue([]),
      vi
        .fn()
        .mockRejectedValue(
          new ApiError(refusal, 400, undefined, undefined, { error: refusal, field: 'runs_as' }),
        ),
    );
    renderWithProviders(<RegisterHookForm />, { client, projection: keySessionProjection() });

    await fillIdentity(user);
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Register' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await openSelect(user, 'Runs as');
    await user.click(
      await screen.findByRole('option', { name: "alice-key — this session's identity" }),
    );
    await user.clear(screen.getByLabelText('Name'));
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Register' }));

    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription(
      expect.stringContaining('A name is required.') as string,
    );
    expect(screen.getByRole('combobox', { name: 'Runs as' })).not.toHaveAccessibleDescription(
      expect.stringContaining(refusal) as string,
    );
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      'A name is required.',
    ]);
    expect(registerHook).toHaveBeenCalledOnce();
  });

  it('an account session over an empty key list reads the account note; Register is off', async () => {
    const user = userEvent.setup({ delay: null });
    const { client } = keyClient(vi.fn().mockResolvedValue([]));
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    await fillIdentity(user);
    expect(
      await screen.findByText(
        'No api keys of yours are listed. You are signed in as an account, not an api key, so your own identity cannot be picked here. Mint a key on the settings API-keys tab first.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Register' })).toBeDisabled();
  });

  it('a refused key list shows the no-grant note, no Retry; an account session cannot register', async () => {
    const user = userEvent.setup({ delay: null });
    const { client } = keyClient(vi.fn().mockImplementation(forbiddenKeys));
    renderWithProviders(<RegisterHookForm />, { client, projection: accountSessionProjection() });

    await fillIdentity(user);
    expect(
      await screen.findByText(
        'This session cannot list api keys. Picking one needs read access to GET /api/auth/tokens-payload; ask an administrator to grant it.',
      ),
    ).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Runs as' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Register' })).toBeDisabled();
  });
});

describe('RegisterHookForm — when a bound update applies', () => {
  it('says an outcome update applies only on a conversation turn, for a hook run', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      listStates: vi.fn().mockResolvedValue([{ name: 'counters' }]),
      listStateTemplates: vi.fn().mockResolvedValue([]),
    };
    const initial = hook({
      name: 'tally-hook',
      state_binding: {
        states: [
          {
            state: 'counters',
            templates: [],
            subject_expr: { content: '.k' },
            scope_expr: null,
            input_injections: [],
            updates: [
              {
                template_jq: 'settle',
                jq: null,
                adapter: null,
                op_id: null,
                on: 'outcome',
              },
            ],
          },
        ],
      },
    });
    renderWithProviders(<RegisterHookForm initial={initial} onClose={vi.fn()} />, {
      client,
      projection: accountSessionProjection(),
    });
    expect(await screen.findByTestId('update-row-0')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Applies' })).toHaveAccessibleDescription(
      "Applies only when this run is part of a conversation turn, or a conversation turn resumes it. Otherwise the run fails and none of this binding's updates apply.",
    );
  });
});

describe('RegisterHookForm — max attempts', { timeout: 15_000 }, () => {
  const KINDS = [
    { kind: 'tool', name: 'slack.post_message' },
    { kind: 'agent', name: 'assistant' },
    { kind: 'session', name: 'ses-1' },
  ] as const;

  const attemptsClient = (registerHook: StubApiClient['registerHook']): StubApiClient => ({
    listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    listAgents: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    listSessions: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    registerHook,
  });

  it.each(KINDS)('sends the attempts typed for a $kind target', async ({ kind, name }) => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'notify-on-event' });
    renderWithProviders(
      <RegisterHookForm initial={hook({ target_kind: kind, target_name: name, runs_as: null })} />,
      { client: attemptsClient(registerHook), projection: gateOffProjection() },
    );
    const attempts = await screen.findByRole('spinbutton', { name: 'Max attempts' });
    expect(attempts).toHaveAccessibleDescription(
      "Optional. How many attempts in all a run of this hook gets when it fails before the hook acts. Blank uses the deployment's number.",
    );
    await user.type(attempts, '3');
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(registerHook.mock.calls[0]?.[0]).toMatchObject({
      target_kind: kind,
      run_max_attempts: 3,
    });
  });

  it.each(KINDS)('shows a refusal under the field for a $kind target', async ({ kind, name }) => {
    const user = userEvent.setup({ delay: null });
    const refused = 'run_max_attempts must be at least 1';
    const registerHook = vi.fn().mockRejectedValue(
      new ApiError(refused, 400, undefined, undefined, {
        error: refused,
        field: 'run_max_attempts',
      }),
    );
    renderWithProviders(
      <RegisterHookForm initial={hook({ target_kind: kind, target_name: name, runs_as: null })} />,
      { client: attemptsClient(registerHook), projection: gateOffProjection() },
    );
    await clickWhenInteractable(user, await screen.findByRole('button', { name: 'Save changes' }));
    const error = await screen.findByText(refused);
    expect(error.closest('.tai-field')).toContainElement(
      screen.getByRole('spinbutton', { name: 'Max attempts' }),
    );
    expect(screen.queryAllByText(refused)).toHaveLength(1);
  });

  it('sends nothing while the attempts are no number, and says so at the field', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn();
    renderWithProviders(<RegisterHookForm initial={hook({ runs_as: null })} />, {
      client: attemptsClient(registerHook),
      projection: gateOffProjection(),
    });
    const attempts = await screen.findByRole('spinbutton', { name: 'Max attempts' });
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).not.toHaveAttribute('aria-disabled', 'true');
    // A browser reads a text that is no number as empty, and tells it so.
    Object.defineProperty(attempts, 'validity', { configurable: true, value: { badInput: true } });
    fireEvent.input(attempts, { target: { value: '' } });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.click(attempts);
    await user.keyboard('{Enter}');
    expect(attempts).toHaveAccessibleDescription(/Enter a number$/);
    await user.click(save);
    expect(registerHook).not.toHaveBeenCalled();
  });

  it('registers a new hook with none while blank, and clears the field for the next one', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'notify-event' });
    renderWithProviders(<RegisterHookForm />, {
      client: attemptsClient(registerHook),
      projection: gateOffProjection(),
    });
    const register = async (): Promise<void> => {
      await user.type(screen.getByLabelText('Name'), 'notify-event');
      await user.type(screen.getByLabelText('Topic'), 'events.created');
      await pickTool(user, 'slack.post_message');
      await clickWhenInteractable(user, screen.getByRole('button', { name: 'Register' }));
    };
    await user.type(await screen.findByRole('spinbutton', { name: 'Max attempts' }), '3');
    await register();
    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: 'Max attempts' })).toHaveValue(null);
    });
    await register();
    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledTimes(2);
    });
    expect(registerHook.mock.calls).toEqual([
      [expect.objectContaining({ run_max_attempts: 3 })],
      [expect.objectContaining({ run_max_attempts: null })],
    ]);
  });
});
