/** Where the focus stands once a pressed button has left the page. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, type Ref, useLayoutEffect, useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';

import { ActionButton, Button } from './primitives';

interface HostProps {
  readonly Control: typeof ActionButton;
  readonly buttonRef?: Ref<HTMLButtonElement>;
}

/** A button its own press takes off the page, with the block right around it. */
function LeavingHost({ Control, buttonRef }: HostProps) {
  const [shown, setShown] = useState(true);
  return (
    <section aria-label="filters">
      {shown ? (
        <div>
          <Control
            type="button"
            ref={buttonRef}
            onClick={() => {
              setShown(false);
            }}
          >
            Clear
          </Control>
        </div>
      ) : null}
    </section>
  );
}

/** "Edit", replaced by a field the page focuses itself; "Done" brings it back. */
function EditHost({ Control }: HostProps) {
  const [editing, setEditing] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (editing) field.current?.focus();
  }, [editing]);
  return (
    <section aria-label="name">
      {editing ? (
        <>
          <input ref={field} aria-label="Name" />
          <Control
            type="button"
            onClick={() => {
              setEditing(false);
            }}
          >
            Done
          </Control>
        </>
      ) : (
        <Control
          type="button"
          onClick={() => {
            setEditing(true);
          }}
        >
          Edit
        </Control>
      )}
    </section>
  );
}

describe.each([
  ['Button', Button],
  ['ActionButton', ActionButton],
])('%s that leaves the page', (_name, Control) => {
  it('gives the focus to the nearest element still there, and fills the caller’s ref', async () => {
    const user = userEvent.setup();
    const buttonRef = createRef<HTMLButtonElement>();
    render(<LeavingHost Control={Control} buttonRef={buttonRef} />);
    expect(buttonRef.current).toBe(screen.getByRole('button', { name: 'Clear' }));
    await user.tab();
    await user.keyboard('{Enter}');

    expect(screen.queryByRole('button')).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'filters' })).toHaveFocus();
    });
    expect(buttonRef.current).toBeNull();
  });

  it('leaves the focus where the page places it, and gives it back where the page does not', async () => {
    const user = userEvent.setup();
    render(<EditHost Control={Control} />);
    await user.tab();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();

    await user.tab();
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'name' })).toHaveFocus();
    });
  });
});
