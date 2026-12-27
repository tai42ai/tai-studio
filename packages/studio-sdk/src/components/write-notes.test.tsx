import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { WriteNotes } from './write-notes';

describe('WriteNotes', () => {
  it('shows each line as it came, in its order, in a named status', () => {
    render(<WriteNotes scope="rollback" lines={['second <b>first</b>', 'first', 'first']} />);
    const status = screen.getByRole('status', { name: 'rollback notes' });
    const items = within(status).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'second <b>first</b>',
      'first',
      'first',
    ]);
  });
});
