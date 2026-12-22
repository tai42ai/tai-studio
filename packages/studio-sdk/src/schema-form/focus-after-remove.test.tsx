/**
 * Where the focus goes when a row is removed by keyboard: the remove button now at that
 * place, else the last one, else the add button.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { LIST_FORM, MAP_FORM, renderOverJsonText } from './test-json-text-host';

const LIST = { schema: LIST_FORM, rows: ['a', 'b', 'c'], only: ['a'], row: 'Item' };
const MAP = { schema: MAP_FORM, rows: { a: '1', b: '2', c: '3' }, only: { a: '1' }, row: 'entry' };

async function removeByKeyboard(name: string): Promise<void> {
  screen.getByRole('button', { name }).focus();
  await userEvent.setup().keyboard('{Enter}');
}

describe.each([
  ['list', LIST, 'Add item'],
  ['map', MAP, 'Add entry'],
])('SchemaForm — focus after a %s row is removed', (_kind, { schema, rows, only, row }, add) => {
  it.each([
    ['first', 1, 1],
    ['middle', 2, 2],
    ['last', 3, 2],
  ])('moves from the %s row to the remove button now there', async (_place, removed, focused) => {
    renderOverJsonText(schema, rows);
    await removeByKeyboard(`Remove ${row} ${String(removed)}`);
    expect(screen.getAllByRole('button', { name: /^Remove/ })).toHaveLength(2);
    expect(screen.getByRole('button', { name: `Remove ${row} ${String(focused)}` })).toHaveFocus();
  });

  it('moves from the only row to the add button', async () => {
    renderOverJsonText(schema, only);
    await removeByKeyboard(`Remove ${row} 1`);
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(screen.getByRole('button', { name: add })).toHaveFocus();
  });

  it('stays on the add button when a row is added', async () => {
    renderOverJsonText(schema, rows);
    const button = screen.getByRole('button', { name: add });
    await userEvent.setup().click(button);
    expect(screen.getAllByRole('button', { name: /^Remove/ })).toHaveLength(4);
    expect(button).toHaveFocus();
  });
});
