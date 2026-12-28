/** Which chip takes Tab, and where the arrows move from, as the value and options change. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ChipGroup, type ChipOption } from './chip-group';

const chips = (...values: string[]): ChipOption[] =>
  values.map((value) => ({ value, label: value }));

const single = (options: readonly ChipOption[], value: string, onValueChange = vi.fn()) => (
  <ChipGroup mode="single" options={options} value={value} onValueChange={onValueChange} />
);

const multi = (options: readonly ChipOption[], value: readonly string[]) => (
  <ChipGroup mode="multi" options={options} value={value} onValueChange={vi.fn()} />
);

describe('ChipGroup', () => {
  it('puts Tab on a value set from outside, and the arrows move from it', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const { rerender } = render(single(chips('a', 'b', 'c'), 'a', onValueChange));
    rerender(single(chips('a', 'b', 'c'), 'b', onValueChange));
    await user.tab();
    expect(screen.getByRole('radio', { name: 'b' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith('c');
  });

  it('keeps a chip in the tab order when the option list shortens', async () => {
    const user = userEvent.setup();
    const { rerender } = render(single(chips('a', 'b', 'c'), 'c'));
    rerender(single(chips('a', 'b'), 'c'));
    await user.tab();
    expect(screen.getByRole('radio', { name: 'a' })).toHaveFocus();
  });

  it('puts Tab on the first enabled chip when none is selected or the selected one is disabled', async () => {
    const user = userEvent.setup();
    const options = [{ value: 'a', label: 'a', disabled: true }, ...chips('b', 'c')];
    const { rerender } = render(single(options, ''));
    await user.tab();
    expect(screen.getByRole('radio', { name: 'b' })).toHaveFocus();
    await user.tab();
    rerender(single(options, 'a'));
    await user.tab();
    expect(screen.getByRole('radio', { name: 'b' })).toHaveFocus();
  });

  it('moves focus alone in a multi group, and leaves it by one Tab either way', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button>before</button>
        {multi(chips('a', 'b', 'c'), ['a'])}
      </>,
    );
    await user.tab();
    await user.tab();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(screen.getByRole('button', { name: 'c' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'before' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'a' })).toHaveFocus();
  });

  it('moves Left to the next chip and Right to the previous one where it is drawn right-to-left', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <>
        <style>{'button { direction: rtl; }'}</style>
        {single(chips('a', 'b', 'c'), 'b', onValueChange)}
        {multi(chips('d', 'e', 'f'), ['e'])}
      </>,
    );
    await user.tab();
    await user.keyboard('{ArrowLeft}');
    expect(onValueChange).toHaveBeenLastCalledWith('c');
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(onValueChange).toHaveBeenLastCalledWith('a');
    await user.keyboard('{ArrowDown}');
    expect(onValueChange).toHaveBeenLastCalledWith('b');

    await user.tab();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('button', { name: 'f' })).toHaveFocus();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(screen.getByRole('button', { name: 'd' })).toHaveFocus();
  });
});
