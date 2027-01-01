/**
 * One row of the runs table: the caller's own whole and another principal's as its facts,
 * its links, and the drill-in on a row that carries a trace and none on a row without one.
 */
import type { Run } from '@tai42/api-client';
import { formatTimestamp } from '@tai42/studio-sdk';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ObservabilityPage } from './ObservabilityPage';
import { renderWithProviders } from './test-utils';
import { factsRun, onePage, ownRun, runsClient } from './test-utils-runs';

/** The caller's own turn of a session, with one nested call. */
function turnRun(): Run {
  return {
    ...ownRun('r1', 't1'),
    kind: 'turn',
    tool: null,
    session: 's1',
    turn: 3,
    calls: [{ known: false, raw: null }],
  };
}

/** The texts of a row's cells after the first, whose text is the viewer's locale's. */
function cellTexts(row: HTMLElement): (string | null)[] {
  return [...row.children].slice(1).map((td) => td.textContent);
}

describe('RunRow', () => {
  it("renders the caller's own row whole and another principal's as its facts", async () => {
    const client = runsClient({ listRuns: onePage([ownRun('r1', 't1'), factsRun()]) });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

    const own = await screen.findByTestId('run-row-r1');
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'When',
      'Run',
      'Kind',
      'Door',
      'Principal',
      'Tool',
      'Preset',
      'Outcome',
      'Duration',
      'Cost',
      'Tokens',
      'Session',
      'Connections',
      'Attempts',
      'Calls',
      'Trace',
    ]);
    expect(own.firstElementChild?.textContent).toBe(formatTimestamp('2026-01-01T00:00:00Z'));
    expect(cellTexts(own)).toEqual([
      'r1',
      'Tool run',
      'api:tools',
      'alicekey key-1',
      'summarize',
      'nightly v2',
      'Success',
      '1.5s',
      '$0.100',
      '100 / 20',
      '—',
      '1',
      '2',
      '—',
      'View',
    ]);

    const facts = screen.getByTestId('run-row-facts');
    expect(cellTexts(facts)).toEqual([
      '—',
      'Turn',
      'api:sessions',
      "Another person's",
      '—',
      'shared-preset',
      'Parked',
      'running',
      '$0.020',
      '10 / —',
      '—',
      '—',
      '—',
      '—',
      '—',
    ]);
    expect(within(facts).getByText("Another person's")).toHaveClass('tai-muted');
    expect(within(facts).getByText('running')).toHaveClass('tai-muted');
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

  it('keeps the tool and the preset with its version on one line', async () => {
    const run = { ...ownRun('r1', null), tool: 'digest-notes', preset: 'nightly-digest' };
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client: runsClient({ listRuns: onePage([run]) }),
    });

    for (const text of ['digest-notes', 'nightly-digest v2']) {
      expect(await screen.findByRole('cell', { name: text })).toHaveStyle({ whiteSpace: 'nowrap' });
    }
  });

  it('right-aligns the numeric columns', async () => {
    const client = runsClient({ listRuns: onePage([ownRun('r1', 't1')]) });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

    const row = await screen.findByTestId('run-row-r1');
    expect(row.querySelectorAll('td[data-numeric="true"]')).toHaveLength(4);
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

  it('is no keyboard stop itself: its View link opens the trace, preserving filters', async () => {
    const user = userEvent.setup();
    const client = runsClient({ listRuns: onePage([ownRun('r1', 't1')]) });
    const { navigate } = renderWithProviders(
      <ObservabilityPage search={{ tab: 'runs', outcome: 'success' }} />,
      { client },
    );

    const row = await screen.findByTestId('run-row-r1');
    expect(row).not.toHaveAttribute('tabindex');
    within(row).getByRole('link', { name: 'View' }).focus();
    await user.keyboard('{Enter}');
    expect(navigate.mock.calls).toEqual([
      ['observability', { tab: 'runs', outcome: 'success', trace: 't1' }],
    ]);
  });

  it("links a turn's row to its session, opening the session alone", async () => {
    const user = userEvent.setup();
    const client = runsClient({ listRuns: onePage([turnRun()]) });
    const { navigate } = renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client,
    });

    await user.click(await screen.findByRole('link', { name: 'Turn 3' }));
    expect(navigate.mock.calls).toEqual([['agents', { tab: 'sessions', session: 's1' }]]);
  });

  it('opens no trace from a click on the calls disclosure or in its body', async () => {
    const user = userEvent.setup();
    const client = runsClient({ listRuns: onePage([turnRun()]) });
    const { navigate } = renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client,
    });

    await user.click(await screen.findByText('1 call'));
    await user.click(screen.getByRole('columnheader', { name: 'Name' }));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens no trace from a click on the error disclosure or in its text', async () => {
    const user = userEvent.setup();
    const failed: Run = { ...ownRun('r1', 't1'), outcome: 'error', error: 'quota spent' };
    const { navigate } = renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client: runsClient({ listRuns: onePage([failed]) }),
    });

    await user.click(await screen.findByText('Error', { selector: 'summary' }));
    await user.click(screen.getByText('quota spent'));
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<Run>, readonly string[]]>([
    ['a model call', { kind: 'model-call' }, ['Model call']],
    ['a run still going', { outcome: 'running', endedAt: null }, ['Running', 'running']],
    ['a failed run', { outcome: 'error' }, ['Error']],
    ['an aborted run', { outcome: 'aborted' }, ['Aborted']],
    ['a preset with no version', { version: null }, ['nightly']],
    ['a key with no principal', { principal: null }, ['—key key-1']],
    ['a principal with no key', { key: null }, ['alice']],
    ['a run that made no attempt', { attempts: [] }, ['0']],
  ])('words %s', async (_case, fields, texts) => {
    const client = runsClient({ listRuns: onePage([{ ...ownRun('r1', 't1'), ...fields }]) });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

    expect(cellTexts(await screen.findByTestId('run-row-r1'))).toEqual(
      expect.arrayContaining([...texts]),
    );
  });

  it('shows the placeholder for the principal and the preset of a run that has neither', async () => {
    const run = { ...ownRun('r1', 't1'), principal: null, key: null, preset: null, version: null };
    const client = runsClient({ listRuns: onePage([run]) });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

    const texts = cellTexts(await screen.findByTestId('run-row-r1'));
    expect([texts[3], texts[5]]).toEqual(['—', '—']);
  });

  it.each([
    ['running', 'primary'],
    ['success', 'success'],
    ['error', 'danger'],
    ['parked', 'warning'],
    ['aborted', 'neutral'],
  ] as const)('tints the %s outcome as %s', async (outcome, variant) => {
    const client = runsClient({ listRuns: onePage([{ ...ownRun('r1', 't1'), outcome }]) });
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, { client });

    const row = await screen.findByTestId('run-row-r1');
    expect(row.querySelector('[data-variant]')).toHaveAttribute('data-variant', variant);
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
      expect(within(row).queryByRole('link', { name: 'View' })).not.toBeInTheDocument();
      await user.click(row);
    }
    expect(navigate).not.toHaveBeenCalled();
  });
});
