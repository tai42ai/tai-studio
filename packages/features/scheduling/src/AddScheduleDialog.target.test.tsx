/**
 * The add-schedule dialog's target: Tool when it opens, the fields each kind shows, the
 * agent's and the session's pickers with their lines, what was typed under one kind kept for
 * a switch back and not sent, a tool target's retry choice, each refusal under its member, the empty session picker, and
 * the keyboard reaching the target's controls.
 */
import { type ApiClient, ApiError, type Session } from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AddScheduleDialog } from './AddScheduleDialog';
import { gateOffProjection, makeClient, renderWithProviders, schedulableTags } from './test-utils';

// Each case mounts the whole dialog and walks its pickers; the ceiling bounds runner
// slowness, never the assertions.
const FLOW_TIMEOUT_MS = 15_000;

const AGENT_LINE =
  'Every run of this schedule reaches one session. It opens on the first run, and again when it has ended or you choose another agent.';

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

function targetClient(overrides: Partial<ApiClient> = {}): ApiClient {
  return makeClient({
    listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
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
  });
}

async function openDialog(client: ApiClient): Promise<HTMLElement> {
  renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, {
    client,
    projection: gateOffProjection(),
  });
  return screen.findByRole('dialog');
}

async function pick(
  user: UserEvent,
  dialog: HTMLElement,
  name: string,
  option: RegExp | string,
): Promise<void> {
  const combobox = await within(dialog).findByRole('combobox', { name });
  await waitFor(() => {
    expect(combobox).toBeEnabled();
  });
  await user.click(combobox);
  await user.click(await screen.findByRole('option', { name: option }));
}

/** Fill the fields every kind shares, so a submit reaches the save. */
async function fillSchedule(user: UserEvent, dialog: HTMLElement): Promise<void> {
  await user.type(within(dialog).getByLabelText('Name'), 'daily-summary');
  await user.type(within(dialog).getByLabelText('Cron expression'), '0 9 * * *');
}

describe('AddScheduleDialog — the target', { timeout: FLOW_TIMEOUT_MS }, () => {
  it("opens on a Tool target with the tool's arguments and four jq fields", async () => {
    const dialog = await openDialog(targetClient());

    expect(within(dialog).getByRole('combobox', { name: 'Target kind' })).toHaveTextContent('Tool');
    expect(within(dialog).getByRole('combobox', { name: 'Tool' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Tool arguments')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Input')).toBeNull();
    for (const label of ['Start', 'Cancel', 'Resume', 'Extras']) {
      expect(within(dialog).getAllByText(label, { exact: true }).length).toBeGreaterThan(0);
    }
    expect(within(dialog).queryByText('Start expression')).toBeNull();
  });

  it('draws the agent picker "<agent> v<version>" with its line, the input and the start expression', async () => {
    const user = userEvent.setup({ delay: null });
    const dialog = await openDialog(targetClient());

    await pick(user, dialog, 'Target kind', 'Agent');
    const agent = within(dialog).getByRole('combobox', { name: 'Agent' });
    expect(agent).toHaveAccessibleDescription(AGENT_LINE);
    await pick(user, dialog, 'Agent', 'assistant v4');

    expect(within(dialog).getByLabelText('Input')).toHaveAccessibleDescription(
      '{text, attachments}: what the session receives on every run. With a start expression, what it builds from this is sent.',
    );
    expect(within(dialog).getAllByText('Start expression').length).toBeGreaterThan(0);
    expect(
      within(dialog).getByText(
        "jq over the input building the session's input {text, attachments}; null starts no turn",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Tool arguments')).toBeNull();
    expect(
      within(dialog).queryByText(
        'Optional. Names the parked interactions to cancel; blank cancels nothing. Reads $parked.',
      ),
    ).toBeNull();
    // The fields every kind shares stay.
    expect(within(dialog).getByRole('button', { name: 'Subject (optional)' })).toBeInTheDocument();
  });

  it('posts an agent target with its input, keeping the typed tool arguments out of it', async () => {
    const user = userEvent.setup({ delay: null });
    const addSchedule = vi.fn().mockResolvedValue({});
    const dialog = await openDialog(targetClient({ addSchedule }));
    await fillSchedule(user, dialog);
    const kwargs = within(dialog).getByLabelText('Tool arguments');
    await user.clear(kwargs);
    await user.type(kwargs, '{{"limit": 10}');

    await pick(user, dialog, 'Target kind', 'Agent');
    await pick(user, dialog, 'Agent', 'assistant v4');
    await user.type(within(dialog).getByLabelText('Input'), '{{"text": "Summarise the day."}');
    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

    await waitFor(() => {
      expect(addSchedule).toHaveBeenCalledOnce();
    });
    const body = addSchedule.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(body).toMatchObject({
      target_kind: 'agent',
      target_name: 'assistant',
      input: { text: 'Summarise the day.' },
      schedule_name: 'daily-summary',
    });
    expect(body).not.toHaveProperty('tool_kwargs');
    expect(body).not.toHaveProperty('start_expr');
  });

  it('keeps what was typed under each kind for a switch back', async () => {
    const user = userEvent.setup({ delay: null });
    const dialog = await openDialog(targetClient());
    const kwargs = within(dialog).getByLabelText('Tool arguments');
    await user.clear(kwargs);
    await user.type(kwargs, '{{"limit": 10}');

    await pick(user, dialog, 'Target kind', 'Session');
    await user.type(within(dialog).getByLabelText('Input'), '{{"text": "tick"}');
    await pick(user, dialog, 'Target kind', 'Tool');
    expect(within(dialog).getByLabelText('Tool arguments')).toHaveValue('{"limit": 10}');
    await pick(user, dialog, 'Target kind', 'Agent');
    expect(within(dialog).getByLabelText('Input')).toHaveValue('{"text": "tick"}');
  });

  it("posts a tool target with the retry choice picked, and an agent's without one", async () => {
    const user = userEvent.setup({ delay: null });
    const addSchedule = vi.fn().mockRejectedValue(new ApiError('down', 502));
    const dialog = await openDialog(targetClient({ addSchedule }));
    await fillSchedule(user, dialog);
    await pick(user, dialog, 'Tool', /run_report/);
    expect(
      within(dialog).getByRole('radio', { name: 'Only if the tool was never reached' }),
    ).toBeChecked();
    await user.click(
      within(dialog).getByRole('radio', { name: 'Also after the tool returned a failure' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));
    await waitFor(() => {
      expect(addSchedule).toHaveBeenCalledOnce();
    });
    expect(addSchedule.mock.calls[0]?.[0]).toMatchObject({
      target_name: 'run_report',
      retry: 'returned_failure',
    });

    await pick(user, dialog, 'Target kind', 'Agent');
    expect(within(dialog).queryByRole('radio', { name: 'Never' })).toBeNull();
    await pick(user, dialog, 'Agent', 'assistant v4');
    await user.type(within(dialog).getByLabelText('Input'), '{{"text": "tick"}');
    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));
    await waitFor(() => {
      expect(addSchedule).toHaveBeenCalledTimes(2);
    });
    expect(addSchedule.mock.calls[1]?.[0]).not.toHaveProperty('retry');
  });

  it('holds the save on an input that is no JSON object', async () => {
    const user = userEvent.setup({ delay: null });
    const addSchedule = vi.fn();
    const dialog = await openDialog(targetClient({ addSchedule }));
    await fillSchedule(user, dialog);
    await pick(user, dialog, 'Target kind', 'Session');
    await pick(user, dialog, 'Session', /^assistant v3 · idle · opened /);

    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));
    expect(within(dialog).getByLabelText('Input')).toHaveAccessibleDescription(
      expect.stringContaining('Enter a JSON object.') as string,
    );

    await user.type(within(dialog).getByLabelText('Input'), '[1]');
    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));
    expect(within(dialog).getByText('Enter a JSON object.')).toBeInTheDocument();
    expect(addSchedule).not.toHaveBeenCalled();
  });

  it('draws the session picker with its line, and says so when the caller has no open session', async () => {
    const user = userEvent.setup({ delay: null });
    const dialog = await openDialog(
      targetClient({
        listSessions: vi
          .fn()
          .mockResolvedValue({ items: [session({ state: 'closed' })], total: 1 }),
      }),
    );

    await pick(user, dialog, 'Target kind', 'Session');
    expect(
      await within(dialog).findByText('You have no open sessions. Open one from Agents first.', {
        exact: false,
      }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Agents' })).toBeInTheDocument();
    expect(
      within(dialog).getByText('Every run of this schedule reaches this session.'),
    ).toBeInTheDocument();
  });

  it.each([
    ['target_name', 'session ses-1 is not yours', 'Session'],
    ['input', 'input carries neither text nor attachments', 'Input'],
  ] as const)('shows the refusal of %s under its control', async (member, refused, control) => {
    const user = userEvent.setup({ delay: null });
    const addSchedule = vi
      .fn()
      .mockRejectedValue(
        new ApiError(refused, 400, undefined, undefined, { error: refused, field: member }),
      );
    const dialog = await openDialog(targetClient({ addSchedule }));
    await fillSchedule(user, dialog);
    await pick(user, dialog, 'Target kind', 'Session');
    await pick(user, dialog, 'Session', /^assistant v3 · idle · opened /);
    await user.type(within(dialog).getByLabelText('Input'), '{{}');
    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

    const field =
      control === 'Input'
        ? within(dialog).getByLabelText('Input')
        : within(dialog).getByRole('combobox', { name: 'Session' });
    await waitFor(() => {
      expect(field).toHaveAccessibleDescription(expect.stringContaining(refused) as string);
    });
    expect(within(dialog).queryByRole('alert', { name: refused })).toBeNull();
  });

  it('shows a refusal of a member the kind on screen does not draw under the form', async () => {
    const user = userEvent.setup({ delay: null });
    const refused = 'tool_kwargs must be an object';
    const addSchedule = vi
      .fn()
      .mockRejectedValue(
        new ApiError(refused, 400, undefined, undefined, { error: refused, field: 'tool_kwargs' }),
      );
    const dialog = await openDialog(targetClient({ addSchedule }));
    await fillSchedule(user, dialog);
    await pick(user, dialog, 'Target kind', 'Agent');
    await pick(user, dialog, 'Agent', 'assistant v4');
    await user.type(within(dialog).getByLabelText('Input'), '{{"text": "tick"}');
    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(refused);
  });

  it('reaches the target kind and its picker with the keyboard, in the order they stand', async () => {
    const user = userEvent.setup({ delay: null });
    const dialog = await openDialog(targetClient());
    const name = within(dialog).getByLabelText('Name');
    name.focus();

    await user.tab();
    expect(within(dialog).getByRole('combobox', { name: 'Target kind' })).toHaveFocus();
    await user.keyboard('{Enter}');
    const agentOption = await screen.findByRole('option', { name: 'Agent' });
    await user.keyboard('{ArrowDown}');
    await waitFor(() => {
      expect(agentOption).toHaveFocus();
    });
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(within(dialog).getByRole('combobox', { name: 'Target kind' })).toHaveTextContent(
        'Agent',
      );
    });
    await user.tab();
    expect(within(dialog).getByRole('combobox', { name: 'Agent' })).toHaveFocus();
  });
});
