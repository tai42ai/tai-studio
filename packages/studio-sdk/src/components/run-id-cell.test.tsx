import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { RunIdCell } from './run-id-cell';
import { Table, TBody, TR } from './table';

function renderCell(runId: string | null): HTMLElement {
  render(
    <Table>
      <TBody>
        <TR>
          <RunIdCell runId={runId} />
        </TR>
      </TBody>
    </Table>,
  );
  return screen.getByRole('cell');
}

describe('RunIdCell', () => {
  it('cuts a long run id to twelve characters with the whole id as its tooltip', () => {
    const cell = renderCell('Zq3vK8mP2xL9wT4nR7bY1c');
    expect(cell).toHaveTextContent('Zq3vK8mP2xL9…');
    expect(cell).toHaveAttribute('title', 'Zq3vK8mP2xL9wT4nR7bY1c');
  });

  it('shows a run id of twelve characters or fewer whole', () => {
    const cell = renderCell('Zq3vK8mP2xL9');
    expect(cell).toHaveTextContent(/^Zq3vK8mP2xL9$/);
    expect(cell).toHaveAttribute('title', 'Zq3vK8mP2xL9');
  });

  it('shows the placeholder and no tooltip for a row with no run id', () => {
    const cell = renderCell(null);
    expect(cell).toHaveTextContent('—');
    expect(cell).not.toHaveAttribute('title');
  });
});
