/** The rows through a rename, and where the focus stands as they are removed. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { EnvVarRows, useEnvVarRows } from './env-var-rows';

/** The settings' keys: one secret, one not. */
const OWNED = new Map([
  ['OWNED_SECRET', true],
  ['OWNED_PLAIN', false],
]);

function Host({
  env = { A: '1', B: '2', C: '3' },
  secretKeys = [],
}: {
  readonly env?: Record<string, string>;
  readonly secretKeys?: readonly string[];
}) {
  const editor = useEnvVarRows({ env, secretKeys }, OWNED);
  return (
    <EnvVarRows
      rows={editor.rows}
      readOnly={false}
      secretIdPrefix="env"
      ownedSecret={OWNED}
      isDeploymentSet={() => false}
      onKeyChange={editor.setKey}
      onValueChange={vi.fn()}
      onRemove={editor.removeRow}
      onSecretChange={editor.setSecret}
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

async function rename(from: string, to: string): Promise<HTMLElement> {
  const user = userEvent.setup();
  const name = screen.getByLabelText(`Name of variable ${from}`);
  await user.clear(name);
  await user.type(name, to);
  return screen.getByLabelText(`Value of variable ${to}`);
}

it.each([
  ['a marked one', 'A'],
  ['one whose setting is secret', 'OWNED_SECRET'],
])('keeps a renamed secret masked and marked: %s', async (_case, key) => {
  render(<Host env={{ [key]: '1' }} secretKeys={['A']} />);
  expect(await rename(key, 'NEW')).toHaveAttribute('type', 'password');
  expect(screen.getByRole('checkbox', { name: 'Secret' })).toBeChecked();
});

it('keeps a marked variable masked under the name of a setting that is not secret', async () => {
  render(<Host env={{ A: '1' }} secretKeys={['A']} />);
  expect(await rename('A', 'OWNED_PLAIN')).toHaveAttribute('type', 'password');
  expect(screen.getByText('owned')).toBeInTheDocument();
  expect(screen.queryByText('secret (owned)')).toBeNull();
});

it("does not mark a variable whose typed name passes through a secret setting's", async () => {
  render(<Host env={{ A: '1' }} />);
  expect(await rename('A', 'OWNED_SECRET_2')).toHaveAttribute('type', 'text');
  expect(screen.getByRole('checkbox', { name: 'Secret' })).not.toBeChecked();
});
