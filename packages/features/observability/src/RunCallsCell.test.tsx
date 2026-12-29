import type { Run, RunCall } from '@tai42/api-client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { RunCallsCell } from './RunCallsCell';

function call(
  name: string,
  rest: Partial<Pick<RunCall, 'attempts' | 'cost_usd' | 'connection' | 'principal'>>,
) {
  return {
    known: true as const,
    entry: {
      call_id: `id-${name}`,
      name,
      arguments_digest: 'd',
      ok: true as const,
      result: null,
      attempts: [],
      cost_usd: null,
      connection: null,
      ...rest,
    },
  };
}

function renderCell(calls: Run['calls']): void {
  render(
    <table>
      <tbody>
        <tr data-testid="row">
          <RunCallsCell calls={calls} />
        </tr>
      </tbody>
    </table>,
  );
}

describe('RunCallsCell', () => {
  it('discloses the calls with their attempts, cost and connection', async () => {
    const user = userEvent.setup();
    renderCell([
      call('search', {
        attempts: [{ known: true, entry: { attempt: 1, outcome: 'success' } }],
        cost_usd: 0.25,
        connection: { connection_id: 'c1', shared: true },
      }),
      call('fetch', { connection: { connection_id: 'c2', shared: false } }),
      call('ask', { connection: { setting: 'MODEL_TOKEN' } }),
      call('echo', {}),
    ]);

    const name = screen.getByText('search');
    expect(name).not.toBeVisible();
    await user.click(screen.getByText('4 calls'));
    expect(name).toBeVisible();
    expect(name).toHaveClass('tai-mono');

    const table = within(screen.getByTestId('row')).getByRole('table');
    expect(
      within(table)
        .getAllByRole('row')
        .map((row) => [...row.children].map((cell) => cell.textContent)),
    ).toEqual([
      ['Name', 'Attempts', 'Cost', 'Connection'],
      ['search', '1', '$0.250', 'c1 shared'],
      ['fetch', '0', '—', 'c2'],
      ['ask', '0', '—', 'setting MODEL_TOKEN'],
      ['echo', '0', '—', '—'],
    ]);
  });

  it('says who acted under the name of a call that carries a principal, and of no other', async () => {
    const user = userEvent.setup();
    renderCell([
      call('search', { principal: 'Alice' }),
      call('fetch', { principal: null }),
      call('echo', {}),
    ]);

    await user.click(screen.getByText('3 calls'));
    expect(screen.getByText('as Alice')).toBeVisible();
    expect(screen.getByRole('cell', { name: 'search as Alice' })).toContainElement(
      screen.getByText('search'),
    );
    expect(screen.getAllByText(/^as /)).toHaveLength(1);
  });

  it('counts a call it cannot read and shows it as served', async () => {
    const user = userEvent.setup();
    renderCell([{ known: false, raw: { title: 'newer' } }, call('echo', {})]);

    await user.click(screen.getByText('2 calls'));
    expect(screen.getByText('echo')).toBeVisible();
    await user.click(screen.getByText('Object(1)'));
    expect(screen.getByText(/newer/)).toBeVisible();
  });

  it('counts one call in the singular', () => {
    renderCell([call('echo', {})]);
    expect(screen.getByText('1 call')).toBeInTheDocument();
  });

  it.each([
    ['no call', []],
    ['a row without the field', null],
  ])('shows the placeholder for %s', (_case, calls) => {
    renderCell(calls);
    expect(screen.getByRole('cell').textContent).toBe('—');
  });
});
