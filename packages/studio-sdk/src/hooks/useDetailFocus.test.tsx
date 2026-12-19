import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDetailFocus } from './useDetailFocus';

interface PageProps {
  readonly selected?: string;
  readonly ids?: readonly string[];
  /** The detail's heading is there, its record read. */
  readonly read?: boolean;
  readonly openerOf?: (id: string) => string | undefined;
}

const linkOf = (id: string) => `[aria-label="Open ${CSS.escape(id)}"]`;

function Page({ selected, ids = ['a', 'b "two"'], read = true, openerOf = linkOf }: PageProps) {
  const { listRef, detailRef } = useDetailFocus(selected, openerOf);
  return (
    <>
      <div ref={listRef} data-testid="list">
        {ids.map((id) => (
          <a key={id} href="/" aria-label={`Open ${id}`}>
            {id}
          </a>
        ))}
      </div>
      {selected !== undefined && read ? (
        <h2 ref={detailRef} tabIndex={-1}>
          {selected}
        </h2>
      ) : null}
    </>
  );
}

const heading = () => screen.getByRole('heading');

describe('useDetailFocus', () => {
  it('moves the focus to the detail of a selection made on the page', () => {
    const { rerender } = render(<Page />);
    rerender(<Page selected="a" />);
    expect(heading()).toHaveFocus();
  });

  it('waits for a detail that is still read', () => {
    const { rerender } = render(<Page read={false} />);
    rerender(<Page selected="a" read={false} />);
    expect(document.body).toHaveFocus();
    rerender(<Page selected="a" />);
    expect(heading()).toHaveFocus();
  });

  it('takes no focus for a selection the page opened with', () => {
    const { rerender } = render(<Page selected="a" read={false} />);
    rerender(<Page selected="a" />);
    expect(heading()).not.toHaveFocus();
  });

  it('returns to what opened the selection, whatever characters name it', () => {
    const { rerender } = render(<Page selected={'b "two"'} />);
    rerender(<Page />);
    expect(screen.getByRole('link', { name: 'Open b "two"' })).toHaveFocus();
  });

  it('returns to the list where what opened the selection is gone', () => {
    const { rerender } = render(<Page selected="a" />);
    rerender(<Page ids={['c']} />);
    const list = screen.getByTestId('list');
    expect(list).toHaveFocus();
    act(() => {
      list.blur();
    });
    expect(list).not.toHaveAttribute('tabindex');
  });

  it('returns to the list where nothing listed opened the selection', () => {
    const nothing = () => undefined;
    const { rerender } = render(<Page openerOf={nothing} />);
    rerender(<Page selected="a" openerOf={nothing} />);
    rerender(<Page openerOf={nothing} />);
    const list = screen.getByTestId('list');
    expect(list).toHaveFocus();
    act(() => {
      list.blur();
    });
    expect(list).not.toHaveAttribute('tabindex');
  });

  it('gives a detail that never came no focus once its selection is cleared', () => {
    const { rerender } = render(<Page />);
    rerender(<Page selected="a" read={false} />);
    rerender(<Page />);
    expect(screen.getByRole('link', { name: 'Open a' })).toHaveFocus();
  });
});
