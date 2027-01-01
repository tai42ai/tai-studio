/** What a key still held from a removal does where the focus lands. */
import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { useFocusAfterRemove } from './useFocusAfterRemove';

function List({ initial }: { readonly initial: readonly number[] }) {
  const [rows, setRows] = useState(initial);
  const { addRef, removeRef, removed } = useFocusAfterRemove(rows);
  return (
    <>
      {rows.map((id, position) => (
        <button
          key={id}
          ref={removeRef(id)}
          type="button"
          onClick={() => {
            removed(position);
            setRows(rows.filter((other) => other !== id));
          }}
        >
          Remove {id}
        </button>
      ))}
      <button ref={addRef} type="button">
        Add
      </button>
    </>
  );
}

/** Whether a `keydown` on `button` is refused before the browser acts on it. */
function refuses(button: HTMLElement, init: KeyboardEventInit): boolean {
  const event = createEvent.keyDown(button, init);
  fireEvent(button, event);
  return event.defaultPrevented;
}

it.each([
  ['the next remove button', [1, 2], 'Remove 2'],
  ['the add button', [1], 'Add'],
])('takes no repeated Enter on %s, and every other press', async (_place, rows, landing) => {
  const user = userEvent.setup();
  render(<List initial={rows} />);
  screen.getByRole('button', { name: 'Remove 1' }).focus();
  await user.keyboard('{Enter}');

  const button = screen.getByRole('button', { name: landing });
  expect(button).toHaveFocus();
  expect(refuses(button, { key: 'Enter', repeat: true })).toBe(true);
  expect(refuses(button, { key: 'Enter' })).toBe(false);
  expect(refuses(button, { key: 'Tab', repeat: true })).toBe(false);
});
