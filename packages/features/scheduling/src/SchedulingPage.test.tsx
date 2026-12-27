/**
 * Behavioural tests for the scheduling feature: the table render, the untrusted-
 * content escaping pin, add-dialog client-side validation + submit body, the
 * delete-confirm flow, the dedicated 501 "needs a backend" empty state, and the
 * loud error surface for any other failure. The client is stubbed via `makeClient`.
 */
// The add-dialog flows here are typing-heavy; userEvent runs without its inter-key
// delay so a loaded runner cannot push a keystroke chain past the suite timeout, and
// no timer-scheduled keystroke can outlive its test to leak into the next. No
// assertion depends on typing cadence.
import { ApiError, ApiSchemaError } from '@tai42/api-client';
import { refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SchedulingPage } from './SchedulingPage';
import {
  accountSessionProjection,
  clickWhenInteractable,
  gateOffProjection,
  makeClient,
  renderWithProviders,
  schedulableTags,
  schedule,
} from './test-utils';

/** The datetime tool is unavailable in most tests; a 501 keeps its note out of the way. */
function serverTime501(): () => Promise<never> {
  return vi.fn().mockRejectedValue(new ApiError('no server time', 501));
}

/**
 * Open the shared `ToolPicker` (a Radix combobox). Its trigger is `disabled` until
 * `listToolTags` resolves, so the open is gated on it being ENABLED — the real ready
 * signal — rather than on incidental timer slack.
 */
async function openToolPicker(user: UserEvent, dialog: HTMLElement): Promise<void> {
  const combobox = within(dialog).getByRole('combobox', { name: 'Tool' });
  await waitFor(() => {
    expect(combobox).toBeEnabled();
  });
  await user.click(combobox);
}

// The full dialog submit mounts the radix dialog, the tool picker and the typed
// fields in one pass — correct but heavy, so CI contention alone can exceed the
// default test budget. The ceiling bounds runner slowness, never the assertions.
const SUBMIT_FLOW_TIMEOUT_MS = 15_000;

describe('SchedulingPage — table', () => {
  it('renders schedules from the list', async () => {
    const client = makeClient({
      listSchedules: vi.fn().mockResolvedValue([
        schedule({ name: 'nightly-report', enabled: true }),
        schedule({
          name: 'hourly-sync',
          enabled: false,
          cadence: { kind: 'interval', every: 3600, relative: false },
          target_name: 'sync',
        }),
        schedule({
          name: 'drifting',
          cadence: { kind: 'interval', every: 60, relative: true },
          target_name: 'sync',
        }),
      ]),
      getServerDateTime: serverTime501(),
    });
    renderWithProviders(<SchedulingPage search={{}} />, { client });

    await waitFor(() => {
      expect(screen.getByText('nightly-report')).toBeInTheDocument();
    });
    // The page header is the SDK PageHeader; its h1 name stays verbatim.
    expect(screen.getByRole('heading', { level: 1, name: 'Scheduling' })).toBeInTheDocument();
    expect(screen.getByText('run_report')).toBeInTheDocument();
    // Every table is inside a `ScrollRegion`: a bare table on a 320 px page
    // widens the document instead of scrolling inside its own box.
    for (const table of document.querySelectorAll('table')) {
      expect(table.closest('.tai-scroll-region')).not.toBeNull();
    }
    expect(screen.getByText('Cron: 0 2 * * *')).toBeInTheDocument();
    expect(screen.getByText('Every 3600s')).toBeInTheDocument();
    expect(screen.getByText('Every 60s (relative)')).toBeInTheDocument();
    expect(screen.getAllByText('Active')).toHaveLength(3);
    expect(screen.getByText('Disabled')).toBeInTheDocument();
  });

  it('escapes untrusted name/tool/kwargs content (no script element)', async () => {
    const xss = "<script>window.__xss='pwned'</script>";
    const client = makeClient({
      listSchedules: vi
        .fn()
        .mockResolvedValue([
          schedule({ name: xss, target_name: xss, error: { message: xss, at_iso: null } }),
        ]),
      getServerDateTime: serverTime501(),
    });
    const { container } = renderWithProviders(<SchedulingPage search={{}} />, { client });

    await waitFor(() => {
      expect(screen.getAllByText(xss).length).toBeGreaterThan(0);
    });
    expect(container.querySelector('script')).toBeNull();
    // The name and the tool both surface as literal text.
    expect(screen.getAllByText(xss).length).toBeGreaterThanOrEqual(2);
  });

  it('marks a row carrying a backend error with an Error badge whose tooltip names it', async () => {
    const client = makeClient({
      listSchedules: vi.fn().mockResolvedValue([
        schedule({ name: 'healthy' }),
        schedule({
          name: 'stuck',
          error: { message: 'probe failed', at_iso: '2026-10-12T09:00:00+00:00' },
        }),
      ]),
      getServerDateTime: serverTime501(),
    });
    renderWithProviders(<SchedulingPage search={{}} />, { client });

    const trigger = await screen.findByTestId('schedule-error-badge');
    expect(screen.getAllByTestId('schedule-error-badge')).toHaveLength(1);
    expect(trigger.closest('tr')).toHaveTextContent('stuck');
    expect(within(trigger).getByText('Error')).toHaveAttribute('data-variant', 'warning');
    // Keyboard reachable: focusing the badge opens the error's message and time.
    trigger.focus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'probe failed — 2026-10-12T09:00:00+00:00',
    );
  });

  it('shows the server clock when the datetime tool is available', async () => {
    const client = makeClient({
      listSchedules: vi.fn().mockResolvedValue([]),
      getServerDateTime: vi
        .fn()
        .mockResolvedValue({ utc: { date: '2026-07-05', time: '12:00:00' } }),
    });
    renderWithProviders(<SchedulingPage search={{}} />, { client });

    await waitFor(() => {
      expect(screen.getByText('2026-07-05 12:00:00')).toBeInTheDocument();
    });
  });

  it('reads the server time again with the list on Refresh, and says it is of the last refresh', async () => {
    const user = userEvent.setup({ delay: null });
    const listSchedules = vi.fn().mockResolvedValue([]);
    const client = makeClient({
      listSchedules,
      getServerDateTime: vi
        .fn()
        .mockResolvedValueOnce({ utc: { date: '2026-07-05', time: '12:00:00' } })
        .mockResolvedValue({ utc: { date: '2026-07-05', time: '12:07:30' } }),
    });
    renderWithProviders(<SchedulingPage search={{}} />, { client });
    const time = await screen.findByText('2026-07-05 12:00:00');
    expect(time.parentElement).toHaveTextContent(
      'Server time (UTC) at the last refresh: 2026-07-05 12:00:00',
    );

    await user.click(await screen.findByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText('2026-07-05 12:07:30')).toBeInTheDocument();
    expect(listSchedules).toHaveBeenCalledTimes(2);
  });

  it('shows a "server time unavailable" note when the datetime tool 501s', async () => {
    const client = makeClient({
      listSchedules: vi.fn().mockResolvedValue([]),
      getServerDateTime: serverTime501(),
    });
    renderWithProviders(<SchedulingPage search={{}} />, { client });

    await waitFor(() => {
      expect(screen.getByText('Server time unavailable.')).toBeInTheDocument();
    });
  });
});

describe('SchedulingPage — a failed re-read', () => {
  it("keeps the schedules and says it on the page's one line, under its header", async () => {
    const client = makeClient({
      listSchedules: vi
        .fn()
        .mockResolvedValueOnce([schedule({ name: 'nightly-report' })])
        .mockRejectedValue(new ApiError('schedules down', 502)),
      getServerDateTime: serverTime501(),
    });
    renderWithProviders(<SchedulingPage search={{}} />, { client });
    expect(await screen.findByText('nightly-report')).toBeInTheDocument();
    refocusWindow();
    const line = await screen.findByText('Could not refresh scheduling: schedules down');
    const heading = screen.getByRole('heading', { level: 1, name: 'Scheduling' });
    expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/^Could not refresh/)).toHaveLength(1);
    expect(screen.getByText('nightly-report')).toBeInTheDocument();
  });
  it("says a backend gone on a re-read by its own empty state, never on the page's line", async () => {
    const client = makeClient({
      listSchedules: vi
        .fn()
        .mockResolvedValueOnce([schedule({ name: 'nightly-report' })])
        .mockRejectedValue(new ApiError('no backend', 501)),
      getServerDateTime: serverTime501(),
    });
    renderWithProviders(<SchedulingPage search={{}} />, { client });
    expect(await screen.findByText('nightly-report')).toBeInTheDocument();
    refocusWindow();
    expect(await screen.findByText('Scheduling needs a backend plugin')).toBeInTheDocument();
    expect(screen.queryByText(/^Could not refresh/)).toBeNull();
  });

  it("says the server clock gone on a re-read by its own note, never on the page's line", async () => {
    const client = makeClient({
      listSchedules: vi.fn().mockResolvedValue([]),
      getServerDateTime: vi
        .fn()
        .mockResolvedValueOnce({ utc: { date: '2026-07-05', time: '12:00:00' } })
        .mockRejectedValue(new ApiError('no server time', 501)),
    });
    renderWithProviders(<SchedulingPage search={{}} />, { client });
    expect(await screen.findByText('2026-07-05 12:00:00')).toBeInTheDocument();
    refocusWindow();
    expect(await screen.findByText('Server time unavailable.')).toBeInTheDocument();
    expect(screen.queryByText(/^Could not refresh/)).toBeNull();
  });
});

describe('SchedulingPage — no-backend + error states', () => {
  it('renders the dedicated empty state (not an error) on a 501 list', async () => {
    const client = makeClient({
      listSchedules: vi.fn().mockRejectedValue(new ApiError('no backend', 501)),
      getServerDateTime: serverTime501(),
    });
    renderWithProviders(<SchedulingPage search={{}} />, { client });

    await waitFor(() => {
      expect(screen.getByText('Scheduling needs a backend plugin')).toBeInTheDocument();
    });
    expect(screen.queryByText('Retry')).toBeNull();
    expect(screen.queryByText('no backend')).toBeNull();
  });

  it('renders a loud error state on a zod schema mismatch (contract drift)', async () => {
    const client = makeClient({
      listSchedules: vi.fn().mockRejectedValue(new ApiSchemaError('/api/schedules', [])),
      getServerDateTime: serverTime501(),
    });
    renderWithProviders(<SchedulingPage search={{}} />, { client });

    await waitFor(() => {
      expect(screen.getByText(/did not match its expected schema/i)).toBeInTheDocument();
    });
    expect(screen.getByText('Retry')).toBeInTheDocument();
  });
});

describe(
  'SchedulingPage — add dialog',
  () => {
    it('blocks a submit with invalid kwargs JSON and never calls addSchedule', async () => {
      const user = userEvent.setup({ delay: null });
      const addSchedule = vi.fn();
      const client = makeClient({
        listSchedules: vi.fn().mockResolvedValue([]),
        getServerDateTime: serverTime501(),
        listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report')),
        addSchedule,
      });
      renderWithProviders(<SchedulingPage search={{}} />, {
        client,
        projection: gateOffProjection(),
      });

      await user.click(await screen.findByRole('button', { name: 'Add schedule' }));
      const dialog = await screen.findByRole('dialog');

      const kwargs = within(dialog).getByLabelText('Tool arguments');
      await user.clear(kwargs);
      await user.type(kwargs, '{{not json');

      await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }));

      expect(within(dialog).getByText(/Tool arguments must be valid JSON/)).toBeInTheDocument();
      expect(addSchedule).not.toHaveBeenCalled();
    });

    it('submits a valid schedule with the expected body', async () => {
      const user = userEvent.setup({ delay: null });
      const addSchedule = vi.fn().mockResolvedValue({});
      const client = makeClient({
        listSchedules: vi.fn().mockResolvedValue([]),
        getServerDateTime: serverTime501(),
        listToolTags: vi.fn().mockResolvedValue(schedulableTags('run_report', 'sync')),
        addSchedule,
      });
      renderWithProviders(<SchedulingPage search={{}} />, {
        client,
        projection: gateOffProjection(),
      });

      await user.click(await screen.findByRole('button', { name: 'Add schedule' }));
      const dialog = await screen.findByRole('dialog');

      await user.type(within(dialog).getByLabelText('Name'), 'nightly-report');

      // Pick a tool via the shared ToolPicker (Radix combobox).
      await openToolPicker(user, dialog);
      await user.click(await screen.findByRole('option', { name: 'run_report' }));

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
    });

    it('submits an interval schedule with an interval cadence', async () => {
      const user = userEvent.setup({ delay: null });
      const addSchedule = vi.fn().mockResolvedValue({});
      const client = makeClient({
        listSchedules: vi.fn().mockResolvedValue([]),
        getServerDateTime: serverTime501(),
        listToolTags: vi.fn().mockResolvedValue(schedulableTags('sync')),
        addSchedule,
      });
      renderWithProviders(<SchedulingPage search={{}} />, {
        client,
        projection: gateOffProjection(),
      });

      await user.click(await screen.findByRole('button', { name: 'Add schedule' }));
      const dialog = await screen.findByRole('dialog');

      await user.type(within(dialog).getByLabelText('Name'), 'hourly-sync');
      await openToolPicker(user, dialog);
      await user.click(await screen.findByRole('option', { name: 'sync' }));

      // Switch to the interval spec.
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
    });
  },
  SUBMIT_FLOW_TIMEOUT_MS,
);

describe('SchedulingPage — delete', () => {
  it('deletes a schedule after confirming', async () => {
    const user = userEvent.setup({ delay: null });
    const deleteSchedule = vi.fn().mockResolvedValue({});
    const client = makeClient({
      listSchedules: vi.fn().mockResolvedValue([schedule({ name: 'nightly-report' })]),
      getServerDateTime: serverTime501(),
      deleteSchedule,
    });
    renderWithProviders(<SchedulingPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await user.click(await screen.findByRole('button', { name: 'Delete schedule nightly-report' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Delete schedule')).toBeInTheDocument();

    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(deleteSchedule).toHaveBeenCalledWith('nightly-report');
    });
  });

  it('wears the ghost style on the per-row Delete, not filled danger', async () => {
    const client = makeClient({
      listSchedules: vi.fn().mockResolvedValue([schedule({ name: 'nightly-report' })]),
      getServerDateTime: serverTime501(),
    });
    renderWithProviders(<SchedulingPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    // Deleting a schedule is a routine row action: low-emphasis in the table; the danger
    // emphasis lives on the confirm dialog's Delete button.
    const rowDelete = await screen.findByRole('button', { name: 'Delete schedule nightly-report' });
    expect(rowDelete).toHaveClass('tai-btn-ghost');
    expect(rowDelete).not.toHaveClass('tai-btn-danger');
  });
});

describe('SchedulingPage — each row names its target', () => {
  const openSession = {
    id: 'ses-1',
    agent: 'assistant',
    agent_version: 3,
    state: 'idle',
    owner: 'alice',
    opened_at: '2026-12-01T09:00:00Z',
    expires_at: '2999-01-01T00:00:00Z',
  };

  function targetCell(name: string): HTMLElement {
    const row = screen.getByText(name).closest('tr');
    const cell = row === null ? undefined : within(row).getAllByRole('cell')[3];
    if (cell === undefined) throw new Error(`no target cell on the row of ${name}`);
    return cell;
  }

  it('names a tool, an agent, and a session read against the caller sessions', async () => {
    const listSessions = vi.fn().mockResolvedValue({ items: [openSession], total: 1 });
    const client = makeClient({
      listSchedules: vi
        .fn()
        .mockResolvedValue([
          schedule({ name: 'to-tool' }),
          schedule({ name: 'to-agent', target_kind: 'agent', target_name: 'assistant' }),
          schedule({ name: 'to-session', target_kind: 'session', target_name: 'ses-1' }),
          schedule({ name: 'theirs', target_kind: 'session', target_name: 'ses-2', owner: 'bob' }),
        ]),
      listSessions,
      getServerDateTime: serverTime501(),
    });
    renderWithProviders(<SchedulingPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    expect(await screen.findByRole('columnheader', { name: 'Target' })).toBeInTheDocument();
    expect(targetCell('to-tool')).toHaveTextContent('run_report');
    expect(targetCell('to-agent')).toHaveTextContent('Agent · assistant');
    await waitFor(() => {
      expect(targetCell('to-session')).toHaveTextContent('Session · assistant v3');
    });
    expect(within(targetCell('to-session')).getByRole('link')).toBeInTheDocument();
    expect(targetCell('theirs').textContent).toBe('Session');
    expect(listSessions).toHaveBeenCalledOnce();
  });

  it("says a failed sessions read with the server's text above the table", async () => {
    const client = makeClient({
      listSchedules: vi
        .fn()
        .mockResolvedValue([
          schedule({ name: 'to-session', target_kind: 'session', target_name: 'ses-1' }),
        ]),
      listSessions: vi.fn().mockRejectedValue(new ApiError('sessions down', 503)),
      getServerDateTime: serverTime501(),
    });
    renderWithProviders(<SchedulingPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    expect(
      await screen.findByText(
        "Your sessions could not be read, so a session target's state is not shown: sessions down",
        { exact: false },
      ),
    ).toBeInTheDocument();
    expect(targetCell('to-session')).toHaveTextContent('Session');
  });
});
