/** Where the focus stands as the rows are removed. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { KeyValueEditor } from './KeyValueEditor';

function Host() {
  const [rows, setRows] = useState([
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
