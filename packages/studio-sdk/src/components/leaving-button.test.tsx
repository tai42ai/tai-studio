import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { LeavingButton } from './leaving-button';

function Section({ onClick }: { readonly onClick: () => void }) {
  const [shown, setShown] = useState(true);
  return (
    <section aria-label="filters">
      {shown ? (
        <form>
          <LeavingButton
            variant="ghost"
            onClick={() => {
              onClick();
              setShown(false);
            }}
          >
            Clear filters
          </LeavingButton>
        </form>
      ) : null}
    </section>
  );
}

describe('LeavingButton', () => {
  it('is a Button that submits no form', () => {
    render(<Section onClick={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'Clear filters' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveClass('tai-btn-ghost');
  });

  it('leaves the keyboard focus with what held it', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Section onClick={onClick} />);
    await user.tab();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button')).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'filters' })).toHaveFocus();
    });
  });
});
