import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { projectionReaching, writeSession } from '../hooks/test-write-session';
import { OutsideAccessNote } from './outside-access-note';

it("says its words as a status once the session's access is known", async () => {
  render(<OutsideAccessNote>Saving is outside your access.</OutsideAccessNote>, {
    wrapper: writeSession({}, { projection: projectionReaching() }),
  });
  expect(screen.queryByText('Saving is outside your access.')).toBeNull();
  expect(await screen.findByRole('status')).toHaveTextContent('Saving is outside your access.');
  expect(screen.queryByRole('alert')).toBeNull();
});
