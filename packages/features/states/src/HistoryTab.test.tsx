/**
 * The History tab: migrations render newest first with the newest one's program beneath;
 * a row is selected from the keyboard by its version button; loading, empty, failed (with Retry)
 * and 501 reads each show their own state, a failed re-read keeps the rows, and a caller without
 * writes reads the tab as any other.
 */
import { ApiError, type StateDetail, type StateMigration } from '@tai42/api-client';
import { refocusWindow } from '@tai42/test-support';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { HistoryTab } from './HistoryTab';
import { fullProjection, renderWithProviders } from './test-utils';

const state = {
  name: 'notes',
  description: '',
  schema: {},
  subject_kinds: ['thread'],
  default_subject_kind: 'thread',
  retention_days: null,
  attachments: [],
} as unknown as StateDetail;

const NEWEST: StateMigration = {
  from_version: 2,
  to_version: 3,
  program: 'del(.draft)',
  records: 12,
  applied_at: '2026-01-02T10:00:00Z',
  door: 'api:states',
  actor: 'alice',
  template: 'summary',
  path: ['notes', 'summary'],
};
const OLDEST: StateMigration = {
  from_version: 1,
  to_version: 2,
  program: '.title = (.title // "untitled")',
  records: 4,
  applied_at: '2026-01-01T10:00:00Z',
  door: 'api:states',
  actor: null,
  template: null,
  path: null,
};

function renderTab(listStateMigrations: Mock, projection = fullProjection()) {
  return renderWithProviders(<HistoryTab state={state} />, {
    client: { listStateMigrations },
    projection,
  });
}

describe('HistoryTab', () => {
  it('lists the migrations in the served order with the newest program beneath', async () => {
    const list = vi.fn().mockResolvedValue([NEWEST, OLDEST]);
    renderTab(list);
    const newest = await screen.findByRole('row', { name: /2 to 3/ });
    expect(list.mock.calls[0]?.[0]).toBe('notes');
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Version',
      'Records',
      'Template',
      'Path',
      'Applied',
      'Door',
      'Actor',
    ]);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows[0]).toBe(newest);
    expect(newest).toHaveAttribute('aria-current', 'true');
    expect(within(newest).getByText('12')).toBeInTheDocument();
    expect(within(newest).getByText('api:states')).toBeInTheDocument();
    expect(within(newest).getByText('alice')).toBeInTheDocument();
    expect(within(newest).getByText('summary')).toBeInTheDocument();
    expect(within(newest).getByText('notes / summary')).toBeInTheDocument();
    // A re-declare with no actor: no template, no path, no actor.
    const [, oldest] = rows;
    if (oldest === undefined) throw new Error('no second row');
    expect(within(oldest).getAllByText('—')).toHaveLength(3);
    expect(screen.getByTestId('migration-history-program')).toHaveTextContent('del(.draft)');
  });

  it('shows a template attached at the root by its root marker', async () => {
    renderTab(vi.fn().mockResolvedValue([{ ...NEWEST, path: [] }]));
    expect(await screen.findByText('(root)')).toBeInTheDocument();
  });

  it('selects a row from the keyboard by its version button', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(vi.fn().mockResolvedValue([NEWEST, OLDEST]));
    const oldest = await screen.findByRole('row', { name: /1 to 2/ });
    const version = within(oldest).getByRole('button', { name: '1 to 2' });
    version.focus();
    expect(version).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(oldest).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('row', { name: /2 to 3/ })).not.toHaveAttribute('aria-current');
    expect(screen.getByTestId('migration-history-program')).toHaveTextContent('untitled');
  });

  it('keeps a long program in its own scroll region', async () => {
    const program = Array.from({ length: 200 }, (_, i) => `| .f${String(i)} = 1`).join('\n');
    renderTab(vi.fn().mockResolvedValue([{ ...NEWEST, program }]));
    const region = await screen.findByTestId('migration-history-program');
    expect(region.style.overflowY).toBe('auto');
    expect(region.style.maxHeight).toBe('24rem');
    expect(region).toHaveTextContent('.f199 = 1');
  });

  it('shows a skeleton while the read is in flight', () => {
    const { container } = renderTab(vi.fn().mockReturnValue(new Promise(() => undefined)));
    expect(container.querySelector('.tai-skeleton')).toBeInTheDocument();
  });

  it('says a never-migrated schema has no migrations', async () => {
    renderTab(vi.fn().mockResolvedValue([]));
    expect(await screen.findByText('No migrations')).toBeInTheDocument();
    expect(screen.getByText("This state's schema has never been migrated.")).toBeInTheDocument();
  });

  it('shows a failed read with a Retry that reads again', async () => {
    const user = userEvent.setup({ delay: null });
    const list = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('the store is unreachable', 500))
      .mockResolvedValueOnce([NEWEST]);
    renderTab(list);
    expect(await screen.findByText('the store is unreachable')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('row', { name: /2 to 3/ })).toBeInTheDocument();
  });

  it("keeps the rows over a failed re-read, said on the screen's line", async () => {
    renderTab(
      vi.fn().mockResolvedValueOnce([NEWEST]).mockRejectedValue(new ApiError('history down', 502)),
    );
    expect(await screen.findByRole('row', { name: /2 to 3/ })).toBeInTheDocument();
    refocusWindow();
    expect(
      await screen.findByText(/^Could not refresh states: .*history down/),
    ).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /2 to 3/ })).toBeInTheDocument();
  });

  it('shows FeatureDisabled on a 501', async () => {
    renderTab(vi.fn().mockRejectedValue(new ApiError('no store', 501)));
    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
  });

  it('reads for a caller without any write', async () => {
    renderTab(vi.fn().mockResolvedValue([NEWEST]), fullProjection({ admin: false }));
    expect(await screen.findByRole('row', { name: /2 to 3/ })).toBeInTheDocument();
  });
});
