import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { OwedCompletionLine } from './owed-completion-line';

describe('OwedCompletionLine', () => {
  it("shows the server's text as an alert and dismisses on Dismiss", async () => {
    const onDismiss = vi.fn();
    render(<OwedCompletionLine text="the notice was not written" onDismiss={onDismiss} />);
    expect(screen.getByRole('alert')).toHaveTextContent('the notice was not written');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('draws nothing where nothing is owed', () => {
    const { container } = render(<OwedCompletionLine text={null} onDismiss={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
