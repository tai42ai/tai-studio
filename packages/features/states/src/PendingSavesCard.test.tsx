/**
 * The pending-saves card: every state (loading, error, empty, rows), the default tab, the tabs and
 * their server filters, the row cells, Retry's success and failure lines, the Discard confirmation
 * for a failed and a held save, and Load more.
 */
import { ApiError, type PendingSave } from '@tai42/api-client';
import { unheldLineEnds } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PendingSavesCard } from './PendingSavesCard';
import {
  clickWhenInteractable,
  expectInScrollRegion,
  renderWithFullAccess,
  type StubApiClient,
} from './test-utils';

const subject = { target_kind: 'agent', target_name: 'assistant', kind: 'thread', key: 't-1' };

function save(over: Partial<PendingSave> = {}): PendingSave {
  return {
    id: '17',
    status: 'failed',
    run_id: 'Zq3vK8mP2xL9wT4nR7bY1c',
    states: ['profile'],
    subjects: [
      { state: 'profile', subject },
      { state: 'profile', subject: { ...subject, key: 't-2' } },
    ],
    calls: [{ kind: 'tool', target: 'notify' }],
    attempts: 2,
    last_error: `ValueValidationError: ${'x'.repeat(100)}`,
    failed_phase: 'records',
    landed_status: null,
    created_at: new Date(Date.now() - 180_000).toISOString(),
    failed_at: new Date().toISOString(),
    ...over,
  } as PendingSave;
}

function page(items: PendingSave[], over: Record<string, unknown> = {}) {
  return {
    items,
    next_cursor: null,
    outstanding: items.length,
    failed: items.filter((i) => i.status === 'failed').length,
    awaiting_outcome: items.filter((i) => i.status === 'awaiting_outcome').length,
    parked: items.filter((i) => i.status === 'parked').length,
    ...over,
  };
}

/** A list door answering each status filter with its own rows, every page carrying `totals`. */
function byStatus(rows: Partial<Record<string, PendingSave[]>>, totals: Record<string, number>) {
  return vi
    .fn()
    .mockImplementation(({ status }: { status: string }) =>
      Promise.resolve(page(rows[status] ?? [], totals)),
    );
}

const HELD_TOTALS = { outstanding: 3, failed: 0, awaiting_outcome: 2, parked: 1 };

function client(over: Partial<StubApiClient> = {}): StubApiClient {
  return {
    listPendingSaves: vi.fn().mockResolvedValue(page([save()])),
    retryPendingSave: vi.fn().mockResolvedValue({ id: '17', status: 'applied', last_error: null }),
    discardPendingSave: vi.fn().mockResolvedValue({ discarded: '17' }),
    ...over,
  };
}

describe('PendingSavesCard', () => {
  it('shows a skeleton while loading', () => {
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ listPendingSaves: vi.fn().mockReturnValue(new Promise(() => undefined)) }),
    });
    expect(screen.getByText('Pending saves')).toBeInTheDocument();
    expect(document.querySelector('.tai-skeleton')).not.toBeNull();
  });

  it('shows the error with a retry', async () => {
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({
        listPendingSaves: vi.fn().mockRejectedValue(new ApiError('store down', 503)),
      }),
    });
    expect(await screen.findByText(/store down/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('shows one muted line when nothing is pending', async () => {
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ listPendingSaves: vi.fn().mockResolvedValue(page([])) }),
    });
    expect(
      await screen.findByText('No pending saves. Every state write has been applied.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('says no save failed on an empty Failed tab', async () => {
    const pending = save({ id: '1', status: 'pending', last_error: null, attempts: 0 });
    const list = vi
      .fn()
      .mockImplementation(({ status }: { status: string }) =>
        Promise.resolve(
          status === 'failed' ? page([], { outstanding: 1, failed: 0 }) : page([pending]),
        ),
      );
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ listPendingSaves: list }),
    });
    expect(await screen.findByText('Pending')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Failed (0)' }));
    expect(await screen.findByText('No failed saves.')).toBeInTheDocument();
  });

  it('says what an empty Awaiting reply or Parked tab holds', async () => {
    const pending = save({ id: '1', status: 'pending', last_error: null, attempts: 0 });
    const list = byStatus(
      { outstanding: [pending] },
      { outstanding: 1, failed: 0, awaiting_outcome: 0, parked: 0 },
    );
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ listPendingSaves: list }),
    });
    expect(await screen.findByText('Pending')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Awaiting reply (0)' }));
    expect(
      await screen.findByText("No saves are waiting for a reply's outcome."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Parked (0)' }));
    expect(await screen.findByText('No saves are held by a parked turn.')).toBeInTheDocument();
  });

  // The totals and the rows are two reads: a save applied or discarded between them leaves the
  // list empty under a non-zero summary until the next refresh.
  it('says every write applied on an empty All outstanding tab', async () => {
    const failed = save({ id: '17' });
    const list = vi
      .fn()
      .mockImplementation(({ status }: { status: string }) =>
        Promise.resolve(
          status === 'failed' ? page([failed]) : page([], { outstanding: 1, failed: 1 }),
        ),
      );
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ listPendingSaves: list }),
    });
    expect(await screen.findByText('17')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'All outstanding (1)' }));
    expect(
      await screen.findByText('No pending saves. Every state write has been applied.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No failed saves/)).toBeNull();
  });

  it('opens on the failed saves and renders every cell of a row', async () => {
    const list = vi.fn().mockResolvedValue(page([save()], { outstanding: 3, failed: 1 }));
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ listPendingSaves: list }),
    });
    expect(await screen.findByTestId('pending-saves-summary')).toHaveTextContent(
      '3 outstanding · 1 failed · 0 awaiting reply · 0 parked',
    );
    expect(screen.getByRole('tab', { name: 'Failed (1)' })).toHaveAttribute('data-state', 'active');
    expect(list).toHaveBeenCalledWith(
      { status: 'failed', page_size: 50, cursor: undefined },
      expect.anything(),
    );
    const row = screen.getByText('17').closest('tr');
    if (row === null) throw new Error('no row');
    const cells = within(row);
    expect(cells.getByText('Failed')).toBeInTheDocument();
    expect(cells.getByText('profile · thread/t-1')).toBeInTheDocument();
    expect(cells.getByText(/\+1 more/)).toBeInTheDocument();
    expect(cells.getByText('notify')).toBeInTheDocument();
    expect(cells.getByText('Zq3vK8mP2xL9…')).toHaveAttribute('title', 'Zq3vK8mP2xL9wT4nR7bY1c');
    expect(cells.getByText(/3 minutes ago/)).toBeInTheDocument();
    expect(cells.getByText('2')).toBeInTheDocument();
    expect(cells.getByText(/^ValueValidationError: x+…$/)).toBeInTheDocument();
  });

  it('scrolls the table in its own named region', async () => {
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, { client: client() });
    expectInScrollRegion(await screen.findByRole('table'), 'Pending saves');
  });

  it('opens on all outstanding saves when none failed, with a badge per status', async () => {
    const outstanding = [
      save({ id: '1', status: 'pending', run_id: null, calls: [], last_error: null, attempts: 0 }),
      save({ id: '2', status: 'calls' }),
      save({ id: '3', status: 'running' }),
      save({ id: '4', status: 'awaiting_outcome', last_error: null, attempts: 0 }),
      save({ id: '5', status: 'parked', last_error: null, attempts: 0 }),
    ];
    const list = vi
      .fn()
      .mockImplementation(({ status }: { status: string }) =>
        Promise.resolve(
          status === 'failed'
            ? page([], { outstanding: 5, failed: 0, awaiting_outcome: 1, parked: 1 })
            : page(outstanding, { failed: 0 }),
        ),
      );
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ listPendingSaves: list }),
    });
    expect(await screen.findByText('Calls queued')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'All outstanding (5)' })).toHaveAttribute(
      'data-state',
      'active',
    );
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByText('Calling')).toBeInTheDocument();
    expect(screen.getByText('Awaiting reply')).toBeInTheDocument();
    expect(screen.getByText('Parked')).toBeInTheDocument();
    const pendingRow = screen.getByText('1').closest('tr');
    if (pendingRow === null) throw new Error('no row');
    expect(within(pendingRow).getAllByText('—')).toHaveLength(3); // calls, run, last error
    expect(within(pendingRow).queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('labels each tab with its total and lists the totals in the summary', async () => {
    const list = vi
      .fn()
      .mockResolvedValue(
        page([save()], { outstanding: 6, failed: 1, awaiting_outcome: 2, parked: 1 }),
      );
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ listPendingSaves: list }),
    });
    expect(await screen.findByTestId('pending-saves-summary')).toHaveTextContent(
      '6 outstanding · 1 failed · 2 awaiting reply · 1 parked',
    );
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Failed (1)',
      'Awaiting reply (2)',
      'Parked (1)',
      'All outstanding (6)',
    ]);
  });

  it('reads each held tab through its own server filter', async () => {
    const user = userEvent.setup({ delay: null });
    const awaiting = save({ id: '8', status: 'awaiting_outcome', last_error: null, attempts: 0 });
    const parked = save({ id: '9', status: 'parked', last_error: null, attempts: 0 });
    const list = byStatus(
      { awaiting_outcome: [awaiting], parked: [parked], outstanding: [awaiting, parked] },
      HELD_TOTALS,
    );
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ listPendingSaves: list }),
    });
    await user.click(await screen.findByRole('tab', { name: 'Awaiting reply (2)' }));
    expect(await screen.findByText('8')).toBeInTheDocument();
    expect(screen.queryByText('9')).toBeNull();
    expect(list).toHaveBeenCalledWith(
      { status: 'awaiting_outcome', page_size: 50, cursor: undefined },
      expect.anything(),
    );
    await user.click(screen.getByRole('tab', { name: 'Parked (1)' }));
    expect(await screen.findByText('9')).toBeInTheDocument();
    expect(screen.queryByText('8')).toBeNull();
    expect(list).toHaveBeenCalledWith(
      { status: 'parked', page_size: 50, cursor: undefined },
      expect.anything(),
    );
  });

  it('offers Discard and no Retry on a held save', async () => {
    const awaiting = save({ id: '8', status: 'awaiting_outcome', last_error: null, attempts: 0 });
    const parked = save({ id: '9', status: 'parked', last_error: null, attempts: 0 });
    const running = save({ id: '3', status: 'running', last_error: null });
    const list = byStatus({ outstanding: [awaiting, parked, running] }, HELD_TOTALS);
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ listPendingSaves: list }),
    });
    for (const id of ['8', '9']) {
      const row = (await screen.findByText(id)).closest('tr');
      if (row === null) throw new Error('no row');
      expect(within(row).getByRole('button', { name: 'Discard' })).toBeInTheDocument();
      expect(within(row).queryByRole('button', { name: 'Retry' })).toBeNull();
    }
    const runningRow = screen.getByText('3').closest('tr');
    if (runningRow === null) throw new Error('no row');
    expect(within(runningRow).queryByRole('button')).toBeNull();
  });

  it('says a discarded held save will not apply when its reply arrives', async () => {
    const user = userEvent.setup({ delay: null });
    const awaiting = save({ id: '8', status: 'awaiting_outcome', last_error: null, attempts: 0 });
    const api = client({
      listPendingSaves: byStatus({ outstanding: [awaiting] }, HELD_TOTALS),
      discardPendingSave: vi.fn().mockResolvedValue({ discarded: '8' }),
    });
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, { client: api });
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    const dialog = await screen.findByRole('dialog', { name: 'Discard pending save 8?' });
    expect(dialog).toHaveTextContent(
      'Its record writes and deferred calls are dropped and will not apply when the reply arrives or the turn resumes.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Discard save' }));
    await waitFor(() => {
      expect(api.discardPendingSave).toHaveBeenCalledWith('8');
    });
  });

  it('retries a failed save and reports it applied', async () => {
    const user = userEvent.setup({ delay: null });
    const api = client();
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, { client: api });
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Save 17 applied.')).toBeInTheDocument();
    expect(api.retryPendingSave).toHaveBeenCalledWith('17');
  });

  it('reports a requeued save and a save that failed again', async () => {
    const user = userEvent.setup({ delay: null });
    const retry = vi
      .fn()
      .mockResolvedValueOnce({ id: '17', status: 'calls', last_error: null })
      .mockResolvedValueOnce({
        id: '17',
        status: 'failed',
        last_error: 'ValueValidationError: still refused',
      });
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ retryPendingSave: retry }),
    });
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Save 17 is queued again.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(
      await screen.findByText('Save 17 failed again: ValueValidationError: still refused'),
    ).toBeInTheDocument();
  });

  it('shows a failed retry under its row', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({
        retryPendingSave: vi
          .fn()
          .mockRejectedValue(new ApiError('pending save 17 is not failed', 409)),
      }),
    });
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('pending save 17 is not failed');
    expect(alert).toHaveStyle({ color: 'var(--tai-color-err-text)' });
  });

  it('discards a failed save after the confirmation', async () => {
    const user = userEvent.setup({ delay: null });
    const api = client();
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, { client: api });
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    const dialog = await screen.findByRole('dialog', { name: 'Discard pending save 17?' });
    expect(dialog).toHaveTextContent(
      'What it has not applied is dropped; records already applied stay. The held subjects are released.',
    );
    expect(api.discardPendingSave).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Discard save' }));
    await waitFor(() => {
      expect(api.discardPendingSave).toHaveBeenCalledWith('17');
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('a discard answered after its Cancel keeps the confirm open now, and reads the saves again', async () => {
    const user = userEvent.setup({ delay: null });
    let land: () => void = () => undefined;
    const discardPendingSave = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        land = () => {
          resolve({ discarded: '17' });
        };
      }),
    );
    const listPendingSaves = vi
      .fn()
      .mockResolvedValueOnce(page([save()]))
      .mockResolvedValue(page([save({ attempts: 7 })]));
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ discardPendingSave, listPendingSaves }),
    });
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await user.click(await screen.findByRole('button', { name: 'Discard save' }));
    await waitFor(() => {
      expect(discardPendingSave).toHaveBeenCalledOnce();
    });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Discard' }));
    await screen.findByRole('dialog', { name: 'Discard pending save 17?' });

    land();
    expect(await screen.findByText('7')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Discard pending save 17?' })).toBeInTheDocument();
  });

  it('loads the next page and hides Load more at the end', async () => {
    const user = userEvent.setup({ delay: null });
    const list = vi
      .fn()
      .mockResolvedValueOnce(
        page([save({ id: '20' })], { next_cursor: '20', outstanding: 2, failed: 2 }),
      )
      .mockResolvedValueOnce(page([save({ id: '19' })], { outstanding: 2, failed: 2 }));
    renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({ listPendingSaves: list }),
    });
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('19')).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith(
      { status: 'failed', page_size: 50, cursor: '20' },
      expect.anything(),
    );
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('keeps the focus in the list when a save retried by keyboard is queued, then leaves', async () => {
    const user = userEvent.setup();
    const other = save({ id: '18' });
    const list = vi
      .fn()
      .mockResolvedValueOnce(page([save(), other]))
      .mockResolvedValueOnce(page([save({ status: 'pending' }), other]))
      .mockResolvedValue(page([other]));
    const { queryClient } = renderWithFullAccess(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: client({
        listPendingSaves: list,
        retryPendingSave: vi
          .fn()
          .mockResolvedValue({ id: '17', status: 'pending', last_error: null }),
      }),
    });
    const row = (await screen.findByRole('cell', { name: '17' })).closest('tr') as HTMLElement;
    within(row).getByRole('button', { name: 'Retry' }).focus();
    await user.keyboard('{Enter}');
    await within(row).findByText('Pending');
    expect(row).toContainElement(document.activeElement as HTMLElement);

    await queryClient.invalidateQueries();
    await waitFor(() => {
      expect(row).not.toBeInTheDocument();
    });
    expect(document.body).not.toHaveFocus();
    expect(screen.getByRole('table')).toContainElement(document.activeElement as HTMLElement);
  });
});
