import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { OwnershipBadges, visibilityLabel } from './ownership-badges';

describe('visibilityLabel', () => {
  it('reads nobody as Private, everyone as Shared and named people by their count', () => {
    expect(visibilityLabel(null)).toBe('Private');
    expect(visibilityLabel('*')).toBe('Shared');
    expect(visibilityLabel(['a', 'b', 'c'])).toBe('Shared with 3');
  });
});

describe('OwnershipBadges', () => {
  it('shows the visibility alone on an enabled record', () => {
    render(<OwnershipBadges sharedWith="*" enabled />);
    expect(screen.getByText('Shared')).toBeInTheDocument();
    expect(screen.queryByText('Disabled')).toBeNull();
  });

  it('adds Disabled beside the visibility on a disabled record', () => {
    render(<OwnershipBadges sharedWith={null} enabled={false} />);
    expect(screen.getByText('Private')).toBeInTheDocument();
    expect(screen.getByText('Disabled')).toHaveAttribute('data-variant', 'warning');
  });
});
