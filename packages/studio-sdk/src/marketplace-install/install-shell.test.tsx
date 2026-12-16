import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { InstallShell } from './install-shell';

describe('InstallShell', () => {
  it('reads "<pending label>…" on the aria-disabled submit of the panel while the install runs, its one name', () => {
    render(
      <InstallShell
        layout="panel"
        title="Install relay"
        submitLabel="Install"
        pendingLabel="Installing"
        isPending
        error={null}
        errorScope="install relay"
        onSubmit={() => undefined}
        onDismiss={() => undefined}
      >
        <p>Installs the relay.</p>
      </InstallShell>,
    );
    const submit = screen.getByRole('button', { name: 'Installing…' });
    expect(submit).toHaveAttribute('aria-disabled', 'true');
    expect(submit).toHaveTextContent(/^Installing…$/);
    expect(screen.queryByRole('button', { name: /^Install$/ })).toBeNull();
  });
});
