/**
 * Where the focus stands as the rows are removed, what a row left out of the object says, and
 * that the remove button keeps its width beside the inputs.
 */
import type { KeyValueRow } from '@tai42/studio-sdk';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { KeyValueEditor } from './KeyValueEditor';

function Host() {
  const [rows, setRows] = useState<KeyValueRow[]>([
    { key: 'a', value: '1' },
    { key: 'b', value: '2' },
  ]);
  return <KeyValueEditor label="Limits" rows={rows} disabled={false} onChange={setRows} />;
}

it('keeps the focus in the page as each row is removed, the last one too', async () => {
  const user = userEvent.setup();
  render(<Host />);
  for (const name of ['Remove Limits row 2', 'Remove Limits row 1']) {
    screen.getByRole('button', { name }).focus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('button', { name })).toBeNull();
    expect(document.body).not.toHaveFocus();
  }
});

it('says on its row that a value without a name, or with a repeated one, is not used', async () => {
  const user = userEvent.setup();
  render(<Host />);
  const first = screen.getByLabelText('Limits key 1');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.clear(first);
  expect(first).toBeInvalid();
  expect(first).toHaveAccessibleDescription(
    'Value 1 has no name, so it is not used. Name it or remove it.',
  );
  await user.type(first, 'b ');
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Value 1 is not used: a later one is also named "b". Rename or remove it.',
  );
  await user.click(screen.getByRole('button', { name: 'Remove Limits row 2' }));
  expect(first).toBeValid();
  await user.click(screen.getByRole('button', { name: 'Add Limits row' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('keeps the width of the remove button beside the inputs', () => {
  render(<Host />);
  expect(screen.getByRole('button', { name: 'Remove Limits row 1' })).toHaveStyle({
    flexShrink: 0,
  });
});
