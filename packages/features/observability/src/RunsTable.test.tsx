/**
 * The runs table's states: the first read under way, a failed first read, a failed re-read
 * and a failed later page, and the one text of an empty page; and the keyboard focus through
 * Refresh, Load more and their retries.
 */
import { ApiError, type Run } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ObservabilityPage } from './ObservabilityPage';
import { renderWithProviders } from './test-utils';
import { onePage, ownRun, runsClient } from './test-utils-runs';

interface RunsPage {
  readonly items: Run[];
  readonly next_cursor: string | null;
}

type HeldRead = ReturnType<typeof deferred<RunsPage>>;

/** A `listRuns` whose every read waits for the test to settle it, in the order it was made. */
function heldReads() {
  const reads: HeldRead[] = [];
  const listRuns = vi.fn(() => {
    const read = deferred<RunsPage>();
    reads.push(read);
    return read.promise;
  });
  const settle = async (index: number, by: (read: HeldRead) => void) => {
    const read = reads[index];
    if (read === undefined) throw new Error(`read ${String(index)} was not made`);
    await act(async () => {
      by(read);
      await Promise.resolve();
    });
  };
  return {
    listRuns,
    answer: (index: number, page: RunsPage) =>
      settle(index, (read) => {
        read.resolve(page);
      }),
    refuse: (index: number, text: string) =>
      settle(index, (read) => {
        read.reject(new ApiError(text, 503));
      }),
  };
}

const button = (name: string) => screen.getByRole('button', { name });

describe('RunsTable — states', () => {
  it('shows three skeleton rows until the first page is read', async () => {
    const { listRuns, answer } = heldReads();
    const { container } = renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client: runsClient({ listRuns }),
    });

    expect(container.querySelectorAll('.tai-skeleton')).toHaveLength(3);
    await answer(0, { items: [ownRun('r1', 't1')], next_cursor: null });
    expect(await screen.findByTestId('run-row-r1')).toBeInTheDocument();
    expect(container.querySelectorAll('.tai-skeleton')).toHaveLength(0);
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
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client: runsClient({ listRuns }),
    });

    expect(await screen.findByTestId('run-row-r1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load more runs: page two exploded');
    // On a narrow screen Retry goes under the text, its word whole.
    expect(alert).toHaveStyle({ flexWrap: 'wrap' });
    expect(screen.getByTestId('run-row-r1')).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('keeps the loaded table when a BACKGROUND REFETCH fails, said above the rows with a retry', async () => {
    const user = userEvent.setup();
    let call = 0;
    const listRuns = vi.fn().mockImplementation(() => {
      call += 1;
      return call === 2
        ? Promise.reject(new ApiError('refresh exploded', 503))
        : Promise.resolve({ items: [ownRun('r1', 't1')], next_cursor: null });
    });
    const { queryClient } = renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client: runsClient({ listRuns }),
    });

    expect(await screen.findByTestId('run-row-r1')).toBeInTheDocument();
    await act(async () => {
      await queryClient.refetchQueries();
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not refresh runs: refresh exploded');
    const follows = (first: Element, second: Element) =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(button('Export JSON'), alert)).toBe(true);
    expect(follows(alert, screen.getByTestId('run-row-r1'))).toBe(true);
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();

    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(screen.getByTestId('run-row-r1')).toBeInTheDocument();
    expect(listRuns).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['Load more', 'Could not load more runs: away', 'Refresh'],
    ['Refresh', 'Could not refresh runs: away', 'Load more'],
  ])('never says a failed %s as the failure of the read after it', async (failed, text, next) => {
    const user = userEvent.setup();
    const { listRuns, answer, refuse } = heldReads();
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client: runsClient({ listRuns }),
    });
    await answer(0, { items: [ownRun('r1', 't1')], next_cursor: 'c1' });
    await screen.findByTestId('run-row-r1');

    await user.click(button(failed));
    await refuse(1, 'away');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);

    await user.click(button(next));
    expect(listRuns).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('alert')).toBeNull();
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

describe('RunsTable — the keyboard focus', () => {
  const renderHeld = async (first: RunsPage) => {
    const user = userEvent.setup();
    const reads = heldReads();
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client: runsClient({ listRuns: reads.listRuns }),
    });
    await reads.answer(0, first);
    await screen.findByTestId('run-row-r1');
    return { user, ...reads };
  };

  it('stays on Refresh through its read, which a second press does not start again', async () => {
    const page = { items: [ownRun('r1', 't1')], next_cursor: null };
    const { user, listRuns, answer } = await renderHeld(page);
    button('Refresh').focus();
    await user.keyboard('{Enter}');

    const busy = await screen.findByRole('button', { name: 'Refreshing…' });
    expect(busy).toBeEnabled();
    expect(busy).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(listRuns).toHaveBeenCalledTimes(2);

    await answer(1, page);
    expect(await screen.findByRole('button', { name: 'Refresh' })).toHaveFocus();
  });

  it('stays on Load more while a page follows, then at the end of the rows', async () => {
    const { user, listRuns, answer } = await renderHeld({
      items: [ownRun('r1', 't1')],
      next_cursor: 'c1',
    });
    button('Load more').focus();
    await user.keyboard('{Enter}');

    const busy = await screen.findByRole('button', { name: 'Loading…' });
    expect(busy).toBeEnabled();
    expect(busy).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(listRuns).toHaveBeenCalledTimes(2);

    await answer(1, { items: [ownRun('r2', 't2')], next_cursor: 'c2' });
    expect(await screen.findByRole('button', { name: 'Load more' })).toHaveFocus();

    await user.keyboard('{Enter}');
    await answer(2, { items: [ownRun('r3', 't3')], next_cursor: null });
    const last = await screen.findByTestId('run-row-r3');
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    const { activeElement } = document;
    expect(activeElement).not.toBe(document.body);
    expect(
      last.compareDocumentPosition(activeElement ?? document.body) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("stays at the end of the rows after a failed Load more's Retry", async () => {
    const { user, answer, refuse } = await renderHeld({
      items: [ownRun('r1', 't1')],
      next_cursor: 'c1',
    });
    await user.click(button('Load more'));
    await refuse(1, 'page two exploded');
    const retry = within(await screen.findByRole('alert')).getByRole('button', { name: 'Retry' });
    retry.focus();
    await user.keyboard('{Enter}');
    await answer(2, { items: [ownRun('r2', 't2')], next_cursor: 'c2' });

    await screen.findByTestId('run-row-r2');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toContainElement(button('Load more'));
    expect(document.body).not.toHaveFocus();
  });
});
