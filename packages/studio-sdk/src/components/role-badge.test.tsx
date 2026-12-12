import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { RoleBadge } from './role-badge';

describe('RoleBadge', () => {
  it("shows the role's name", () => {
    const role = 'editor';
    render(<RoleBadge role={role} />);
    expect(screen.getByText('editor')).toBeInTheDocument();
    expect(screen.queryByTestId('no-role-badge')).toBeNull();
  });

  it('reads "No role" in a focusable trigger where the role is null', () => {
    const role = null;
    render(<RoleBadge role={role} />);
    expect(screen.getByTestId('no-role-badge')).toHaveTextContent('No role');
    expect(screen.getByRole('button', { name: 'No role' })).toBeInTheDocument();
  });
});
