import type { Run } from '@tai42/api-client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { RunOutcomeCell } from './RunOutcomeCell';
import { factsRun, ownRun } from './test-utils-runs';

function renderCell(run: Run): HTMLElement {
  render(
    <table>
      <tbody>
        <tr>
          <RunOutcomeCell outcome={run.outcome} error={run.error} />
        </tr>
      </tbody>
    </table>,
  );
  return screen.getByRole('cell');
}

function failedRun(error: string | null): Run {
  return { ...ownRun('r1', null), outcome: 'error', error };
}

describe('RunOutcomeCell', () => {
  it('discloses the text of a failed run under its badge, as plain text', async () => {
    const user = userEvent.setup();
    const cell = renderCell(failedRun('refused: <b>quota</b> spent'));

    expect(cell.querySelector('[data-variant="danger"]')).toHaveTextContent(/^Error$/);
    const text = screen.getByText('refused: <b>quota</b> spent');
    expect(text).not.toBeVisible();
    await user.click(within(cell).getByText('Error', { selector: 'summary' }));
    expect(text).toBeVisible();
  });

  it('wraps a long text within its measure, its own line breaks kept', () => {
    const long = `first line\n${'x'.repeat(400)}`;
    const cell = renderCell(failedRun(long));

    const text = cell.querySelector<HTMLElement>('details > p');
    expect(text?.textContent).toBe(long);
    expect(text?.style).toMatchObject({
      maxWidth: '60ch',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
    });
  });

  it.each([
    ['a failed run whose error is null', failedRun(null), 'Error'],
    ['a facts-only row', { ...factsRun(), outcome: 'error' as const }, 'Error'],
    ['a run that did not fail', ownRun('r1', null), 'Success'],
  ])('shows the badge alone for %s', (_case, run, word) => {
    const cell = renderCell(run);
    expect(cell.textContent).toBe(word);
    expect(cell.querySelector('details')).toBeNull();
  });
});
