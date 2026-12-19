/**
 * Tracing-tab behaviour over the runs index: the caller's own rows whole and another
 * principal's as facts only, pagination, the drill-in on a row that carries a trace and
 * none on a row without one, the outcome filter and time window reaching the read as
 * instants, the empty page's text, the export and the server's 413 text beside it, the
 * trace tree render with XSS escaping pinned, the server's 404, and the runs pane's
 * keyboard reachability once it outruns its column.
 */
import { ApiError, ApiUnauthorizedError, type Run, type RunTrace } from '@tai42/api-client';
import { UnauthorizedProvider } from '@tai42/studio-sdk';
import { flushResizeObservers, setElementOverflow } from '@tai42/studio-sdk/testing';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ObservabilityPage } from './ObservabilityPage';
import { renderWithLiveUrl, renderWithProviders, type StubApiClient } from './test-utils';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/**
 * Silence the export download's anchor click: jsdom would otherwise log
 * "Not implemented: navigation" for the `<a>` click, drowning real failures. The
 * export tests here assert the api call; the object-URL download wiring lives in
 * the SDK's `downloadBlob` and is covered by its own test and TraceView.test.tsx.
 */
function stubAnchorDownload(): void {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:export');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
}

/** A row the caller reads whole: its own run. */
function ownRun(runId: string, traceId: string | null): Run {
  return {
    runId,
    kind: 'tool',
    door: 'api:tools',
    principal: 'alice',
    key: 'key-1',
    tool: 'summarize',
    preset: 'nightly',
    version: 2,
    outcome: 'success',
    startedAt: '2026-01-01T00:00:00Z',
    endedAt: '2026-01-01T00:00:01.500Z',
    costUsd: 0.1,
    inputTokens: 100,
    outputTokens: 20,
    traceId,
    session: null,
    turn: null,
    interactionId: null,
    attempts: [
      { known: false, raw: { outcome: 'error' } },
      { known: true, entry: { attempt: 2, outcome: 'success' } },
    ],
    calls: [],
    connections: [{ known: true, entry: { connection_id: 'c1', shared: false } }],
    resumedInteractions: null,
  };
}

/** Another principal's row: its facts alone, as the index serves it to this caller. */
function factsRun(): Run {
  return {
    runId: null,
    kind: 'turn',
    door: 'api:sessions',
    principal: null,
    key: null,
    tool: null,
    preset: 'shared-preset',
    version: null,
    outcome: 'parked',
    startedAt: '2026-01-01T00:05:00Z',
    endedAt: null,
    costUsd: 0.02,
    inputTokens: 10,
    outputTokens: null,
    traceId: null,
    session: null,
    turn: null,
    interactionId: null,
    attempts: null,
    calls: null,
    connections: null,
    resumedInteractions: null,
  };
}

function onePage(items: Run[]) {
  return vi.fn().mockResolvedValue({ items, next_cursor: null });
}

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

describe('TracingTab — runs table', () => {
  it("renders the caller's own row whole and another principal's as its facts", async () => {
    const client: StubApiClient = { listRuns: onePage([ownRun('r1', 't1'), factsRun()]) };
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, { client });

    const own = await screen.findByTestId('run-row-r1');
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Started',
      'Run',
      'Outcome',
      'Kind',
      'Door',
      'Tool',
      'Preset',
      'Principal',
      'Key',
      'Attempts',
      'Calls',
      'Connections',
      'Cost',
      'Input tokens',
      'Output tokens',
      'Duration',
    ]);
    const ownCells = within(own)
      .getAllByRole('cell')
      .map((td) => td.textContent);
    expect(ownCells.slice(1)).toEqual([
      'r1',
      'success',
      'tool',
      'api:tools',
      'summarize',
      'nightly',
      'alice',
      'key-1',
      '2',
      '0',
      '1',
      '$0.100',
      '100',
      '20',
      '1.5s',
    ]);

    const facts = screen.getByTestId('run-row-facts');
    const factCells = within(facts)
      .getAllByRole('cell')
      .map((td) => td.textContent);
    expect(factCells.slice(1)).toEqual([
      '—',
      'parked',
      'turn',
      'api:sessions',
      '—',
      'shared-preset',
      '—',
      '—',
      '—',
      '—',
      '—',
      '$0.020',
      '10',
      '—',
      '—',
    ]);
    // Every table is inside a `ScrollRegion`: a bare table on a 320 px page
    // widens the document instead of scrolling inside its own box.
    for (const table of document.querySelectorAll('table')) {
      expect(table.closest('.tai-scroll-region')).not.toBeNull();
    }
  });

  it('shows a long run id cut short with the whole id as its tooltip', async () => {
    const client: StubApiClient = { listRuns: onePage([ownRun('Zq3vK8mP2xL9wT4nR7bY1c', 't1')]) };
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, { client });

    const row = await screen.findByTestId('run-row-Zq3vK8mP2xL9wT4nR7bY1c');
    expect(within(row).getByText('Zq3vK8mP2xL9…')).toHaveAttribute(
      'title',
      'Zq3vK8mP2xL9wT4nR7bY1c',
    );
  });

  it('loads the next page after the cursor the first page returned, under its window', async () => {
    const user = userEvent.setup();
    const listRuns = vi
      .fn()
      .mockImplementation((params: { cursor?: string }) =>
        params.cursor === 'c1'
          ? Promise.resolve({ items: [ownRun('r2', 't2')], next_cursor: null })
          : Promise.resolve({ items: [ownRun('r1', 't1')], next_cursor: 'c1' }),
      );
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing', from: '24h' }} />, {
      client: { listRuns },
    });

    expect(await screen.findByTestId('run-row-r1')).toBeInTheDocument();
    expect(screen.queryByTestId('run-row-r2')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByTestId('run-row-r2')).toBeInTheDocument();
    const [first, second] = listRuns.mock.calls.map(
      ([params]) => params as { from?: string; cursor?: string },
    );
    expect(first?.cursor).toBeUndefined();
    expect(second).toEqual({ ...first, cursor: 'c1' });
  });

  it('keeps the loaded table when a LOAD-MORE fails, and offers its own retry', async () => {
    // query-core 5 sets `status: "error"` on ANY fetch error, data present or not.
    // Reading `isError` for "the initial load failed" therefore threw away a fully
    // loaded table the moment a second page failed.
    const user = userEvent.setup();
    const listRuns = vi
      .fn()
      .mockImplementation((params: { cursor?: string }) =>
        params.cursor === 'c1'
          ? Promise.reject(new ApiError('page two exploded', 500))
          : Promise.resolve({ items: [ownRun('r1', 't1')], next_cursor: 'c1' }),
      );
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, {
      client: { listRuns },
    });

    expect(await screen.findByTestId('run-row-r1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load more runs: page two exploded');
    expect(screen.getByTestId('run-row-r1')).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it("keeps the loaded table when a BACKGROUND REFETCH fails, said on the page's line", async () => {
    let call = 0;
    const listRuns = vi.fn().mockImplementation(() => {
      call += 1;
      return call === 1
        ? Promise.resolve({ items: [ownRun('r1', 't1')], next_cursor: null })
        : Promise.reject(new ApiError('refresh exploded', 503));
    });
    const { queryClient } = renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, {
      client: { listRuns },
    });

    expect(await screen.findByTestId('run-row-r1')).toBeInTheDocument();
    await act(async () => {
      await queryClient.refetchQueries();
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not refresh dashboard: refresh exploded');
    const heading = screen.getByRole('heading', { level: 1, name: 'Dashboard' });
    expect(heading.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('run-row-r1')).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
  });

  it('surfaces an initial-load failure loudly with a retry', async () => {
    const client: StubApiClient = {
      listRuns: vi.fn().mockRejectedValue(new ApiError("'from' must be an ISO-8601 instant", 400)),
    };
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing', from: 'yesterday' }} />, {
      client,
    });

    expect(await screen.findByText("'from' must be an ISO-8601 instant")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('right-aligns the numeric columns', async () => {
    const client: StubApiClient = { listRuns: onePage([ownRun('r1', 't1')]) };
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, { client });

    const row = await screen.findByTestId('run-row-r1');
    expect(row.querySelectorAll('td[data-numeric="true"]')).toHaveLength(7);
    expect(screen.getByRole('columnheader', { name: 'Cost' })).toHaveAttribute(
      'data-numeric',
      'true',
    );
  });

  it('drills into a trace preserving filters when a row that carries one is clicked', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = { listRuns: onePage([ownRun('r1', 't1')]) };
    const { navigate } = renderWithProviders(
      <ObservabilityPage search={{ tab: 'tracing', outcome: 'success' }} />,
      { client },
    );

    await user.click(await screen.findByTestId('run-row-r1'));
    expect(navigate).toHaveBeenCalledWith('observability', {
      tab: 'tracing',
      outcome: 'success',
      trace: 't1',
    });
  });

  it('drills in from the keyboard on Enter', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = { listRuns: onePage([ownRun('r1', 't1')]) };
    const { navigate } = renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, {
      client,
    });

    const row = await screen.findByTestId('run-row-r1');
    act(() => {
      row.focus();
    });
    await user.keyboard('{Enter}');
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'tracing', trace: 't1' });
  });

  it('offers no drill-in on a facts-only row or a row that opened no trace', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = { listRuns: onePage([ownRun('r1', null), factsRun()]) };
    const { navigate } = renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, {
      client,
    });

    const traceless = await screen.findByTestId('run-row-r1');
    const facts = screen.getByTestId('run-row-facts');
    for (const row of [traceless, facts]) {
      expect(row).not.toHaveAttribute('tabindex');
      await user.click(row);
    }
    expect(navigate).not.toHaveBeenCalled();
  });

  it('writes the outcome filter to the URL on apply', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = { listRuns: onePage([ownRun('r1', 't1')]) };
    const { navigate } = renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, {
      client,
    });

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByLabelText('Outcome'));
    await user.click(await screen.findByRole('option', { name: 'Error' }));
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));

    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'tracing', outcome: 'error' });
  });

  it('clears the outcome filter and keeps the window', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = { listRuns: onePage([ownRun('r1', 't1')]) };
    const { navigate } = renderWithProviders(
      <ObservabilityPage search={{ tab: 'tracing', from: '7d', outcome: 'error' }} />,
      { client },
    );

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'tracing', from: '7d' });
  });

  it('keeps the keyboard caret on the filter bar when Apply commits (WCAG 2.4.3)', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = { listRuns: onePage([ownRun('r1', 't1')]) };
    renderWithLiveUrl<'observability'>((search) => <ObservabilityPage search={search} />, {
      client,
      initialSearch: { tab: 'tracing' },
    });

    await screen.findByTestId('run-row-r1');
    const apply = screen.getByRole('button', { name: 'Apply filters' });
    await user.click(screen.getByLabelText('Outcome'));
    await user.click(await screen.findByRole('option', { name: 'Parked' }));
    await user.click(apply);

    await waitFor(() => {
      expect(client.listRuns).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'parked' }),
        expect.anything(),
      );
    });
    expect(apply.isConnected).toBe(true);
    expect(document.activeElement).toBe(apply);
  });

  it('re-seeds the filter draft when the url changes underneath it', async () => {
    const client: StubApiClient = { listRuns: onePage([ownRun('r1', 't1')]) };
    function Rerenderable({ outcome }: { readonly outcome?: 'error' | 'success' }): ReactElement {
      return <ObservabilityPage search={{ tab: 'tracing', outcome }} />;
    }
    const { rerender } = renderWithProviders(<Rerenderable />, { client });

    await screen.findByTestId('run-row-r1');
    expect(screen.getByLabelText('Outcome')).toHaveTextContent('Any outcome');

    rerender(<Rerenderable outcome="error" />);
    expect(screen.getByLabelText('Outcome')).toHaveTextContent('Error');
  });

  it('reads the index with the window resolved to instants and the outcome', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-10T12:00:00.000Z') });
    const client: StubApiClient = { listRuns: onePage([ownRun('r1', 't1')]) };
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing', outcome: 'error' }} />, {
      client,
    });

    await screen.findByTestId('run-row-r1');
    expect(client.listRuns).toHaveBeenCalledWith(
      {
        from: '2026-02-08T12:00:00.000Z',
        outcome: 'error',
      },
      expect.anything(),
    );
  });

  it('exports the runs as CSV with the same filters', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-10T12:00:00.000Z') });
    const user = userEvent.setup();
    stubAnchorDownload();
    const exportRuns = vi.fn().mockResolvedValue(new Blob(['csv']));
    const client: StubApiClient = { listRuns: onePage([ownRun('r1', 't1')]), exportRuns };
    renderWithProviders(
      <ObservabilityPage
        search={{ tab: 'tracing', from: '2026-01-01T00:00:00Z', outcome: 'error' }}
      />,
      { client },
    );

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));

    await waitFor(() => {
      expect(exportRuns).toHaveBeenCalledWith({
        from: '2026-01-01T00:00:00Z',
        outcome: 'error',
        format: 'csv',
      });
    });
  });

  it("shows the server's 413 text where Export was pressed", async () => {
    const user = userEvent.setup();
    const text = 'the export exceeds TAI_RUNS_EXPORT_MAX_ROWS (10000); narrow the filters';
    const client: StubApiClient = {
      listRuns: onePage([ownRun('r1', 't1')]),
      exportRuns: vi.fn().mockRejectedValue(new ApiError(text, 413)),
    };
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, { client });

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByTestId('run-row-r1')).toBeInTheDocument();
  });

  it('ends the sign-in on a 401 of the export, and says it', async () => {
    const user = userEvent.setup();
    const onUnauthorized = vi.fn();
    const client: StubApiClient = {
      listRuns: onePage([ownRun('r1', 't1')]),
      exportRuns: vi.fn().mockRejectedValue(new ApiUnauthorizedError()),
    };
    renderWithProviders(
      <UnauthorizedProvider value={onUnauthorized}>
        <ObservabilityPage search={{ tab: 'tracing' }} />
      </UnauthorizedProvider>,
      { client },
    );

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));

    expect(await screen.findByText('unauthorized')).toBeInTheDocument();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  /** Applies the Outcome filter `label` through the filter bar. */
  async function applyOutcome(user: ReturnType<typeof userEvent.setup>, label: string) {
    await user.click(screen.getByLabelText('Outcome'));
    await user.click(await screen.findByRole('option', { name: label }));
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));
  }

  it("drops a failed export's text when the filters it was made under change", async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listRuns: onePage([ownRun('r1', 't1')]),
      exportRuns: vi.fn().mockRejectedValue(new ApiError('narrow the filters', 413)),
    };
    renderWithLiveUrl<'observability'>((search) => <ObservabilityPage search={search} />, {
      client,
      initialSearch: { tab: 'tracing' },
    });

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByText('narrow the filters')).toBeInTheDocument();

    // A refresh reads the same filters, which the failed export's text still speaks of.
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(screen.getByText('narrow the filters')).toBeInTheDocument();

    await applyOutcome(user, 'Parked');
    await screen.findByTestId('run-row-r1');
    expect(screen.queryByText('narrow the filters')).toBeNull();
  });

  it("keeps a failed export's text that arrives after the filters changed off the new filters", async () => {
    const user = userEvent.setup();
    const refusals: ((text: string) => void)[] = [];
    const client: StubApiClient = {
      listRuns: onePage([ownRun('r1', 't1')]),
      exportRuns: vi.fn(
        () =>
          new Promise<Blob>((_resolve, reject) => {
            refusals.push((text) => {
              reject(new ApiError(text, 413));
            });
          }),
      ),
    };
    renderWithLiveUrl<'observability'>((search) => <ObservabilityPage search={search} />, {
      client,
      initialSearch: { tab: 'tracing' },
    });

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    await applyOutcome(user, 'Parked');
    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));

    await act(async () => {
      refusals[1]?.('refused under Parked');
      await Promise.resolve();
    });
    await act(async () => {
      refusals[0]?.('refused under every outcome');
      await Promise.resolve();
    });

    expect(await screen.findByText('refused under Parked')).toBeInTheDocument();
    expect(screen.queryByText('refused under every outcome')).toBeNull();
  });

  it.each([
    ['the default window', {}],
    ['a chosen window', { from: '24h' }],
    ['an upper end', { to: '2026-01-02T00:00:00Z' }],
    ['an outcome', { outcome: 'error' }],
  ] as const)(
    'reads "No runs match the current filters." on an empty page under %s',
    async (_, filter) => {
      const client: StubApiClient = { listRuns: onePage([]) };
      renderWithProviders(<ObservabilityPage search={{ tab: 'tracing', ...filter }} />, { client });

      expect(await screen.findByText('No runs match the current filters.')).toBeInTheDocument();
    },
  );
});

describe('TracingTab — trace view', () => {
  it('renders the two-pane trace view, auto-selecting the error span, and escapes payloads', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      getRunTrace: vi.fn().mockResolvedValue(traceFixture()),
    };
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing', trace: 't1' }} />, {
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
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing', trace: 't1' }} />, {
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
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing', trace: 'other' }} />, {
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
      <ObservabilityPage search={{ tab: 'tracing', trace: 't1', outcome: 'success' }} />,
      { client },
    );

    await user.click(await screen.findByRole('button', { name: 'Export trace' }));
    await waitFor(() => {
      expect(exportTrace).toHaveBeenCalledWith('t1');
    });

    await user.click(screen.getByRole('button', { name: 'Back to runs' }));
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'tracing', outcome: 'success' });
  });
});

describe('TracingTab — the runs pane is reachable without a pointer', () => {
  it('names the pane holding the runs table, and only while it actually scrolls', async () => {
    const client: StubApiClient = {
      listRuns: vi.fn().mockResolvedValue({ items: [ownRun('r1', 't1')], next_cursor: null }),
    };
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, {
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

describe('TracingTab — manual refresh', () => {
  it('refetches the runs list when Refresh is clicked', async () => {
    const user = userEvent.setup();
    const listRuns = vi.fn().mockResolvedValue({ items: [ownRun('r1', 't1')], next_cursor: null });
    renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, {
      client: { listRuns },
    });

    await screen.findByTestId('run-row-r1');
    expect(listRuns).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => {
      expect(listRuns).toHaveBeenCalledTimes(2);
    });
  });
});

describe('TracingTab — date-range picker', () => {
  it('commits a relative preset to the URL window, clearing any explicit `to`', async () => {
    const user = userEvent.setup();
    const client: StubApiClient = {
      listRuns: vi.fn().mockResolvedValue({ items: [ownRun('r1', 't1')], next_cursor: null }),
    };
    const { navigate } = renderWithProviders(<ObservabilityPage search={{ tab: 'tracing' }} />, {
      client,
    });

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Last 7 days' }));
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'tracing', from: '7d' });
  });
});
