/** Where the focus stands as the variables are removed. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { EnvVarRows, useEnvVarRows } from './env-var-rows';

function Host() {
  const editor = useEnvVarRows({ env: { A: '1', B: '2', C: '3' }, secretKeys: [] });
  return (
    <EnvVarRows
      rows={editor.rows}
      readOnly={false}
      secretIdPrefix="env"
      isSecret={() => false}
      isOwned={() => false}
      isDeploymentSet={() => false}
      onKeyChange={vi.fn()}
      onValueChange={vi.fn()}
      onRemove={editor.removeRow}
      onToggleSecret={vi.fn()}
    />
  );
}

it('moves the focus to the next variable as one is removed, then to the last, and keeps it in the page', async () => {
  const user = userEvent.setup();
  render(<Host />);
  screen.getByRole('button', { name: 'Remove variable B' }).focus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Remove variable C' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Remove variable A' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.queryByRole('button', { name: 'Remove variable A' })).toBeNull();
  expect(document.body).not.toHaveFocus();
});
