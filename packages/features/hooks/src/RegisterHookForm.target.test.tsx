/**
 * The register form's target: Tool on a blank form, the fields each kind shows, the agent's
 * and the session's pickers with their lines, a stored agent or session hook prefilled into
 * its kind's slots, a tool target's retry choice, what was typed under one kind kept for a
 * switch back and not sent, a blank input sent as none, each refusal under its member, the
 * empty session picker, and the keyboard reaching the target's controls.
 */
import { ApiError, type Session } from '@tai42/api-client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RegisterHookForm } from './RegisterHookForm';
import {
  apiKey,
  gateOffProjection,
  hook,
  openSelect,
  renderWithProviders,
  type StubApiClient,
} from './test-utils';

// Each case mounts the whole form and walks its pickers; the ceiling bounds runner
// slowness, never the assertions.
const FLOW_TIMEOUT_MS = 15_000;

const AGENT_LINE =
  'Events with the same subject key reach one session; with no subject, every event reaches one. It opens on the first event, and again when it has ended or you choose another agent.';

const INPUT_LINE =
  "{text, attachments}. Blank: the event's payload as text. With a start expression, what it builds from the event is sent and this is not.";

const SESSION_START_LINE =
  "jq over the event's payload building the session's input {text, attachments}; null starts no turn";

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: 'ses-1',
    agent: 'assistant',
    agent_version: 3,
    state: 'idle',
    owner: 'alice',
    opened_at: '2026-12-01T09:00:00Z',
    expires_at: '2999-01-01T00:00:00Z',
    ...overrides,
  } as Session;
}

function targetClient(overrides: StubApiClient = {}): StubApiClient {
  return {
    listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
    listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    listAgents: vi.fn().mockResolvedValue({
      items: [
        {
          name: 'assistant',
          kind: 'claude-code',
          version: 4,
          owner: 'alice',
          visibility: 'private',
          shared_with: null,
          enabled: true,
        },
      ],
      total: 1,
    }),
    listSessions: vi.fn().mockResolvedValue({ items: [session()], total: 1 }),
    ...overrides,
  };
}

type User = ReturnType<typeof userEvent.setup>;

async function pick(user: User, name: string, option: RegExp | string): Promise<void> {
  await openSelect(user, name);
  await user.click(await screen.findByRole('option', { name: option }));
}

/** Fill the fields every kind shares, so a submit reaches the save. */
async function fillHook(user: User): Promise<void> {
  await user.type(screen.getByLabelText('Name'), 'daily-summary');
  await user.type(screen.getByLabelText('Topic'), 'events.created');
}

function lastBody(registerHook: ReturnType<typeof vi.fn>): Record<string, unknown> {
  return registerHook.mock.calls.at(-1)?.[0] as Record<string, unknown>;
}

describe('RegisterHookForm — the target', { timeout: FLOW_TIMEOUT_MS }, () => {
  it("opens on a Tool target with the tool's arguments and four jq fields", async () => {
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient(),
      projection: gateOffProjection(),
    });

    expect(await screen.findByRole('combobox', { name: 'Target kind' })).toHaveTextContent('Tool');
    expect(screen.getByRole('combobox', { name: 'Tool' })).toBeInTheDocument();
    expect(screen.getByLabelText('Tool arguments')).toBeInTheDocument();
    expect(screen.queryByLabelText('Input')).toBeNull();
    expect(
      screen.getByText(
        'Optional. Names the parked interactions to cancel; blank cancels nothing. Reads $parked.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(SESSION_START_LINE)).toBeNull();
  });

  it('draws the agent picker with its line, the input and the start expression', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient(),
      projection: gateOffProjection(),
    });

    await pick(user, 'Target kind', 'Agent');
    expect(screen.getByRole('combobox', { name: 'Agent' })).toHaveAccessibleDescription(AGENT_LINE);
    expect(screen.getByLabelText('Input')).toHaveAccessibleDescription(INPUT_LINE);
    expect(screen.getByText(SESSION_START_LINE)).toBeInTheDocument();
    expect(screen.queryByLabelText('Tool arguments')).toBeNull();
    expect(
      screen.queryByText(
        'Optional. Names the parked interactions to cancel; blank cancels nothing. Reads $parked.',
      ),
    ).toBeNull();
    // The Condition stays on every kind.
    expect(
      screen.getByText('Optional. Gates whether the hook fires; blank leaves it unset.'),
    ).toBeInTheDocument();
  });

  it('registers a session target with a blank input as none, keeping the typed tool arguments out', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'daily-summary' });
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient({ registerHook }),
      projection: gateOffProjection(),
    });
    await fillHook(user);
    await user.type(screen.getByLabelText('Tool arguments'), '{{"channel": "ops"}');

    await pick(user, 'Target kind', 'Session');
    expect(screen.getByText('Every event reaches this session.')).toBeInTheDocument();
    await pick(user, 'Session', /^assistant v3 · idle · opened /);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    const body = lastBody(registerHook);
    expect(body).toMatchObject({
      target_kind: 'session',
      target_name: 'ses-1',
      input: null,
      start_expr: null,
      condition: null,
    });
    for (const member of ['tool_kwargs', 'cancel_expr', 'resume_expr', 'extras_expr']) {
      expect(body).not.toHaveProperty(member);
    }
  });

  it('registers an agent target with its input', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'daily-summary' });
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient({ registerHook }),
      projection: gateOffProjection(),
    });
    await fillHook(user);
    await pick(user, 'Target kind', 'Agent');
    await pick(user, 'Agent', 'assistant v4');
    await user.type(screen.getByLabelText('Input'), '{{"text": "New event."}');
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(lastBody(registerHook)).toMatchObject({
      target_kind: 'agent',
      target_name: 'assistant',
      input: { text: 'New event.' },
    });
  });

  it('holds the save on an input that is no JSON object', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn();
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient({ registerHook }),
      projection: gateOffProjection(),
    });
    await fillHook(user);
    await pick(user, 'Target kind', 'Agent');
    await pick(user, 'Agent', 'assistant v4');
    await user.type(screen.getByLabelText('Input'), '"just text"');
    await user.click(screen.getByRole('button', { name: 'Register' }));

    expect(await screen.findByText('Enter a JSON object.')).toBeInTheDocument();
    expect(registerHook).not.toHaveBeenCalled();
  });

  it('keeps what was typed under each kind for a switch back', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient(),
      projection: gateOffProjection(),
    });
    await user.type(await screen.findByLabelText('Tool arguments'), '{{"channel": "ops"}');
    await pick(user, 'Target kind', 'Agent');
    await user.type(screen.getByLabelText('Input'), '{{"text": "tick"}');
    await pick(user, 'Target kind', 'Tool');
    expect(screen.getByLabelText('Tool arguments')).toHaveValue('{"channel": "ops"}');
    await pick(user, 'Target kind', 'Session');
    expect(screen.getByLabelText('Input')).toHaveValue('{"text": "tick"}');
  });

  it("prefills a stored agent hook's kind, input and start expression, and saves them back", async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'notify-on-event' });
    const startExpr = { content: '{ text: .message }' };
    renderWithProviders(
      <RegisterHookForm
        initial={hook({
          target_kind: 'agent',
          target_name: 'assistant',
          runs_as: null,
          input: { text: 'Fallback.', attachments: [] },
          start_expr: startExpr,
        })}
        onClose={vi.fn()}
      />,
      { client: targetClient({ registerHook }), projection: gateOffProjection() },
    );

    expect(await screen.findByRole('combobox', { name: 'Target kind' })).toHaveTextContent('Agent');
    expect(screen.getByLabelText('Input')).toHaveValue(
      '{\n  "text": "Fallback.",\n  "attachments": []\n}',
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(lastBody(registerHook)).toMatchObject({
      target_kind: 'agent',
      target_name: 'assistant',
      input: { text: 'Fallback.', attachments: [] },
      start_expr: startExpr,
    });
  });

  it('registers a tool target with the retry choice picked', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'daily-summary' });
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient({ registerHook, listTools: vi.fn().mockResolvedValue(['notify']) }),
      projection: gateOffProjection(),
    });
    await fillHook(user);
    await pick(user, 'Tool', /notify/);
    expect(screen.getByRole('radio', { name: 'Only if the tool was never reached' })).toBeChecked();
    await user.click(
      screen.getByRole('radio', { name: 'Also when it is not known whether the tool ran' }),
    );
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(lastBody(registerHook)).toMatchObject({ target_name: 'notify', retry: 'not_known' });
  });

  it("saves a stored tool hook's retry choice back, and none once moved to an agent", async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'notify-on-event' });
    renderWithProviders(
      <RegisterHookForm initial={hook({ runs_as: null, retry: 'never' })} onClose={vi.fn()} />,
      { client: targetClient({ registerHook }), projection: gateOffProjection() },
    );
    expect(await screen.findByRole('radio', { name: 'Never' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(lastBody(registerHook)).toMatchObject({ target_kind: 'tool', retry: 'never' });

    await pick(user, 'Target kind', 'Agent');
    expect(screen.queryByRole('radio', { name: 'Never' })).toBeNull();
    await pick(user, 'Agent', 'assistant v4');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledTimes(2);
    });
    expect(lastBody(registerHook)).toMatchObject({ target_kind: 'agent' });
    expect(lastBody(registerHook)).not.toHaveProperty('retry');
  });

  it('draws the empty session picker with the way to open one', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient({ listSessions: vi.fn().mockResolvedValue({ items: [], total: 0 }) }),
      projection: gateOffProjection(),
    });
    await pick(user, 'Target kind', 'Session');
    expect(
      await screen.findByText('You have no open sessions. Open one from Agents first.', {
        exact: false,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Agents' })).toBeInTheDocument();
  });

  it.each([
    ['input', 'input carries neither text nor attachments', 'Input'],
    ['condition', 'condition is no valid jq', 'Condition'],
  ] as const)('shows the refusal of %s under its field', async (member, refused, label) => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi
      .fn()
      .mockRejectedValue(
        new ApiError(refused, 400, undefined, undefined, { error: refused, field: member }),
      );
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient({ registerHook }),
      projection: gateOffProjection(),
    });
    await fillHook(user);
    await pick(user, 'Target kind', 'Agent');
    await pick(user, 'Agent', 'assistant v4');
    await user.click(screen.getByRole('button', { name: 'Register' }));

    const error = await screen.findByText(refused);
    expect(error.closest('.tai-field')).toHaveTextContent(label);
    expect(screen.queryAllByText(refused)).toHaveLength(1);
  });

  it('shows the refusal of a member the kind on screen does not draw under the form', async () => {
    const user = userEvent.setup({ delay: null });
    const refused = 'cancel_expr is no valid jq';
    const registerHook = vi
      .fn()
      .mockRejectedValue(
        new ApiError(refused, 400, undefined, undefined, { error: refused, field: 'cancel_expr' }),
      );
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient({ registerHook }),
      projection: gateOffProjection(),
    });
    await fillHook(user);
    await pick(user, 'Target kind', 'Agent');
    await pick(user, 'Agent', 'assistant v4');
    await user.click(screen.getByRole('button', { name: 'Register' }));

    expect(await screen.findByText(refused)).toBeInTheDocument();
    expect(screen.getByText(refused).closest('.tai-field')).toBeNull();
  });

  it('says the required target in the kind on screen', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient(),
      projection: gateOffProjection(),
    });
    await fillHook(user);
    await pick(user, 'Target kind', 'Session');
    await user.click(screen.getByRole('button', { name: 'Register' }));
    expect(await screen.findByText('A session is required.')).toBeInTheDocument();
  });

  it('reaches the target kind and its picker with the keyboard, in the order they stand', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<RegisterHookForm />, {
      client: targetClient(),
      projection: gateOffProjection(),
    });
    (await screen.findByLabelText('Topic')).focus();

    await user.tab();
    const kind = screen.getByRole('combobox', { name: 'Target kind' });
    expect(kind).toHaveFocus();
    await user.keyboard('{Enter}');
    const agentOption = await screen.findByRole('option', { name: 'Agent' });
    await user.keyboard('{ArrowDown}');
    await waitFor(() => {
      expect(agentOption).toHaveFocus();
    });
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(kind).toHaveTextContent('Agent');
    });
    await user.tab();
    expect(screen.getByRole('combobox', { name: 'Agent' })).toHaveFocus();
  });
});
