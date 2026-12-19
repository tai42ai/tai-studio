/**
 * One row of the runs table: the caller's own whole and another principal's as its facts,
 * and the drill-in on a row that carries a trace and none on a row without one.
 */
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ObservabilityPage } from './ObservabilityPage';
import { renderWithProviders } from './test-utils';
import { factsRun, onePage, ownRun, runsClient } from './test-utils-runs';

describe('RunRow', () => {
  it("renders the caller's own row whole and another principal's as its facts", async () => {
    const client = runsClient({ listRuns: onePage([ownRun('r1', 't1'), factsRun()]) });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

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
    const client = runsClient({ listRuns: onePage([ownRun('Zq3vK8mP2xL9wT4nR7bY1c', 't1')]) });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

    const row = await screen.findByTestId('run-row-Zq3vK8mP2xL9wT4nR7bY1c');
    expect(within(row).getByText('Zq3vK8mP2xL9…')).toHaveAttribute(
      'title',
      'Zq3vK8mP2xL9wT4nR7bY1c',
    );
  });

  it('right-aligns the numeric columns', async () => {
    const client = runsClient({ listRuns: onePage([ownRun('r1', 't1')]) });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

    const row = await screen.findByTestId('run-row-r1');
    expect(row.querySelectorAll('td[data-numeric="true"]')).toHaveLength(7);
    expect(screen.getByRole('columnheader', { name: 'Cost' })).toHaveAttribute(
      'data-numeric',
      'true',
    );
  });

  it('drills into a trace preserving filters when a row that carries one is clicked', async () => {
    const user = userEvent.setup();
    const client = runsClient({ listRuns: onePage([ownRun('r1', 't1')]) });
    const { navigate } = renderWithProviders(
      <ObservabilityPage search={{ tab: 'runs', outcome: 'success' }} />,
      { client },
    );

    await user.click(await screen.findByTestId('run-row-r1'));
    expect(navigate).toHaveBeenCalledWith('observability', {
      tab: 'runs',
      outcome: 'success',
      trace: 't1',
    });
  });

  it('drills in from the keyboard on Enter', async () => {
    const user = userEvent.setup();
    const client = runsClient({ listRuns: onePage([ownRun('r1', 't1')]) });
    const { navigate } = renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client,
    });

    const row = await screen.findByTestId('run-row-r1');
    act(() => {
      row.focus();
    });
    await user.keyboard('{Enter}');
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'runs', trace: 't1' });
  });

  it('offers no drill-in on a facts-only row or a row that opened no trace', async () => {
    const user = userEvent.setup();
    const client = runsClient({ listRuns: onePage([ownRun('r1', null), factsRun()]) });
    const { navigate } = renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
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
});
