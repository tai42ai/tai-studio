import { render as renderBare, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FailedRefreshBoundary } from './failed-refresh-notice';
import { type PrincipalListQuery, PrincipalPicker } from './principal-picker';

/** A read in the state `overrides` give; an error over no data is the opening read's. */
function query(overrides: Partial<PrincipalListQuery>): PrincipalListQuery {
  const isError = overrides.isError ?? false;
  return {
    data: undefined,
    isPending: false,
    isError,
    isLoadingError: isError && overrides.data === undefined,
    isRefetchError: isError && overrides.data !== undefined,
    error: null,
    refetch: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

/** Renders inside the line every picker host draws. */
function render(ui: ReactNode) {
  return renderBare(ui, {
    wrapper: ({ children }) => (
      <FailedRefreshBoundary noun="people">{children}</FailedRefreshBoundary>
    ),
  });
}

describe('PrincipalPicker', () => {
  it('pending: a disabled add control reading the load', () => {
    render(<PrincipalPicker query={query({ isPending: true })} value={[]} onChange={vi.fn()} />);
    const add = screen.getByRole('combobox', { name: 'Add a person' });
    expect(add).toBeDisabled();
    expect(add).toHaveTextContent('Loading people…');
  });

  it('a failed read shows its error with Retry', async () => {
    const refetch = vi.fn(() => Promise.resolve());
    render(
      <PrincipalPicker
        query={query({ isError: true, error: new Error('store down'), refetch })}
        value={[]}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText('store down')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /Retry/ }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("a re-read that fails keeps the list and the chosen people, said on its host's line", () => {
    render(
      <PrincipalPicker
        query={query({
          data: [{ user_id: 'u-bob', display_name: 'Bob' }],
          isError: true,
          error: new Error('store down'),
        })}
        value={['u-bob']}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('listitem')).toHaveTextContent('Bob');
    expect(screen.getByRole('combobox', { name: 'Add a person' })).toBeEnabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not refresh people: store down');
  });

  it.each([{ when: 'at opening', data: undefined, shown: 'u-bob' }])(
    'a read that fails $when keeps the chosen people removable, its error in place of the add control',
    async ({ data, shown }) => {
      const onChange = vi.fn();
      render(
        <PrincipalPicker
          query={query({ data, isError: true, error: new Error('store down') })}
          value={['u-bob']}
          onChange={onChange}
        />,
      );
      const chosen = screen.getByRole('listitem');
      expect(chosen).toHaveTextContent(shown);
      expect(
        chosen.compareDocumentPosition(screen.getByRole('alert')) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.getByRole('alert')).toHaveTextContent('store down');
      expect(screen.getByRole('button', { name: /Retry/ })).toBeEnabled();
      expect(screen.queryByRole('combobox', { name: 'Add a person' })).toBeNull();
      await userEvent.setup().click(screen.getByRole('button', { name: `Remove ${shown}` }));
      expect(onChange).toHaveBeenCalledWith([]);
    },
  );

  it('offers only the people not yet chosen, and removes a chosen one', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <PrincipalPicker
        query={query({
          data: [
            { user_id: 'u-alice', display_name: 'Alice' },
            { user_id: 'u-bob', display_name: 'Bob' },
          ],
        })}
        value={['u-alice']}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole('combobox', { name: 'Add a person' }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Bob (u-bob)',
    ]);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Remove Alice' }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('a chosen id the list does not hold shows as the id', () => {
    render(<PrincipalPicker query={query({ data: [] })} value={['u-gone']} onChange={vi.fn()} />);
    expect(screen.getByRole('listitem')).toHaveTextContent('u-gone');
  });
});
