import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SharingCard } from './SharingCard';
import { renderWithProviders } from './test-utils';

describe('SharingCard', () => {
  it('says what sharing gives and opens the share', async () => {
    const onShare = vi.fn();
    renderWithProviders(<SharingCard onShare={onShare} />, { client: {} });
    expect(
      screen.getByText('People you share with see this publication and its versions.'),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Share…' }));
    expect(onShare).toHaveBeenCalledOnce();
  });
});
