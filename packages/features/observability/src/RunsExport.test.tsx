/**
 * The runs table's export: the filters it downloads under, and a failed export's text, which
 * belongs to the filters it was made under.
 */
import { ApiError } from '@tai42/api-client';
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
  it('exports the runs as CSV with the same filters', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-10T12:00:00.000Z') });
    const user = userEvent.setup();
    stubAnchorDownload();
    const exportRuns = vi.fn().mockResolvedValue(new Blob(['csv']));
    const client = runsClient({ listRuns: onePage([ownRun('r1', 't1')]), exportRuns });
    renderWithProviders(
      <ObservabilityPage
        search={{ tab: 'runs', from: '2026-01-01T00:00:00Z', outcome: 'error' }}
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
    const client = runsClient({
      listRuns: onePage([ownRun('r1', 't1')]),
      exportRuns: vi.fn().mockRejectedValue(new ApiError(text, 413)),
    });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

    await screen.findByTestId('run-row-r1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByTestId('run-row-r1')).toBeInTheDocument();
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
});
