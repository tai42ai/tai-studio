/** The text whose height the control takes: its own, a last line break counted. */
import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { GrowingTextarea } from './GrowingTextarea';

describe('GrowingTextarea', () => {
  it.each(['', 'one', 'one\ntwo\n'])('is sized by an unseen copy of %j', (value) => {
    const ref = createRef<HTMLTextAreaElement>();
    render(<GrowingTextarea ref={ref} aria-label="Note" value={value} onChange={vi.fn()} />);
    const control = screen.getByRole('textbox', { name: 'Note' });
    expect(ref.current).toBe(control);
    const copy = control.previousElementSibling;
    expect(copy?.textContent).toBe(`${value}\n`);
    expect(copy).toHaveAttribute('aria-hidden', 'true');
    expect(copy).toHaveClass('tai-textarea');
    expect(copy).not.toBeVisible();
  });
});
