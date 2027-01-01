import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { TargetCard } from './TargetCard';
import { renderWithProviders } from './test-utils';

const HELP = 'The identity of one of your web routes.';
const target = () => screen.getByRole('textbox', { name: 'Target' });

describe('TargetCard', () => {
  it("shows the target under the kind's own help and hands on an edit", async () => {
    const onTargetChange = vi.fn();
    renderWithProviders(
      <TargetCard
        help={HELP}
        target="mai"
        onTargetChange={onTargetChange}
        error={undefined}
        readOnly={false}
        formId="settings"
      />,
      { client: {} },
    );
    expect(target()).toHaveValue('mai');
    expect(target()).toHaveAccessibleDescription(HELP);
    await userEvent.type(target(), 'n');
    expect(onTargetChange).toHaveBeenCalledWith('main');
  });

  it("shows a refused target in the kind's words, and a reader the field alone", () => {
    renderWithProviders(
      <TargetCard
        help={HELP}
        target="main"
        onTargetChange={vi.fn()}
        error="no web route of yours has the identity main"
        readOnly
        formId="settings"
      />,
      { client: {} },
    );
    expect(target()).toBeInvalid();
    expect(target()).toHaveAttribute('readonly');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'no web route of yours has the identity main',
    );
  });
});
