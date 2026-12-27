/**
 * Behavioural tests for the background-runs panel:
 *
 *  - the recent-runs list renders status chips (and an empty state);
 *  - an active run is polled to success and renders the typed result;
 *  - polling STOPS the moment the run is terminal (no further GETs);
 *  - the failed and lost states render their distinct surfaces;
 *  - a parked run renders its park answer by kind (the caller-ask list, or the user-only
 *    note), and a parked record whose stored answer the api-client refused shows the
 *    unreadable panel;
 *  - selecting a recent run shows that run's detail.
 */
import {
  ApiSchemaError,
  type ToolRunListItem,
  toolRunListItem,
  type ToolRunRecord,
  toolRunRecord,
} from '@tai42/api-client';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BackgroundRuns } from './BackgroundRuns';
import { POLL_INTERVAL_MS } from './backgroundRunsCommon';
import { decorBorderedControls, renderWithProviders, type StubApiClient } from './test-utils';

/** A list row as the client reads it: built through the published row schema. */
function listItem(over: Record<string, unknown> = {}): ToolRunListItem {
  return toolRunListItem.parse({
    run_id: 'r1',
    tool_name: 'echo',
    status: 'succeeded',
    started_at: 't1',
    ...over,
  });
}

/** A record of the given status as the client reads it: built through the record schema, the
 *  fields a status carries riding `over`. */
function record(over: Record<string, unknown> = {}): ToolRunRecord {
  return toolRunRecord.parse({
    run_id: 'r1',
    tool_name: 'echo',
    status: 'succeeded',
    started_at: 't1',
    ...over,
  });
}

const SUSPENDED = { interaction_id: 'u1', interaction_ids: ['u1'], caller_interaction_ids: [] };

describe('BackgroundRuns — recent list', () => {
  it('renders an empty state when the tool has no background runs', async () => {
    const client: StubApiClient = { listToolRuns: vi.fn().mockResolvedValue([]) };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" />, { client });

    expect(await screen.findByText('No background runs yet')).toBeInTheDocument();
  });

  it('lists recent runs with status chips (newest first, no result field)', async () => {
    const client: StubApiClient = {
      listToolRuns: vi
        .fn()
        .mockResolvedValue([
          listItem({ run_id: 'r2', status: 'running', started_at: 't2' }),
          listItem({ run_id: 'r1', status: 'succeeded', started_at: 't1' }),
        ]),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" />, { client });

    expect(await screen.findByText('r2')).toBeInTheDocument();
    expect(screen.getByText('r1')).toBeInTheDocument();
    expect(screen.getByText('Running')).toBeInTheDocument();
    expect(screen.getByText('Succeeded')).toBeInTheDocument();
  });

  it('surfaces a loud error state when the list request fails', async () => {
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockRejectedValue(new Error('boom: list failed')),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" />, { client });

    expect(await screen.findByRole('alert')).toHaveTextContent('boom: list failed');
  });

  it('renders the running chip as a NEUTRAL (pending) badge, never the crimson accent', async () => {
    // Crimson is the accent and never a status: a live run reads as pending (label +
    // spinner), so its chip must not take the accent (`primary`) variant.
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem({ status: 'running' })]),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" />, { client });

    const badge = await screen.findByText('Running');
    expect(badge).toHaveAttribute('data-variant', 'neutral');
    expect(badge).not.toHaveAttribute('data-variant', 'primary');
  });
  it('draws every run row with the contrast-safe border, never the decorative one', async () => {
    // `tokens.css`: the decorative border sits below 3:1 and may never be a
    // control's only boundary. Derived over the whole rendered panel.
    const client: StubApiClient = { listToolRuns: vi.fn().mockResolvedValue([listItem()]) };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" />, { client });

    await screen.findByText('r1');
    expect(decorBorderedControls(document.body)).toEqual([]);
  });
});

describe('BackgroundRuns — active run detail', () => {
  it('shows the succeeded result through the ResultViewer', async () => {
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem()]),
      getToolRun: vi
        .fn()
        .mockResolvedValue(
          record({ status: 'succeeded', result: { greeting: 'hi' }, finished_at: 't1b' }),
        ),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" activeRunId="r1" />, { client });

    const detail = await screen.findByTestId('tool-run-detail');
    expect(await within(detail).findByText('greeting:')).toBeInTheDocument();
    expect(within(detail).getByText('"hi"')).toBeInTheDocument();
  });

  it('renders the failed state with the error string', async () => {
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem({ status: 'failed' })]),
      getToolRun: vi
        .fn()
        .mockResolvedValue(record({ status: 'failed', error: 'kaboom', finished_at: 't1b' })),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" activeRunId="r1" />, { client });

    const detail = await screen.findByTestId('tool-run-detail');
    expect(within(detail).getByRole('alert')).toHaveTextContent('kaboom');
  });

  it("renders a failed terminal's outcome under the message", async () => {
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem({ status: 'failed' })]),
      getToolRun: vi.fn().mockResolvedValue(
        record({
          status: 'failed',
          error: 'tool run failed',
          outcome: { reason: 'the run stopped short' },
          finished_at: 't1b',
        }),
      ),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" activeRunId="r1" />, { client });

    const detail = await screen.findByTestId('tool-run-detail');
    expect(within(detail).getByRole('alert')).toHaveTextContent('tool run failed');
    const outcome = within(detail).getByTestId('tool-run-outcome');
    expect(within(outcome).getByRole('heading', { name: 'Outcome' })).toBeInTheDocument();
    expect(within(outcome).getByText('reason:')).toBeInTheDocument();
    expect(within(outcome).getByText('"the run stopped short"')).toBeInTheDocument();
  });

  it('renders a plain failure with its message and no outcome section', async () => {
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem({ status: 'failed' })]),
      getToolRun: vi
        .fn()
        .mockResolvedValue(record({ status: 'failed', error: 'kaboom', finished_at: 't1b' })),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" activeRunId="r1" />, { client });

    const detail = await screen.findByTestId('tool-run-detail');
    expect(within(detail).getByRole('alert')).toHaveTextContent('kaboom');
    expect(within(detail).queryByTestId('tool-run-outcome')).toBeNull();
  });

  it('renders a parsed failed record without an outcome as its message alone', async () => {
    // Through the record schema, as the client reads it: an absent outcome reads as the
    // published default (null), never as an outcome to show.
    const parsed = toolRunRecord.parse({
      run_id: 'r1',
      tool_name: 'echo',
      status: 'failed',
      started_at: 't1',
      finished_at: 't1b',
      error: 'kaboom',
    });
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem({ status: 'failed' })]),
      getToolRun: vi.fn().mockResolvedValue(parsed),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" activeRunId="r1" />, { client });

    const detail = await screen.findByTestId('tool-run-detail');
    expect(within(detail).getByRole('alert')).toHaveTextContent('kaboom');
    expect(within(detail).queryByTestId('tool-run-outcome')).toBeNull();
    expect(within(detail).queryByRole('heading', { name: 'Outcome' })).toBeNull();
  });

  it('renders the distinct lost explanation', async () => {
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem({ status: 'lost' })]),
      getToolRun: vi.fn().mockResolvedValue(record({ status: 'lost', finished_at: 't1b' })),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" activeRunId="r1" />, { client });

    const lost = await screen.findByTestId('tool-run-lost');
    expect(lost).toHaveTextContent(/server restarted while this run was executing/i);
    // The panel is the design system's published warn surface, not a local formula:
    // hand-rolled copies drifted to three background recipes and two paddings.
    // (jsdom evaluates no CSS — what is pinned is which surface owns the styling.)
    expect(lost).toHaveClass('tai-warn-state');
    expect(lost.getAttribute('style')).toBeNull();
  });

  it('renders a caller-ask park as the read-only asks list', async () => {
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem({ status: 'parked' })]),
      getToolRun: vi.fn().mockResolvedValue(
        record({
          status: 'parked',
          finished_at: 't1b',
          result: {
            kind: 'asks',
            asks: [{ id: 'ask-1', status: 'asking', to: 'caller', question: 'Approve the run?' }],
            suspended: SUSPENDED,
          },
        }),
      ),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" activeRunId="r1" />, { client });

    const detail = await screen.findByTestId('tool-run-detail');
    expect(within(detail).getByText('Parked')).toBeInTheDocument();
    const list = within(detail).getByTestId('asks-list');
    expect(within(list).getByText('Approve the run?')).toBeInTheDocument();
    expect(within(list).getByLabelText('Ask id ask-1')).toBeInTheDocument();
  });

  it('renders a park with no question for the caller as its note', async () => {
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem({ status: 'parked' })]),
      getToolRun: vi.fn().mockResolvedValue(
        record({
          status: 'parked',
          finished_at: 't1b',
          result: { kind: 'parked', suspended: SUSPENDED },
        }),
      ),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" activeRunId="r1" />, { client });

    const detail = await screen.findByTestId('tool-run-detail');
    expect(within(detail).getByText('Parked')).toBeInTheDocument();
    expect(within(detail).getByTestId('tool-run-parked-note')).toHaveTextContent(
      'This run is waiting. It has no question for its caller to answer here. If it asked a person a question, that question is answered in Interactions.',
    );
    expect(within(detail).queryByTestId('asks-list')).not.toBeInTheDocument();
  });

  it('shows the unreadable panel for a parked record whose stored answer was refused', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem({ status: 'parked' })]),
      getToolRun: vi.fn().mockRejectedValue(
        new ApiSchemaError('/api/tool-runs/r1', [
          {
            code: 'invalid_union',
            path: ['result', 'kind'],
            message: 'Invalid discriminator value',
          },
        ]),
      ),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" activeRunId="r1" />, { client });

    const panel = await screen.findByTestId('tool-run-answer-unreadable');
    expect(panel).toHaveTextContent(
      "This parked run's stored answer is in an older format and cannot be shown. The record expires on its own.",
    );
    await user.click(within(panel).getByText('Details'));
    expect(within(panel).getByText('result.kind: Invalid discriminator value')).toBeVisible();
  });

  it('shows any other refused record read as the loud error state', async () => {
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem()]),
      getToolRun: vi
        .fn()
        .mockRejectedValue(
          new ApiSchemaError('/api/tool-runs/r1', [
            { code: 'invalid_type', path: ['started_at'], message: 'Required' },
          ]),
        ),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" activeRunId="r1" />, { client });

    expect(await screen.findByRole('alert')).toHaveTextContent(/did not match its expected schema/);
    expect(screen.queryByTestId('tool-run-answer-unreadable')).toBeNull();
  });

  it('selects a recent run and shows its detail on click', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem({ run_id: 'r9', status: 'succeeded' })]),
      getToolRun: vi
        .fn()
        .mockResolvedValue(
          record({ run_id: 'r9', status: 'succeeded', result: 'picked', finished_at: 't1b' }),
        ),
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" />, { client });

    await user.click(await screen.findByRole('button', { name: /r9/ }));
    const detail = await screen.findByTestId('tool-run-detail');
    expect(within(detail).getByText('picked')).toBeInTheDocument();
  });
});

describe('BackgroundRuns — polling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('polls a running run to success, then STOPS polling once terminal', async () => {
    const getToolRun = vi
      .fn()
      .mockResolvedValueOnce(record({ status: 'running' }))
      .mockResolvedValue(
        record({ status: 'succeeded', result: { done: true }, finished_at: 't1b' }),
      );
    const client: StubApiClient = {
      listToolRuns: vi.fn().mockResolvedValue([listItem({ status: 'running' })]),
      getToolRun,
    };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" activeRunId="r1" />, { client });

    // First poll resolves to running.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(getToolRun).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/polling for the result/i)).toBeInTheDocument();

    // The interval fires the next poll, which resolves to succeeded.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    });
    expect(getToolRun).toHaveBeenCalledTimes(2);
    expect(
      within(screen.getByTestId('tool-run-detail')).getByText('Succeeded'),
    ).toBeInTheDocument();

    // Terminal → refetchInterval is false; further time advances trigger no GETs.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
    });
    expect(getToolRun).toHaveBeenCalledTimes(2);
  });

  it('re-fetches the recent list while a run is active, then STOPS once all are terminal', async () => {
    const listToolRuns = vi
      .fn()
      .mockResolvedValueOnce([listItem({ status: 'running' })])
      .mockResolvedValue([listItem({ status: 'succeeded' })]);
    const client: StubApiClient = { listToolRuns };
    renderWithProviders(<BackgroundRuns canStart toolName="echo" />, { client });

    // Initial fetch resolves to a still-running run.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(listToolRuns).toHaveBeenCalledTimes(1);

    // A non-terminal entry keeps the list polling: the interval fires the next
    // fetch, which now reports the run as succeeded.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    });
    expect(listToolRuns).toHaveBeenCalledTimes(2);

    // Every listed run is terminal → refetchInterval is false; the list stops
    // polling (no unbounded re-fetch loop).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
    });
    expect(listToolRuns).toHaveBeenCalledTimes(2);
  });
});
