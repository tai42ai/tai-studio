/**
 * The keyboard focus where the runs table and a run's trace take each other's place.
 */
import { refocusWindow } from '@tai42/test-support';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ObservabilitySearch } from './filters';
import { ObservabilityPage } from './ObservabilityPage';
import { renderWithLiveUrl } from './test-utils';
import { onePage, ownRun, runsClient } from './test-utils-runs';

function renderPage(initialSearch: ObservabilitySearch) {
  renderWithLiveUrl<'observability'>((search) => <ObservabilityPage search={search} />, {
    client: runsClient({
      listRuns: onePage([ownRun('r1', 't1'), { ...ownRun('r2', 't2'), kind: 'turn' }]),
      getRunTrace: vi.fn(() => new Promise<never>(() => undefined)),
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
});
