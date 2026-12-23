/**
 * The runs table's export: the filters it downloads under, and a failed export's text, which
 * belongs to the filters it was made under.
 */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ObservabilityPage } from './ObservabilityPage';
import { renderWithLiveUrl, renderWithProviders } from './test-utils';
import { chooseFilter, onePage, ownRun, runsClient, stubAnchorDownload } from './test-utils-runs';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('RunsExport', () => {
  it.each([
    ['CSV', 'csv'],
    ['JSON', 'json'],
  ] as const)('exports the runs as %s with the same filters', async (label, format) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-10T12:00:00.000Z') });
    const user = userEvent.setup();
    stubAnchorDownload();
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    const exportRuns = vi.fn().mockResolvedValue(new Blob(['rows']));
    const client = runsClient({ listRuns: onePage([ownRun('r1', 't1')]), exportRuns });
    renderWithProviders(
      <ObservabilityPage
        search={{ tab: 'runs', from: '2026-01-01T00:00:00Z', outcome: 'error' }}
      />,
      { client },
    );

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: `Export ${label}` }));

    await waitFor(() => {
      expect(saved).toEqual([`runs.${format}`]);
    });
    expect(exportRuns).toHaveBeenCalledExactlyOnceWith({
      from: '2026-01-01T00:00:00Z',
      outcome: 'error',
      format,
    });
  });

  it.each([
    ['Export CSV', 'Export JSON'],
    ['Export JSON', 'Export CSV'],
  ])(
    'reads "Exporting…" on %s alone while it downloads, and keeps the focus',
    async (pressed, other) => {
      const user = userEvent.setup();
      stubAnchorDownload();
      const download = deferred<Blob>();
      const exportRuns = vi.fn(() => download.promise);
      const client = runsClient({ listRuns: onePage([ownRun('r1', 't1')]), exportRuns });
      renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

      await screen.findByTestId('run-row-r1');
      screen.getByRole('button', { name: pressed }).focus();
      await user.keyboard('{Enter}');

      const busy = screen.getByRole('button', { name: 'Exporting…' });
      expect(busy).toBeEnabled();
      expect(busy).toHaveFocus();
      expect(screen.queryByRole('button', { name: pressed })).toBeNull();
      expect(screen.getByRole('button', { name: other })).toBeEnabled();
      await user.keyboard('{Enter}');
      expect(exportRuns).toHaveBeenCalledTimes(1);

      await act(async () => {
        download.resolve(new Blob(['rows']));
        await download.promise;
      });
      expect(await screen.findByRole('button', { name: pressed })).toHaveFocus();
    },
  );

  it('says a download the browser refuses, and offers the export again', async () => {
    const user = userEvent.setup();
    stubAnchorDownload();
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      throw new Error('no object URL');
    });
    const client = runsClient({
      listRuns: onePage([ownRun('r1', 't1')]),
      exportRuns: vi.fn().mockResolvedValue(new Blob(['rows'])),
    });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export JSON' }));

    expect(await screen.findByText('no object URL')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Export JSON' })).toBeEnabled();
  });

  it.each([
    ['the 413', 413, 'the export exceeds TAI_RUNS_EXPORT_MAX_ROWS (10000); narrow the filters'],
    ['another failure', 503, 'the runs index is away'],
  ])(
    "shows the server's text of %s once under the acts, both formats failing",
    async (_, status, text) => {
      const user = userEvent.setup();
      const client = runsClient({
        listRuns: onePage([ownRun('r1', 't1')]),
        exportRuns: vi.fn().mockRejectedValue(new ApiError(text, status)),
      });
      renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

      await screen.findByTestId('run-row-r1');
      await user.click(screen.getByRole('button', { name: 'Export CSV' }));

      const failure = await screen.findByText(text);
      const follows = (first: Element, second: Element) =>
        (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      expect(follows(screen.getByRole('button', { name: 'Export JSON' }), failure)).toBe(true);
      expect(follows(failure, screen.getByTestId('run-row-r1'))).toBe(true);

      await user.click(screen.getByRole('button', { name: 'Export JSON' }));
      await waitFor(() => {
        expect(client.exportRuns).toHaveBeenCalledTimes(2);
      });
      expect(await screen.findByRole('button', { name: 'Export JSON' })).toBeEnabled();
      expect(screen.getAllByText(text)).toHaveLength(1);
    },
  );

  it('shows the text of each format that failed', async () => {
    const user = userEvent.setup();
    const client = runsClient({
      listRuns: onePage([ownRun('r1', 't1')]),
      exportRuns: vi.fn(({ format }: { format: string }) =>
        Promise.reject(new ApiError(`${format} is away`, 503)),
      ),
    });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    await user.click(screen.getByRole('button', { name: 'Export JSON' }));

    expect(await screen.findByText('json is away')).toBeInTheDocument();
    expect(screen.getByText('csv is away')).toBeInTheDocument();
  });

  it('says a window no date reaches, and exports again once the window is mended', async () => {
    const user = userEvent.setup();
    stubAnchorDownload();
    const text = 'The time range "999999999d" starts before year 1.';
    const exportRuns = vi.fn().mockResolvedValue(new Blob(['rows']));
    const client = runsClient({ listRuns: onePage([ownRun('r1', 't1')]), exportRuns });
    renderWithLiveUrl<'observability'>((search) => <ObservabilityPage search={search} />, {
      client,
      initialSearch: { tab: 'runs', from: '999999999d' },
    });

    expect(await screen.findByText(text)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByRole('button', { name: 'Export CSV' })).toBeEnabled();
    expect(screen.getAllByText(text)).toHaveLength(2);
    expect(exportRuns).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Last 7 days' }));
    await screen.findByTestId('run-row-r1');
    expect(screen.queryByText(text)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() => {
      expect(exportRuns).toHaveBeenCalledTimes(1);
    });
  });

  it("drops a failed export's text when the filters it was made under change", async () => {
    const user = userEvent.setup();
    const client = runsClient({
      listRuns: onePage([ownRun('r1', 't1')]),
      exportRuns: vi.fn().mockRejectedValue(new ApiError('narrow the filters', 413)),
    });
    renderWithLiveUrl<'observability'>((search) => <ObservabilityPage search={search} />, {
      client,
      initialSearch: { tab: 'runs' },
    });

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByText('narrow the filters')).toBeInTheDocument();

    // A refresh reads the same filters, which the failed export's text still speaks of.
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(screen.getByText('narrow the filters')).toBeInTheDocument();

    await chooseFilter(user, 'Outcome', 'Parked');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await screen.findByTestId('run-row-r1');
    expect(screen.queryByText('narrow the filters')).toBeNull();
  });

  it("keeps a failed export's text that arrives after the filters changed off the new filters", async () => {
    const user = userEvent.setup();
    const refusals: ((text: string) => void)[] = [];
    const client = runsClient({
      listRuns: onePage([ownRun('r1', 't1')]),
      exportRuns: vi.fn(
        () =>
          new Promise<Blob>((_resolve, reject) => {
            refusals.push((text) => {
              reject(new ApiError(text, 413));
            });
          }),
      ),
    });
    renderWithLiveUrl<'observability'>((search) => <ObservabilityPage search={search} />, {
      client,
      initialSearch: { tab: 'runs' },
    });

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    await chooseFilter(user, 'Outcome', 'Parked');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export JSON' }));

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

  const heldExport = async () => {
    const user = userEvent.setup();
    const download = deferred<Blob>();
    const exportRuns = vi.fn(() => download.promise);
    const unsettled = () => new Promise<never>(() => undefined);
    const client = runsClient({
      listRuns: onePage([ownRun('r1', 't1')]),
      exportRuns,
      getRunTrace: vi.fn(unsettled),
      getObservabilityMetrics: vi.fn(unsettled),
    });
    renderWithLiveUrl<'observability'>((search) => <ObservabilityPage search={search} />, {
      client,
      initialSearch: { tab: 'runs' },
    });
    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    const refuse = () =>
      act(async () => {
        download.reject(new ApiError('narrow the filters', 413));
        await Promise.resolve();
      });
    return { user, exportRuns, refuse };
  };

  it.each([
    ['a trace', ['link', 'View'], ['button', 'Back to runs']],
    ['the Dashboard tab', ['tab', 'Dashboard'], ['tab', 'Runs']],
  ] as const)(
    'runs on through %s opened and left, and keeps its refusal',
    async (_, [leaveBy, leave], [returnBy, comeBack]) => {
      const { user, exportRuns, refuse } = await heldExport();
      const leaveAndReturn = async () => {
        await user.click(screen.getByRole(leaveBy, { name: leave }));
        expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
        await user.click(screen.getByRole(returnBy, { name: comeBack }));
      };

      await leaveAndReturn();
      await user.click(await screen.findByRole('button', { name: 'Exporting…' }));
      expect(exportRuns).toHaveBeenCalledTimes(1);

      await refuse();
      await leaveAndReturn();
      expect(await screen.findByText('narrow the filters')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
    },
  );

  it('shows a refusal that arrived while a trace was open', async () => {
    const { user, refuse } = await heldExport();
    await user.click(screen.getByRole('link', { name: 'View' }));
    await refuse();
    await user.click(screen.getByRole('button', { name: 'Back to runs' }));
    expect(await screen.findByText('narrow the filters')).toBeInTheDocument();
  });
});
