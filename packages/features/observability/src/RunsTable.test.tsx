/**
 * The runs table's states: a failed first read, a failed re-read and a failed later page,
 * and the one text of an empty page.
 */
import { ApiError } from '@tai42/api-client';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ObservabilityPage } from './ObservabilityPage';
import { renderWithProviders } from './test-utils';
import { onePage, ownRun, runsClient } from './test-utils-runs';

describe('RunsTable — states', () => {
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
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client: runsClient({ listRuns }),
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
    const { queryClient } = renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client: runsClient({ listRuns }),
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
    const client = runsClient({
      listRuns: vi.fn().mockRejectedValue(new ApiError("'from' must be an ISO-8601 instant", 400)),
    });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs', from: 'yesterday' }} />, {
      client,
    });

    expect(await screen.findByText("'from' must be an ISO-8601 instant")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it.each([
    ['the default window', {}],
    ['a chosen window', { from: '24h' }],
    ['an upper end', { to: '2026-01-02T00:00:00Z' }],
    ['a principal', { principal: 'alice' }],
    ['a preset', { preset: 'nightly' }],
    ['a session', { session: 's-1' }],
    ['an outcome', { outcome: 'error' }],
  ] as const)(
    'reads "No runs match the current filters." on an empty page under %s',
    async (_, filter) => {
      const client = runsClient({ listRuns: onePage([]) });
      renderWithProviders(<ObservabilityPage search={{ tab: 'runs', ...filter }} />, { client });

      expect(await screen.findByText('No runs match the current filters.')).toBeInTheDocument();
    },
  );
});
