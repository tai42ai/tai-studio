import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { NotLoadedBadge } from './NotLoadedBadge';

it('says by keyboard what a tool that is not loaded means', async () => {
  const user = userEvent.setup();
  render(<NotLoadedBadge />);
  await user.tab();
  expect(screen.getByRole('button', { name: 'not loaded' })).toHaveFocus();
  expect(await screen.findByRole('tooltip')).toHaveTextContent(
    'This tool is not running here, so this conversion does nothing.',
  );
});
