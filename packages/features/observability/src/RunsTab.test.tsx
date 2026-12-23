/**
 * The runs tab over the runs index: its paging, the window and filters reaching the read,
 * a manual refresh, the runs pane's keyboard reachability once it outruns its column, and the
 * trace view in the tab's place, with XSS escaping pinned and the server's 404.
 */
import { ApiError, type RunTrace } from '@tai42/api-client';
import { flushResizeObservers, setElementOverflow } from '@tai42/studio-sdk/testing';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ObservabilityPage } from './ObservabilityPage';
import { renderWithProviders, type StubApiClient } from './test-utils';
import { onePage, ownRun, runsClient, stubAnchorDownload } from './test-utils-runs';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function traceFixture(): RunTrace {
  return {
    traceId: 't1',
    timestamp: '2026-01-01T00:00:00Z',
    tags: ['alpha'],
    totalCost: 0.1,
    input: 'trace-in',
    output: 'trace-out',
    metadata: null,
    spans: [
      {
        id: 's1',
        parentId: null,
        traceId: 't1',
        name: 'root-span',
        kind: 'LLM',
        level: 'DEFAULT',
        statusMessage: null,
        start: '2026-01-01T00:00:00.000Z',
        end: '2026-01-01T00:00:01.000Z',
        model: 'gpt-4o',
        inputTokens: null,
        outputTokens: null,
        totalTokens: null,
        metadata: null,
        input: '<script>alert(1)</script>',
        output: 'ok',
      },
      {
        id: 's2',
        parentId: 's1',
        traceId: 't1',
        name: 'child-span',
        kind: 'TOOL',
        level: 'ERROR',
        statusMessage: 'boom',
        start: null,
        end: null,
        model: null,
        inputTokens: null,
        outputTokens: null,
        totalTokens: null,
        metadata: null,
        input: 'child-in',
        output: 'child-out',
      },
    ],
  };
}

describe('RunsTab — listing', () => {
  it('loads the next page after the cursor the first page returned, under its window', async () => {
    const user = userEvent.setup();
    const listRuns = vi
      .fn()
      .mockImplementation((params: { cursor?: string }) =>
        params.cursor === 'c1'
          ? Promise.resolve({ items: [ownRun('r2', 't2')], next_cursor: null })
          : Promise.resolve({ items: [ownRun('r1', 't1')], next_cursor: 'c1' }),
      );
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs', from: '24h' }} />, {
      client: runsClient({ listRuns }),
    });

    expect(await screen.findByTestId('run-row-r1')).toBeInTheDocument();
    expect(screen.queryByTestId('run-row-r2')).not.toBeInTheDocument();
    expect(listRuns).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByTestId('run-row-r2')).toBeInTheDocument();
    expect(listRuns).toHaveBeenCalledTimes(2);
    const [first, second] = listRuns.mock.calls.map(
      ([params]) => params as { from?: string; cursor?: string },
    );
    expect(first?.cursor).toBeUndefined();
    expect(second).toEqual({ ...first, cursor: 'c1' });
  });

  it('reads the index with the window resolved to instants and every filter', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-10T12:00:00.000Z') });
    const client = runsClient({ listRuns: onePage([ownRun('r1', 't1')]) });
    renderWithProviders(
      <ObservabilityPage
        search={{
          tab: 'runs',
          principal: 'alice',
          preset: 'nightly',
          session: 's-1',
          outcome: 'error',
        }}
      />,
      {
        client,
      },
    );

    await screen.findByTestId('run-row-r1');
    expect(client.listRuns).toHaveBeenCalledWith(
      {
        from: '2026-02-08T12:00:00.000Z',
        principal: 'alice',
        preset: 'nightly',
        session: 's-1',
        outcome: 'error',
      },
      expect.anything(),
    );
  });
});

describe('RunsTab — trace view', () => {
  it('renders the two-pane trace view, auto-selecting the error span, and escapes payloads', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      getRunTrace: vi.fn().mockResolvedValue(traceFixture()),
    };
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs', trace: 't1' }} />, {
      client,
    });

    // Both spans appear in the left-pane waterfall.
    expect(await screen.findByText('root-span')).toBeInTheDocument();
    // The first error span (child-span) is auto-selected into the right pane.
    const detail = screen.getByTestId('span-detail');
    expect(within(detail).getByRole('heading', { name: 'child-span' })).toBeInTheDocument();

    // Selecting the root shows its payload as literal escaped text, never a live element.
    await user.click(screen.getByText('root-span'));
    expect(
      within(screen.getByTestId('span-detail')).getByText((content) =>
        content.includes('<script>alert(1)</script>'),
      ),
    ).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
  });

  it('renders the read-not-supported state on a 501 from the trace query (deep link)', async () => {
    const client: StubApiClient = {
      getRunTrace: vi.fn().mockRejectedValue(new ApiError('nope', 501)),
    };
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs', trace: 't1' }} />, {
      client,
    });

    expect(await screen.findByTestId('observability-read-not-supported')).toBeInTheDocument();
  });

  it("surfaces the server's 404 for a trace the caller may not read, not a retry-forever error", async () => {
    const client: StubApiClient = {
      getRunTrace: vi
        .fn()
        .mockRejectedValue(new ApiError('trace other is not yours or does not exist', 404)),
    };
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs', trace: 'other' }} />, {
      client,
    });

    expect(await screen.findByText('Trace not available')).toBeInTheDocument();
    expect(screen.getByText('trace other is not yours or does not exist')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('exports the trace and returns to the runs list on back', async () => {
    const user = userEvent.setup();
    stubAnchorDownload();
    const exportTrace = vi.fn().mockResolvedValue(new Blob(['{}']));
    const client: StubApiClient = {
      getRunTrace: vi.fn().mockResolvedValue(traceFixture()),
      exportTrace,
    };
    const { navigate } = renderWithProviders(
      <ObservabilityPage search={{ tab: 'runs', trace: 't1', outcome: 'success' }} />,
      { client },
    );

    await user.click(await screen.findByRole('button', { name: 'Export trace' }));
    await waitFor(() => {
      expect(exportTrace).toHaveBeenCalledWith('t1');
    });

    await user.click(screen.getByRole('button', { name: 'Back to runs' }));
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'runs', outcome: 'success' });
  });
});

describe('RunsTab — the runs pane is reachable without a pointer', () => {
  it('names the pane holding the runs table, and only while it actually scrolls', async () => {
    const client = runsClient({
      listRuns: vi.fn().mockResolvedValue({ items: [ownRun('r1', 't1')], next_cursor: null }),
    });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client,
    });

    await screen.findByTestId('run-row-r1');
    // Located through the table it holds, so this fails on a pane that nothing
    // measures rather than on a renamed class.
    const pane = screen.getByRole('table').parentElement;
    if (pane === null) throw new Error('the runs table has no containing pane');

    setElementOverflow(pane, false);
    act(() => {
      flushResizeObservers();
    });
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(pane).not.toHaveAttribute('tabindex');

    setElementOverflow(pane, true);
    act(() => {
      flushResizeObservers();
    });
    expect(screen.getByRole('region', { name: 'Runs' })).toBe(pane);
    expect(pane).toHaveAttribute('tabindex', '0');
  });
});

describe('RunsTab — manual refresh', () => {
  it('refetches the runs list when Refresh is clicked', async () => {
    const user = userEvent.setup();
    const listRuns = vi.fn().mockResolvedValue({ items: [ownRun('r1', 't1')], next_cursor: null });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client: runsClient({ listRuns }),
    });

    await screen.findByTestId('run-row-r1');
    expect(listRuns).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => {
      expect(listRuns).toHaveBeenCalledTimes(2);
    });
  });
});
