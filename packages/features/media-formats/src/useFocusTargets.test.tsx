import { Dialog } from '@tai42/studio-sdk';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { expect, it } from 'vitest';

import { useFocusTargets } from './useFocusTargets';

function Rows(): ReactNode {
  const { targetRef, focusOn } = useFocusTargets();
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
      >
        Open
      </button>
      {added ? (
        <div ref={targetRef('row')} tabIndex={-1} data-testid="row">
          New row
        </div>
      ) : null}
      {open ? (
        <Dialog title="Add a row" open>
          <button
            type="button"
            onClick={() => {
              setAdded(true);
              setOpen(false);
              focusOn('row');
            }}
          >
            Add
          </button>
        </Dialog>
      ) : null}
    </>
  );
}

it('gives a new row the focus over the button that opened the closing dialog', async () => {
  const user = userEvent.setup();
  render(<Rows />);
  await user.click(screen.getByRole('button', { name: 'Open' }));
  await user.click(await screen.findByRole('button', { name: 'Add' }));
  await waitFor(() => {
    expect(screen.getByTestId('row')).toHaveFocus();
  });
  // The dialog's own focus return has run by then and takes nothing back.
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.getByTestId('row')).toHaveFocus();
});
