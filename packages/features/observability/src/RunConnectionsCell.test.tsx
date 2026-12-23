import type { Run } from '@tai42/api-client';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { RunConnectionsCell } from './RunConnectionsCell';

function connection(connectionId: string, shared: boolean) {
  return { known: true as const, entry: { connection_id: connectionId, shared } };
}

function setting(name: string) {
  return { known: true as const, entry: { setting: name } };
}

function renderCell(connections: Run['connections']): HTMLElement {
  render(
    <table>
      <tbody>
        <tr>
          <RunConnectionsCell connections={connections} />
        </tr>
      </tbody>
    </table>,
  );
  return screen.getByRole('cell');
}

describe('RunConnectionsCell', () => {
  it.each<[string, Run['connections'], string, string | null]>([
    ['connections', [connection('c1', false), connection('c2', false)], '2', 'c1, c2'],
    [
      'shared connections',
      [connection('c1', true), connection('c2', false), connection('c3', true)],
      '3 (2 shared)',
      'c1, c2, c3',
    ],
    ['a fall-back setting', [setting('MODEL_TOKEN')], 'setting MODEL_TOKEN', null],
    [
      'a setting recorded before a connection',
      [setting('MODEL_TOKEN'), connection('c1', true)],
      '1 (1 shared), setting MODEL_TOKEN',
      'c1',
    ],
    [
      'an entry it cannot read beside one it can',
      [{ known: false, raw: { other: 1 } }, connection('c1', false)],
      '2',
      'c1',
    ],
    ['no entry', [], '—', null],
    ['a row without the field', null, '—', null],
  ])('words %s', (_case, connections, text, title) => {
    const cell = renderCell(connections);
    expect(cell.textContent).toBe(text);
    expect(cell.getAttribute('title')).toBe(title);
  });
});
