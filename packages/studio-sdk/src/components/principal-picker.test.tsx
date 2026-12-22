import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { type PrincipalListQuery, PrincipalPicker } from './principal-picker';
import { renderInRefreshBoundary, stubQuery } from './test-picker-reads';

const query = (overrides: Partial<PrincipalListQuery>): PrincipalListQuery => stubQuery(overrides);

describe('PrincipalPicker', () => {
  it('pending: a disabled add control reading the load', () => {
    renderInRefreshBoundary(
      <PrincipalPicker query={query({ isPending: true })} value={[]} onChange={vi.fn()} />,
    );
    const add = screen.getByRole('combobox', { name: 'Add a person' });
    expect(add).toBeDisabled();
    expect(add).toHaveTextContent('Loading people…');
  });

  it('a failed read shows its error with Retry', async () => {
    const refetch = vi.fn(() => Promise.resolve());
    renderInRefreshBoundary(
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
    renderInRefreshBoundary(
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
    expect(screen.getByRole('alert')).toHaveTextContent('Could not refresh this form: store down');
  });

  it.each([{ when: 'at opening', data: undefined, shown: 'u-bob' }])(
    'a read that fails $when keeps the chosen people removable, its error in place of the add control',
    async ({ data, shown }) => {
      const onChange = vi.fn();
      renderInRefreshBoundary(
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
    renderInRefreshBoundary(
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
    renderInRefreshBoundary(
      <PrincipalPicker query={query({ data: [] })} value={['u-gone']} onChange={vi.fn()} />,
    );
    expect(screen.getByRole('listitem')).toHaveTextContent('u-gone');
  });

  it('moves the focus to the next person as one is removed, then to the last, and keeps it in the page', async () => {
    const user = userEvent.setup();
    function Host() {
      const [chosen, setChosen] = useState(['u-alice', 'u-bob', 'u-carol']);
      return <PrincipalPicker query={query({ data: [] })} value={chosen} onChange={setChosen} />;
    }
    renderInRefreshBoundary(<Host />);
    screen.getByRole('button', { name: 'Remove u-bob' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove u-carol' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove u-alice' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('button', { name: 'Remove u-alice' })).toBeNull();
    expect(document.body).not.toHaveFocus();
  });
});
