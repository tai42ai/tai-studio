/**
 * The keyboard focus where the runs table takes the place of the dashboard, and where it and
 * a run's trace take each other's.
 */
import type { Run } from '@tai42/api-client';
import { refocusWindow } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ObservabilitySearch } from './filters';
import { ObservabilityPage } from './ObservabilityPage';
import { renderWithLiveUrl } from './test-utils';
import { onePage, ownRun, runsClient } from './test-utils-runs';

const TWO_TRACES: readonly Run[] = [ownRun('r1', 't1'), { ...ownRun('r2', 't2'), kind: 'turn' }];
const ONE_TRACE: readonly Run[] = [ownRun('r1', 't'), ownRun('r2', 't')];

function renderPage(initialSearch: ObservabilitySearch, runs = TWO_TRACES) {
  renderWithLiveUrl<'observability'>((search) => <ObservabilityPage search={search} />, {
    client: runsClient({
      listRuns: onePage([...runs]),
      getRunTrace: vi.fn(() => new Promise<never>(() => undefined)),
      getObservabilityMetrics: vi.fn(() => new Promise<never>(() => undefined)),
    }),
    initialSearch,
  });
  return userEvent.setup();
}

const viewOf = async (runId: string): Promise<HTMLElement> => {
  const link = (await screen.findByTestId(`run-row-${runId}`)).querySelector<HTMLElement>(
    'td:last-child a',
  );
  if (link === null) throw new Error(`the row of ${runId} has no View link`);
  return link;
};

describe('RunsTab — the keyboard focus', () => {
  beforeEach(() => {
    refocusWindow();
  });

  it('goes to the trace View opens, and back to that View', async () => {
    const user = renderPage({ tab: 'runs' });
    const view = await viewOf('r2');
    act(() => {
      view.focus();
    });
    await user.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: 'Trace' })).toHaveFocus();

    await user.tab();
    expect(screen.getByRole('button', { name: 'Back to runs' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await viewOf('r2')).toHaveFocus();
  });

  it('goes back to the View pressed where two rows carry one trace', async () => {
    const user = renderPage({ tab: 'runs' }, ONE_TRACE);
    const view = await viewOf('r2');
    act(() => {
      view.focus();
    });
    await user.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: 'Trace' })).toHaveFocus();

    await user.tab();
    await user.keyboard('{Enter}');
    expect(await viewOf('r2')).toHaveFocus();
  });

  it('goes back to the row a pointer opened', async () => {
    const user = renderPage({ tab: 'runs' }, ONE_TRACE);
    const [firstCell] = within(await screen.findByTestId('run-row-r2')).getAllByRole('cell');
    if (firstCell === undefined) throw new Error('the row of r2 has no cell');
    await user.click(firstCell);
    expect(screen.getByRole('region', { name: 'Trace' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Back to runs' }));
    expect(await viewOf('r2')).toHaveFocus();
  });

  it('returns to the runs, not to a row, from a trace the address opened', async () => {
    const user = renderPage({ tab: 'runs', trace: 't1' });
    await user.click(screen.getByRole('button', { name: 'Back to runs' }));
    const view = await viewOf('r1');
    expect(document.activeElement).toContainElement(screen.getByRole('table'));
    expect(view).not.toHaveFocus();
    expect(document.body).not.toHaveFocus();
  });

  it('stays in the tab where no row of the trace is listed on the way back', async () => {
    const user = renderPage({ tab: 'runs', trace: 'elsewhere' });
    await user.click(screen.getByRole('button', { name: 'Back to runs' }));
    await screen.findByTestId('run-row-r1');
    await waitFor(() => {
      expect(document.activeElement).toContainElement(screen.getByRole('table'));
    });
    expect(document.body).not.toHaveFocus();
  });

  it('is not taken by a trace the address opens', () => {
    renderPage({ tab: 'runs', trace: 't1' });
    expect(screen.getByRole('region', { name: 'Trace' })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('goes to the runs View runs opens', async () => {
    const user = renderPage({});
    act(() => {
      screen.getByRole('button', { name: 'View runs' }).focus();
    });
    await user.keyboard('{Enter}');
    const panel = screen.getByRole('tabpanel', { name: 'Runs' });
    expect(panel).toHaveFocus();
    expect(panel).toContainElement(await viewOf('r1'));
    expect(panel).toHaveFocus();
  });

  it('stays on the Runs tab pressed itself, after View runs was too', async () => {
    const user = renderPage({});
    await user.click(screen.getByRole('button', { name: 'View runs' }));
    await user.click(screen.getByRole('tab', { name: 'Dashboard' }));
    await user.click(screen.getByRole('tab', { name: 'Runs' }));
    expect(await viewOf('r1')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Runs' })).toHaveFocus();
  });

  it('is not taken by runs the address opens', async () => {
    renderPage({ tab: 'runs' });
    expect(await viewOf('r1')).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });
});
