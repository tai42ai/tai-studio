/**
 * Direct behavioural tests for the add-schedule dialog, driven on its own rather
 * than through the page. The dialog renders `open` and talks to exactly two api
 * seams: `listToolTags` (its `schedulable` rows feed the `ToolPicker`) and `addSchedule` (the
 * mutation).
 * These cover: the initial render, a valid crontab submit and a valid interval
 * submit asserting the EXACT skeleton body, the client-side kwargs validation
 * (malformed JSON and non-object payloads), the per-field required-input guards,
 * the in-flight disabled "Creating schedule…" state, the loud error surface when the mutation
 * rejects, the tools-list error branch, and both close paths (Cancel + Escape).
 */
// These flows are typing-heavy; userEvent runs without its inter-key delay so a
// loaded runner cannot push a keystroke chain past the suite timeout, and no
// timer-scheduled keystroke can outlive its test to leak into the next. No
// assertion depends on typing cadence.
import { type ApiClient, ApiError } from '@tai42/api-client';
import { deferred, StaticToolDisplayNamesProvider } from '@tai42/studio-sdk/testing';
import { refocusWindow } from '@tai42/test-support';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AddScheduleDialog } from './AddScheduleDialog';
import {
  accountSessionProjection,
  gateOffProjection,
  keySessionProjection,
  makeClient,
  renderWithProviders,
  schedulableTags,
} from './test-utils';

/**
 * Open the shared `ToolPicker` (a Radix combobox portalled to body). The trigger is
 * `disabled` until `listToolTags` resolves, so the open is gated on it being ENABLED —
 * the real ready signal — rather than on incidental timer slack, or a synchronous
 * click lands on the still-disabled trigger and nothing opens.
 */
async function openToolPicker(user: UserEvent, dialog: HTMLElement): Promise<void> {
  const combobox = within(dialog).getByRole('combobox', { name: 'Tool' });
  await waitFor(() => {
    expect(combobox).toBeEnabled();
  });
  await user.click(combobox);
}

/** Pick a tool by name via the shared `ToolPicker`. */
async function pickTool(user: UserEvent, dialog: HTMLElement, toolName: string): Promise<void> {
  await openToolPicker(user, dialog);
  await user.click(await screen.findByRole('option', { name: toolName }));
}

// The full dialog submit mounts the radix dialog, the tool picker and the typed
// fields in one pass — correct but heavy, so CI contention alone can exceed the
// default test budget. The ceiling bounds runner slowness, never the assertions.
const SUBMIT_FLOW_TIMEOUT_MS = 15_000;

describe('AddScheduleDialog — render', () => {
  it('renders the dialog open with its fields, defaulting to the crontab spec', async () => {
    const client = makeClient({ listToolTags: vi.fn().mockResolvedValue(schedulableTags()) });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Add schedule')).toBeInTheDocument();
    expect(dialog).toHaveAccessibleDescription(
      'Create a scheduled task. A name already in use replaces that schedule.',
    );
    expect(within(dialog).getByLabelText('Name')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Tool arguments')).toBeInTheDocument();
    // Crontab is the default mode, so the cron field is shown and the interval hidden.
    expect(within(dialog).getByLabelText('Cron expression')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Interval (seconds)')).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Create schedule' })).toBeEnabled();
  });
});

describe(
  'AddScheduleDialog — valid submit',
  () => {
    it('posts the exact crontab body, then closes on success', async () => {
      const user = userEvent.setup({ delay: null });
      const onClose = vi.fn();
      const addSchedule = vi.fn().mockResolvedValue({});
      const client = makeClient({
        listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report', 'sync')),
        addSchedule,
      });
      renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={onClose} />, {
        client,
        projection: gateOffProjection(),
      });

      const dialog = await screen.findByRole('dialog');
      await user.type(within(dialog).getByLabelText('Name'), 'nightly-report');
      await pickTool(user, dialog, 'run_report');

      const kwargs = within(dialog).getByLabelText('Tool arguments');
      await user.clear(kwargs);
      await user.type(kwargs, '{{"limit": 10}');

      await user.type(within(dialog).getByLabelText('Cron expression'), '0 2 * * *');
      await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

      await waitFor(() => {
        expect(addSchedule).toHaveBeenCalledWith({
          target_kind: 'tool',
          target_name: 'run_report',
          tool_kwargs: { limit: 10 },
          cadence: {
            kind: 'crontab',
            minute: '0',
            hour: '2',
            day_of_month: '*',
            month_of_year: '*',
            day_of_week: '*',
          },
          schedule_name: 'nightly-report',
        });
      });
      expect(addSchedule).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(onClose).toHaveBeenCalledTimes(1);
      });
    });

    it('carries an optional subject as the top-level door field', async () => {
      const user = userEvent.setup({ delay: null });
      const addSchedule = vi.fn().mockResolvedValue({});
      const client = makeClient({
        listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
        listConversationRoutes: vi.fn().mockResolvedValue({
          items: [{ target_kind: 'agent', target_name: 'assistant' }],
          total: 1,
        }),
        addSchedule,
      });
      renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, {
        client,
        projection: gateOffProjection(),
      });

      const dialog = await screen.findByRole('dialog');
      await user.type(within(dialog).getByLabelText('Name'), 'nightly-report');
      await pickTool(user, dialog, 'run_report');
      await user.type(within(dialog).getByLabelText('Cron expression'), '0 2 * * *');

      await user.click(within(dialog).getByRole('button', { name: 'Subject (optional)' }));
      await user.click(await within(dialog).findByRole('combobox', { name: 'Target' }));
      await user.click(await screen.findByRole('option', { name: 'agent · assistant' }));
      await user.type(within(dialog).getByLabelText('Subject kind'), 'person');
      await user.type(within(dialog).getByLabelText('Subject key'), 'a-42');

      await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));
      await waitFor(() => {
        expect(addSchedule).toHaveBeenCalled();
      });
      const body = addSchedule.mock.calls[0]?.[0] as
        { tool_kwargs: Record<string, unknown>; subject?: unknown } | undefined;
      // The subject is the create door's top-level field (the fire's state context), never a
      // tool argument.
      expect(body?.subject).toEqual({
        target_kind: 'agent',
        target_name: 'assistant',
        kind: 'person',
        key: 'a-42',
      });
      expect(body?.tool_kwargs).toEqual({});
    });

    it(
      'posts an interval cadence and empty kwargs for the interval spec',
      async () => {
        const user = userEvent.setup({ delay: null });
        const onClose = vi.fn();
        const addSchedule = vi.fn().mockResolvedValue({});
        const client = makeClient({
          listToolTags: vi.fn().mockResolvedValue(schedulableTags('sync')),
          addSchedule,
        });
        renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={onClose} />, {
          client,
          projection: gateOffProjection(),
        });

        const dialog = await screen.findByRole('dialog');
        await user.type(within(dialog).getByLabelText('Name'), 'hourly-sync');
        await pickTool(user, dialog, 'sync');

        // Switch to the interval spec; the untouched default kwargs `{}` maps to `{}`.
        await user.click(within(dialog).getByRole('radio', { name: 'Interval' }));
        await user.type(within(dialog).getByRole('spinbutton'), '3600');

        await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

        await waitFor(() => {
          expect(addSchedule).toHaveBeenCalledWith({
            target_kind: 'tool',
            target_name: 'sync',
            tool_kwargs: {},
            cadence: { kind: 'interval', every: 3600 },
            schedule_name: 'hourly-sync',
          });
        });
        await waitFor(() => {
          expect(onClose).toHaveBeenCalledTimes(1);
        });
      },
      SUBMIT_FLOW_TIMEOUT_MS,
    );
  },
  SUBMIT_FLOW_TIMEOUT_MS,
);

describe('AddScheduleDialog — a failed re-read', () => {
  it("keeps the typed name and says it on the form's line", async () => {
    const user = userEvent.setup({ delay: null });
    let down = false;
    const client = makeClient({
      listToolTags: vi.fn(() =>
        down
          ? Promise.reject(new ApiError('tags down', 502))
          : Promise.resolve(schedulableTags('run_report')),
      ),
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(within(dialog).getByRole('combobox', { name: 'Tool' })).toBeEnabled();
    });
    await user.type(within(dialog).getByLabelText('Name'), 'nightly');
    down = true;
    refocusWindow();
    expect(
      await within(dialog).findByText(/^Could not refresh this form: tags down/),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Name')).toHaveValue('nightly');
  });
});

describe('AddScheduleDialog — the overlay read', () => {
  it("says a failed overlay read with the server's text, and reads it again on Retry", async () => {
    const user = userEvent.setup({ delay: null });
    const listToolMeta = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('overlay down', 502))
      .mockResolvedValue({ folders: [], meta: [] });
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
      listToolMeta,
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });
    const dialog = await screen.findByRole('dialog');

    const failure = 'Overlay tags are unavailable: overlay down';
    expect(await within(dialog).findByText(failure)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(within(dialog).queryByText(failure)).toBeNull();
    });
    expect(listToolMeta).toHaveBeenCalledTimes(2);
  });
});

describe('AddScheduleDialog — the subject targets read', () => {
  it("says a failed opening read with the server's text, and reads it again on Retry", async () => {
    const user = userEvent.setup({ delay: null });
    const listConversationRoutes = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('routes are unreadable', 502))
      .mockResolvedValue({ items: [{ target_kind: 'agent', target_name: 'assistant' }], total: 1 });
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
      listConversationRoutes,
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });
    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByRole('button', { name: 'Subject (optional)' }));
    expect(await within(dialog).findByText('routes are unreadable')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await user.click(await within(dialog).findByRole('combobox', { name: 'Target' }));
    expect(await screen.findByRole('option', { name: 'agent · assistant' })).toBeInTheDocument();
  });
});

describe('AddScheduleDialog — kwargs validation', () => {
  it('blocks malformed JSON kwargs with a message and never calls addSchedule', async () => {
    const user = userEvent.setup({ delay: null });
    const addSchedule = vi.fn();
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
      addSchedule,
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name'), 'nightly-report');
    await pickTool(user, dialog, 'run_report');
    await user.type(within(dialog).getByLabelText('Cron expression'), '0 2 * * *');

    const kwargs = within(dialog).getByLabelText('Tool arguments');
    await user.clear(kwargs);
    await user.type(kwargs, '{{not json');

    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

    expect(within(dialog).getByText(/Tool arguments must be valid JSON/)).toBeInTheDocument();
    expect(addSchedule).not.toHaveBeenCalled();
  });

  it('blocks a non-object (scalar) kwargs payload with a message', async () => {
    const user = userEvent.setup({ delay: null });
    const addSchedule = vi.fn();
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
      addSchedule,
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name'), 'nightly-report');
    await pickTool(user, dialog, 'run_report');
    await user.type(within(dialog).getByLabelText('Cron expression'), '0 2 * * *');

    const kwargs = within(dialog).getByLabelText('Tool arguments');
    await user.clear(kwargs);
    // Valid JSON, but a scalar rather than an object — must be rejected, not coerced.
    await user.type(kwargs, '42');

    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

    expect(within(dialog).getByText('Tool arguments must be a JSON object.')).toBeInTheDocument();
    expect(addSchedule).not.toHaveBeenCalled();
  });
});

describe('AddScheduleDialog — required-field guards', () => {
  it('shows every missing-field error and does not submit an empty form', async () => {
    const user = userEvent.setup({ delay: null });
    const addSchedule = vi.fn();
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
      addSchedule,
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

    expect(within(dialog).getByText('A name is required.')).toBeInTheDocument();
    expect(within(dialog).getByText('A tool is required.')).toBeInTheDocument();
    expect(within(dialog).getByText('A cron expression is required.')).toBeInTheDocument();
    expect(addSchedule).not.toHaveBeenCalled();
  });

  it('rejects a cron expression of the wrong length with the field message', async () => {
    const user = userEvent.setup({ delay: null });
    const addSchedule = vi.fn();
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
      addSchedule,
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name'), 'nightly-report');
    await pickTool(user, dialog, 'run_report');
    await user.type(within(dialog).getByLabelText('Cron expression'), '0 2 * *');

    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

    expect(
      within(dialog).getByText(
        'Use 5 fields (minute hour day-of-month month day-of-week). For a pace in seconds, choose Interval.',
      ),
    ).toBeInTheDocument();
    expect(addSchedule).not.toHaveBeenCalled();
  });

  it('rejects a non-positive interval with a message', async () => {
    const user = userEvent.setup({ delay: null });
    const addSchedule = vi.fn();
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('sync')),
      addSchedule,
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name'), 'hourly-sync');
    await pickTool(user, dialog, 'sync');
    await user.click(within(dialog).getByRole('radio', { name: 'Interval' }));
    await user.type(within(dialog).getByRole('spinbutton'), '0');

    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

    expect(within(dialog).getByText('Enter a positive number of seconds.')).toBeInTheDocument();
    expect(addSchedule).not.toHaveBeenCalled();
  });

  it('sends nothing while the interval is no number, and says so at its field', async () => {
    const user = userEvent.setup({ delay: null });
    const addSchedule = vi.fn();
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('sync')),
      addSchedule,
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name'), 'hourly-sync');
    await pickTool(user, dialog, 'sync');
    await user.click(within(dialog).getByRole('radio', { name: 'Interval' }));
    const interval = within(dialog).getByRole('spinbutton');
    await user.type(interval, '3600');
    // A browser reads a text that is no number as empty, and tells it so.
    Object.defineProperty(interval, 'validity', { configurable: true, value: { badInput: true } });
    fireEvent.input(interval, { target: { value: '' } });
    const create = within(dialog).getByRole('button', { name: 'Create schedule' });
    expect(create).toHaveAttribute('aria-disabled', 'true');
    await user.click(create);
    expect(interval).toHaveAccessibleDescription(/Enter a number$/);
    expect(addSchedule).not.toHaveBeenCalled();
  });
});

describe('AddScheduleDialog — mutation states', () => {
  it('holds the submit and reads "Creating schedule…" while the mutation is in flight', async () => {
    const user = userEvent.setup({ delay: null });
    const onClose = vi.fn();
    const pending = deferred<unknown>();
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
      addSchedule: vi.fn().mockReturnValue(pending.promise),
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={onClose} />, {
      client,
      projection: gateOffProjection(),
    });

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name'), 'nightly-report');
    await pickTool(user, dialog, 'run_report');
    await user.type(within(dialog).getByLabelText('Cron expression'), '0 2 * * *');

    const submit = within(dialog).getByRole('button', { name: 'Create schedule' });
    await user.click(submit);

    await waitFor(() => {
      expect(submit).toHaveAttribute('aria-disabled', 'true');
    });
    expect(submit).toHaveAccessibleName('Creating schedule…');
    expect(within(dialog).getByRole('status')).toHaveTextContent(/^Creating schedule…$/);
    expect(onClose).not.toHaveBeenCalled();

    // Settle the mutation so the dialog closes and no state update dangles.
    pending.resolve({});
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('surfaces a rejected mutation as a loud error and keeps the dialog open', async () => {
    const user = userEvent.setup({ delay: null });
    const onClose = vi.fn();
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
      addSchedule: vi.fn().mockRejectedValue(new ApiError('schedule name already exists', 409)),
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={onClose} />, {
      client,
      projection: gateOffProjection(),
    });

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name'), 'nightly-report');
    await pickTool(user, dialog, 'run_report');
    await user.type(within(dialog).getByLabelText('Cron expression'), '0 2 * * *');

    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

    expect(await within(dialog).findByText('schedule name already exists')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    // The submit re-enables so the operator can correct and retry.
    expect(within(dialog).getByRole('button', { name: 'Create schedule' })).toBeEnabled();
  });
});

describe('AddScheduleDialog — tools list error', () => {
  it('replaces the tool picker with a retryable error when the tool tags read fails', async () => {
    const user = userEvent.setup({ delay: null });
    const listToolTags = vi.fn().mockRejectedValue(new ApiError('tools unavailable', 500));
    const client = makeClient({ listToolTags });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('tools unavailable')).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: 'Tool' })).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    expect(listToolTags).toHaveBeenCalledTimes(2);
  });
});

describe('AddScheduleDialog — hidden-tool exclusion', () => {
  it('excludes an EFFECTIVE-hidden tool, keeping an overlay-`false` unhidden one', async () => {
    // `secret_task` is plugin-hidden with no overlay opinion → excluded. `open_task`
    // is plugin-hidden but the overlay forces it visible (`hidden: false`) → offered.
    // Each tool is served schedulable, so the exclusion is tested on tools the picker offers.
    const user = userEvent.setup({ delay: null });
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue([
        {
          name: 'run_report',
          description: null,
          tags: [],
          hidden: false,
          badges: [],
          owner: null,
          schedulable: true,
        },
        {
          name: 'secret_task',
          description: null,
          tags: [],
          hidden: true,
          badges: [],
          owner: null,
          schedulable: true,
        },
        {
          name: 'open_task',
          description: null,
          tags: [],
          hidden: true,
          badges: [],
          owner: null,
          schedulable: true,
        },
      ]),
      listToolMeta: vi.fn().mockResolvedValue({
        folders: [],
        meta: [
          { tool_name: 'open_task', display_name: null, folder_id: null, tags: [], hidden: false },
        ],
      }),
      addSchedule: vi.fn(),
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    await openToolPicker(user, dialog);

    expect(await screen.findByRole('option', { name: 'run_report' })).toBeInTheDocument();
    // The overlay UNHIDES the plugin-hidden `open_task`, so it IS offered.
    expect(screen.getByRole('option', { name: 'open_task' })).toBeInTheDocument();
    // The effective-hidden `secret_task` is absent from the picker.
    expect(screen.queryByRole('option', { name: 'secret_task' })).toBeNull();
  });
});

describe('AddScheduleDialog — nothing schedulable', () => {
  it('states that no tool can be scheduled in place of the picker, with the schedulable explanation', async () => {
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue([
        {
          name: 'run_report',
          description: null,
          tags: [],
          hidden: false,
          badges: [],
          owner: null,
          schedulable: false,
        },
      ]),
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('No tool can be scheduled.')).toHaveAttribute(
      'role',
      'status',
    );
    expect(within(dialog).queryByRole('combobox', { name: 'Tool' })).toBeNull();
    expect(
      within(dialog).getByText(
        'A tool can be scheduled once it carries the schedule_task extension: set it under Edit extension sets on the Tools page.',
      ),
    ).toBeInTheDocument();
  });
});

describe('AddScheduleDialog — display names', () => {
  it('labels a picker option "Display (raw)" from the tool-meta overlay', async () => {
    const user = userEvent.setup({ delay: null });
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('sync')),
    });
    renderWithProviders(
      <StaticToolDisplayNamesProvider names={{ sync: 'Nightly Sync' }}>
        <AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />
      </StaticToolDisplayNamesProvider>,
      { client },
    );

    const dialog = await screen.findByRole('dialog');
    await openToolPicker(user, dialog);
    expect(await screen.findByRole('option', { name: 'Nightly Sync (sync)' })).toBeInTheDocument();
  });
});

describe('AddScheduleDialog — tool descriptions', () => {
  it('finds a tool by a word of its declared description', async () => {
    const user = userEvent.setup({ delay: null });
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue([
        ...schedulableTags('run_report'),
        {
          name: 'sync',
          description: 'Mirrors the remote folder',
          tags: [],
          badges: [],
          hidden: false,
          owner: null,
          schedulable: true,
        },
      ]),
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    await openToolPicker(user, dialog);
    await user.type(screen.getByRole('combobox', { name: 'Search tools' }), 'mirrors');

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveAccessibleName('sync');
    expect(options[0]).toHaveAccessibleDescription('Mirrors the remote folder');
  });
});

describe('AddScheduleDialog — declared badges', () => {
  it('shows the SELECTED tool declared badges (native ∪ overlay) as read-only chips', async () => {
    // `network` is plugin-declared; `audited` is an operator overlay badge. The picker
    // shows their merged, deduped, sorted union beneath the chosen tool.
    const user = userEvent.setup({ delay: null });
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue([
        {
          name: 'sync',
          description: null,
          tags: [],
          badges: ['network'],
          hidden: false,
          owner: null,
          schedulable: true,
        },
      ]),
      listToolMeta: vi.fn().mockResolvedValue({
        folders: [],
        meta: [
          {
            tool_name: 'sync',
            display_name: null,
            folder_id: null,
            tags: [],
            badges: ['audited'],
            hidden: null,
          },
        ],
      }),
    });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    // No selection yet → no chips.
    expect(within(dialog).queryByTestId('tool-picker-badges')).toBeNull();

    await pickTool(user, dialog, 'sync');

    const badges = await within(dialog).findByTestId('tool-picker-badges');
    expect(badges).toHaveTextContent('network');
    expect(badges).toHaveTextContent('audited');
  });
});

describe('AddScheduleDialog — close paths', () => {
  it('calls onClose when Cancel is clicked', async () => {
    const user = userEvent.setup({ delay: null });
    const onClose = vi.fn();
    const client = makeClient({ listToolTags: vi.fn().mockResolvedValue(schedulableTags()) });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={onClose} />, { client });

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when the dialog is dismissed with Escape', async () => {
    const user = userEvent.setup({ delay: null });
    const onClose = vi.fn();
    const client = makeClient({ listToolTags: vi.fn().mockResolvedValue(schedulableTags()) });
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={onClose} />, { client });

    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});

describe('AddScheduleDialog — execution-key binding', () => {
  const forbiddenKeys = (): Promise<never> => Promise.reject(new ApiError('forbidden', 403));

  async function fillSchedule(
    user: UserEvent,
    dialog: HTMLElement,
    { startJq = true }: { readonly startJq?: boolean } = {},
  ): Promise<void> {
    await user.type(within(dialog).getByLabelText('Name'), 'nightly-report');
    await pickTool(user, dialog, 'run_report');
    await user.type(within(dialog).getByLabelText('Cron expression'), '0 2 * * *');
    if (startJq) await user.type(within(dialog).getByRole('textbox', { name: 'Start' }), '.id');
  }

  const BLANK_KEY_REFUSAL = 'a schedule needs a key to run as: set runs_as';

  /** A refusal of the save naming the request-body `member`. */
  const refusalNaming = (text: string, member: string) =>
    new ApiError(text, 400, undefined, undefined, { error: text, field: member });

  function keyClient(
    listTokensPayload: ApiClient['listTokensPayload'],
    addSchedule = vi.fn().mockResolvedValue({}),
  ) {
    const client = makeClient({
      listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
      listTokensPayload,
      addSchedule,
    });
    return { client, addSchedule };
  }

  it(
    'access control off: no key field; a door-contract create carries no runs_as',
    async () => {
      const user = userEvent.setup({ delay: null });
      const { client, addSchedule } = keyClient(vi.fn().mockResolvedValue([]));
      renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, {
        client,
        projection: gateOffProjection(),
      });

      const dialog = await screen.findByRole('dialog');
      await fillSchedule(user, dialog);
      expect(within(dialog).queryByText('Runs as')).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

      await waitFor(() => {
        expect(addSchedule).toHaveBeenCalledOnce();
      });
      expect(addSchedule.mock.calls[0]?.[0]).not.toHaveProperty('runs_as');
      expect(client.listTokensPayload).not.toHaveBeenCalled();
    },
    SUBMIT_FLOW_TIMEOUT_MS,
  );

  it(
    'access control off: a create with no door contract carries no runs_as',
    async () => {
      const user = userEvent.setup({ delay: null });
      const { client, addSchedule } = keyClient(vi.fn().mockResolvedValue([]));
      renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, {
        client,
        projection: gateOffProjection(),
      });

      const dialog = await screen.findByRole('dialog');
      await fillSchedule(user, dialog, { startJq: false });
      await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

      await waitFor(() => {
        expect(addSchedule).toHaveBeenCalledOnce();
      });
      expect(addSchedule.mock.calls[0]?.[0]).not.toHaveProperty('runs_as');
    },
    SUBMIT_FLOW_TIMEOUT_MS,
  );

  for (const [label, read] of [
    ['an empty key list', () => vi.fn().mockResolvedValue([])],
    ['a refused key list', () => vi.fn().mockImplementation(forbiddenKeys)],
  ] as const) {
    it(
      `a key session over ${label} creates as its own identity`,
      async () => {
        const user = userEvent.setup({ delay: null });
        const { client, addSchedule } = keyClient(read());
        renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, {
          client,
          projection: keySessionProjection(),
        });

        const dialog = await screen.findByRole('dialog');
        await fillSchedule(user, dialog);
        const picker = within(dialog).getByRole('combobox', { name: 'Runs as' });
        await waitFor(() => {
          expect(picker).toBeEnabled();
        });
        await user.click(picker);
        await user.click(
          await screen.findByRole('option', { name: "alice-key — this session's identity" }),
        );
        await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

        await waitFor(() => {
          expect(addSchedule).toHaveBeenCalledOnce();
        });
        expect(addSchedule.mock.calls[0]?.[0]).toMatchObject({ runs_as: 'alice-key' });
      },
      SUBMIT_FLOW_TIMEOUT_MS,
    );

    it(
      `a key session over ${label} with the key left blank sends no key and shows the server's refusal under the picker`,
      async () => {
        const user = userEvent.setup({ delay: null });
        const { client, addSchedule } = keyClient(
          read(),
          vi.fn().mockRejectedValue(refusalNaming(BLANK_KEY_REFUSAL, 'runs_as')),
        );
        renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, {
          client,
          projection: keySessionProjection(),
        });

        const dialog = await screen.findByRole('dialog');
        await fillSchedule(user, dialog);
        await waitFor(() => {
          expect(within(dialog).getByRole('combobox', { name: 'Runs as' })).toBeEnabled();
        });
        await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

        await waitFor(() => {
          expect(addSchedule).toHaveBeenCalledOnce();
        });
        expect(addSchedule.mock.calls[0]?.[0]).not.toHaveProperty('runs_as');
        expect(await within(dialog).findByText(BLANK_KEY_REFUSAL)).toBeInTheDocument();
        expect(
          within(dialog).getByRole('combobox', { name: 'Runs as' }),
        ).toHaveAccessibleDescription(expect.stringContaining(BLANK_KEY_REFUSAL) as string);
        expect(within(dialog).getAllByText(BLANK_KEY_REFUSAL)).toHaveLength(1);
      },
      SUBMIT_FLOW_TIMEOUT_MS,
    );
  }

  it(
    'after the refusal, a submit with a key picked and no name shows the name error, and the refusal nowhere',
    async () => {
      const user = userEvent.setup({ delay: null });
      const { client, addSchedule } = keyClient(
        vi.fn().mockResolvedValue([]),
        vi.fn().mockRejectedValue(refusalNaming(BLANK_KEY_REFUSAL, 'runs_as')),
      );
      renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, {
        client,
        projection: keySessionProjection(),
      });

      const dialog = await screen.findByRole('dialog');
      await fillSchedule(user, dialog);
      const picker = within(dialog).getByRole('combobox', { name: 'Runs as' });
      await waitFor(() => {
        expect(picker).toBeEnabled();
      });
      await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));
      expect(await within(dialog).findByText(BLANK_KEY_REFUSAL)).toBeInTheDocument();

      await user.click(picker);
      await user.click(
        await screen.findByRole('option', { name: "alice-key — this session's identity" }),
      );
      await user.clear(within(dialog).getByLabelText('Name'));
      await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

      expect(within(dialog).getByLabelText('Name')).toHaveAccessibleDescription(
        expect.stringContaining('A name is required.') as string,
      );
      expect(
        within(dialog).getByRole('combobox', { name: 'Runs as' }),
      ).not.toHaveAccessibleDescription(expect.stringContaining(BLANK_KEY_REFUSAL) as string);
      expect(within(dialog).queryByText(BLANK_KEY_REFUSAL)).not.toBeInTheDocument();
      expect(
        within(dialog)
          .getAllByRole('alert')
          .map((alert) => alert.textContent),
      ).toEqual(['A name is required.']);
      expect(addSchedule).toHaveBeenCalledOnce();
    },
    SUBMIT_FLOW_TIMEOUT_MS,
  );

  it(
    'shows a refusal naming another member under the form, not under the picker',
    async () => {
      const user = userEvent.setup({ delay: null });
      const refusal = 'tool_kwargs names an argument run_report does not take';
      const { client } = keyClient(
        vi.fn().mockResolvedValue([]),
        vi.fn().mockRejectedValue(refusalNaming(refusal, 'tool_kwargs')),
      );
      renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, {
        client,
        projection: keySessionProjection(),
      });

      const dialog = await screen.findByRole('dialog');
      await fillSchedule(user, dialog);
      await waitFor(() => {
        expect(within(dialog).getByRole('combobox', { name: 'Runs as' })).toBeEnabled();
      });
      await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

      expect(await within(dialog).findByText(refusal)).toBeInTheDocument();
      expect(
        within(dialog).getByRole('combobox', { name: 'Runs as' }),
      ).not.toHaveAccessibleDescription(expect.stringContaining(refusal) as string);
    },
    SUBMIT_FLOW_TIMEOUT_MS,
  );

  it('an account session over an empty key list reads the account note', async () => {
    const { client } = keyClient(vi.fn().mockResolvedValue([]));
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, {
      client,
      projection: accountSessionProjection(),
    });

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText(
        'No api keys of yours are listed. You are signed in as an account, not an api key, so your own identity cannot be picked here. Mint a key on the settings API-keys tab first.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: 'Runs as' })).toBeNull();
  });

  it('a refused key list shows the no-grant note with no Retry; an account session gets no option', async () => {
    const { client } = keyClient(vi.fn().mockImplementation(forbiddenKeys));
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, {
      client,
      projection: accountSessionProjection(),
    });

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText(
        'This session cannot list api keys. Picking one needs read access to GET /api/auth/tokens-payload; ask an administrator to grant it.',
      ),
    ).toHaveAttribute('role', 'status');
    expect(within(dialog).queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(within(dialog).queryByRole('combobox', { name: 'Runs as' })).toBeNull();
  });

  it('with no projection the key field is pending and the key list is not read', async () => {
    const { client } = keyClient(vi.fn().mockResolvedValue([]));
    renderWithProviders(<AddScheduleDialog onFailed={vi.fn()} onClose={vi.fn()} />, { client });

    const dialog = await screen.findByRole('dialog');
    const picker = within(dialog).getByRole('combobox', { name: 'Runs as' });
    expect(picker).toBeDisabled();
    expect(picker).toHaveTextContent('Loading keys…');
    expect(client.listTokensPayload).not.toHaveBeenCalled();
  });
});
