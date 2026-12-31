/**
 * `RetryField`: its four choices in order, the one shown for a record that names none, the
 * warning under the two that may act twice, and the choice handed on by press and by key.
 */
import type { RetryLevel } from '@tai42/api-client';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RetryField } from './retry-field';

const NEVER = 'Never';
const NEVER_REACHED = 'Only if the tool was never reached';
const NOT_KNOWN = 'Also when it is not known whether the tool ran';
const RETURNED_FAILURE = 'Also after the tool returned a failure';

function renderField(value?: RetryLevel, disabled = false) {
  const onChange = vi.fn<(next: RetryLevel) => void>();
  render(<RetryField value={value} onChange={onChange} disabled={disabled} />);
  return { onChange, user: userEvent.setup() };
}

describe('RetryField', () => {
  it('names the setting, says what it does and offers the four choices in order', () => {
    renderField();
    expect(
      screen.getByRole('group', { name: 'Try again if the tool fails' }),
    ).toHaveAccessibleDescription('One more try, then the call fails.');
    expect(screen.getAllByRole('radio')).toEqual(
      [NEVER, NEVER_REACHED, NOT_KNOWN, RETURNED_FAILURE].map((name) =>
        screen.getByRole('radio', { name }),
      ),
    );
  });

  it('shows the default for a record that names no choice', () => {
    renderField();
    expect(screen.getByRole('radio', { checked: true })).toHaveAccessibleName(NEVER_REACHED);
  });

  it.each<[RetryLevel, string]>([
    ['never', NEVER],
    ['never_reached', NEVER_REACHED],
    ['not_known', NOT_KNOWN],
    ['returned_failure', RETURNED_FAILURE],
  ])('shows %s as "%s"', (value, name) => {
    renderField(value);
    expect(screen.getByRole('radio', { checked: true })).toHaveAccessibleName(name);
  });

  it('warns under the two choices that may act twice, whichever is chosen', () => {
    renderField();
    for (const name of [NOT_KNOWN, RETURNED_FAILURE]) {
      expect(screen.getByRole('radio', { name })).toHaveAccessibleDescription(
        'The tool could act twice.',
      );
    }
    for (const warning of screen.getAllByText('The tool could act twice.')) {
      expect(warning).toHaveClass('tai-status-warn');
    }
    for (const name of [NEVER, NEVER_REACHED]) {
      expect(screen.getByRole('radio', { name })).not.toHaveAccessibleDescription();
    }
  });

  it.each<[string, RetryLevel]>([
    [NEVER, 'never'],
    [NOT_KNOWN, 'not_known'],
    [RETURNED_FAILURE, 'returned_failure'],
  ])('hands on the choice pressed: %s', async (name, level) => {
    const { onChange, user } = renderField();
    await user.click(screen.getByRole('radio', { name }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(level);
  });

  it('is reached by Tab at the choice shown and moved by the arrow keys', async () => {
    const { onChange, user } = renderField();
    await user.tab();
    expect(screen.getByRole('radio', { name: NEVER_REACHED })).toHaveFocus();
    // The move lands while the key is held, as a person's press does.
    await user.keyboard('{ArrowDown>}');
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith('not_known');
    });
    expect(screen.getByRole('radio', { name: NOT_KNOWN })).toHaveFocus();
  });

  it('shows its choice and takes none while disabled', async () => {
    const { onChange, user } = renderField('not_known', true);
    const never = screen.getByRole('radio', { name: NEVER });
    expect(never).toBeDisabled();
    expect(screen.getByRole('radio', { checked: true })).toHaveAccessibleName(NOT_KNOWN);
    await user.click(never);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('takes the name of a form whose tools a model calls', () => {
    render(
      <RetryField
        value="never"
        onChange={vi.fn()}
        label="Try again if a tool the model calls fails"
      />,
    );
    expect(
      screen.getByRole('group', { name: 'Try again if a tool the model calls fails' }),
    ).toBeInTheDocument();
  });
});
