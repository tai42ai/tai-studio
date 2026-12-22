import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Field } from './field';
import { Select, type SelectProps } from './select';

const OPTIONS = [
  { value: '1', label: 'One' },
  { value: '2', label: 'Two' },
];

/** A controlled select inside a form, where Radix mirrors it into a native select. */
function selectInForm(
  value: string,
  options: SelectProps['options'],
  onValueChange: (value: string) => void,
) {
  return (
    <form>
      <Select value={value} options={options} onValueChange={onValueChange} />
    </form>
  );
}

describe('Select', () => {
  it('renders a combobox showing the placeholder', () => {
    render(<Select options={OPTIONS} placeholder="Pick one" />);
    const trigger = screen.getByRole('combobox');
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveTextContent('Pick one');
  });

  it('opens and selecting an option fires onValueChange', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Select options={OPTIONS} onValueChange={onValueChange} />);

    await user.click(screen.getByRole('combobox'));
    const option = await screen.findByRole('option', { name: 'Two' });
    await user.click(option);

    expect(onValueChange).toHaveBeenCalledWith('2');
  });

  it('marks each option so the keyboard-highlight style can target it', async () => {
    const user = userEvent.setup();
    render(<Select options={OPTIONS} />);

    await user.click(screen.getByRole('combobox'));
    const option = await screen.findByRole('option', { name: 'One' });
    expect(option).toHaveClass('tai-select-item');
  });

  it('renders labelled groups when `groups` is provided', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <Select
        groups={[
          { label: 'Group A', options: [{ value: 'a1', label: 'Alpha One' }] },
          { label: 'Group B', options: [{ value: 'b1', label: 'Bravo One' }] },
        ]}
        onValueChange={onValueChange}
      />,
    );

    await user.click(screen.getByRole('combobox'));
    expect(await screen.findByText('Group A')).toBeInTheDocument();
    expect(screen.getByText('Group B')).toBeInTheDocument();

    await user.click(screen.getByRole('option', { name: 'Bravo One' }));
    expect(onValueChange).toHaveBeenCalledWith('b1');
  });

  it('puts the trigger and the popup on the design-system classes', async () => {
    const user = userEvent.setup();
    render(<Select options={OPTIONS} placeholder="Pick one" />);

    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveClass('tai-select-trigger');

    await user.click(trigger);
    const option = await screen.findByRole('option', { name: 'One' });
    expect(option.closest('.tai-select-content')).not.toBeNull();
  });

  it('gives a group label the shared uppercase label style', async () => {
    const user = userEvent.setup();
    render(<Select groups={[{ label: 'Group A', options: OPTIONS }]} aria-label="Number" />);

    await user.click(screen.getByRole('combobox', { name: 'Number' }));
    expect(await screen.findByText('Group A')).toHaveClass('tai-select-group-label', 'tai-label');
  });

  it('raises rather than discarding one of the two lists it was handed', () => {
    // The parameter type admits `options` or `groups`, never both, so only
    // untyped JavaScript reaches this. Rendering the groups and dropping every
    // flat option — or the reverse — loses a whole list without a word.
    const both = {
      options: OPTIONS,
      groups: [{ label: 'Group A', options: OPTIONS }],
    } as unknown as SelectProps;
    expect(() => render(<Select {...both} />)).toThrow(/exactly one of `options` or `groups`/);

    const neither = {} as unknown as SelectProps;
    expect(() => render(<Select {...neither} />)).toThrow(/exactly one of `options` or `groups`/);
  });

  it('marks the chosen option, so the moving highlight is not the only cue', async () => {
    const user = userEvent.setup();
    render(<Select options={OPTIONS} defaultValue="2" aria-label="Number" />);

    await user.click(screen.getByRole('combobox', { name: 'Number' }));

    const chosen = await screen.findByRole('option', { name: 'Two' });
    const other = screen.getByRole('option', { name: 'One' });
    // Radix renders the indicator for the selected option ONLY, so the mark is
    // what says "this is the value" once the highlight has moved elsewhere.
    expect(chosen.querySelector('.tai-select-item-indicator svg')).not.toBeNull();
    expect(other.querySelector('.tai-select-item-indicator')).toBeNull();
    // The mark is decorative: `aria-selected` is what carries the state.
    expect(chosen).toHaveAttribute('aria-selected', 'true');
    expect(chosen).toHaveTextContent('Two');
  });

  it('draws the disclosure mark as an icon, never a Unicode glyph', () => {
    render(<Select options={OPTIONS} placeholder="Pick one" />);

    const trigger = screen.getByRole('combobox');
    expect(trigger.querySelector('svg')).not.toBeNull();
    // The mark contributes no text, so the trigger still reads as its value.
    expect(trigger).toHaveTextContent('Pick one');
    expect(trigger.textContent).not.toContain('▾');
  });

  it('renders the trigger and its popup and keeps the accessible name', async () => {
    const user = userEvent.setup();
    render(<Select options={OPTIONS} aria-label="Number" placeholder="Pick one" />);

    const trigger = screen.getByRole('combobox', { name: 'Number' });
    expect(trigger).toHaveClass('tai-select-trigger');
    expect(trigger).toHaveTextContent('Pick one');

    await user.click(trigger);
    expect(await screen.findByRole('option', { name: 'One' })).toHaveClass('tai-select-item');
  });

  it("takes an enclosing Field's visible label over a caller aria-label", () => {
    render(
      <Field label="Sort">
        <Select options={OPTIONS} aria-label="Sort results" />
      </Field>,
    );

    // `aria-label` outranks a `<label for>`, so emitting both would drop the
    // visible "Sort" out of the computed name entirely (WCAG 2.5.3).
    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveAccessibleName('Sort');
    expect(trigger).not.toHaveAttribute('aria-label');
  });

  it('keeps a caller aria-label inside a GROUP Field, which names no control', () => {
    render(
      <Field label="Sort" group>
        <Select options={OPTIONS} aria-label="Sort results" />
      </Field>,
    );

    // A group Field publishes no control id and renders a `<span>`, not a
    // `<label>`: nothing else names the trigger, so the caller's name stands.
    expect(screen.getByRole('combobox')).toHaveAccessibleName('Sort results');
  });

  it("is described by the caller's IDREFs first, then the enclosing Field's description", () => {
    render(
      <>
        <p id="sort-note">Only some sorts apply.</p>
        <Field label="Sort" description="Orders the list.">
          <Select options={OPTIONS} aria-describedby="sort-note" />
        </Field>
      </>,
    );

    expect(screen.getByRole('combobox')).toHaveAccessibleDescription(
      'Only some sorts apply. Orders the list.',
    );
  });

  it('inside a form, a value whose option arrives in the same render is not reported as an empty choice', () => {
    const onValueChange = vi.fn();
    const { rerender } = render(selectInForm('1', OPTIONS, onValueChange));
    rerender(selectInForm('3', [...OPTIONS, { value: '3', label: 'Three' }], onValueChange));

    expect(onValueChange).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox')).toHaveTextContent('Three');
  });

  it('inside a form, a value whose option arrives in a later render is not reported as an empty choice', () => {
    const onValueChange = vi.fn();
    const { rerender } = render(selectInForm('1', OPTIONS, onValueChange));
    rerender(selectInForm('3', OPTIONS, onValueChange));
    rerender(selectInForm('3', [...OPTIONS, { value: '3', label: 'Three' }], onValueChange));

    expect(onValueChange).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox')).toHaveTextContent('Three');
  });

  it('keeps its trigger across a change to an option it already has', () => {
    const onValueChange = vi.fn();
    const { rerender } = render(selectInForm('1', OPTIONS, onValueChange));
    const trigger = screen.getByRole('combobox');
    rerender(selectInForm('2', OPTIONS, onValueChange));

    // The same element, so a person's pick leaves the focus where it was.
    expect(screen.getByRole('combobox')).toBe(trigger);
    expect(trigger).toHaveTextContent('Two');
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('takes no press in a disabled fieldset, and opens again once it is enabled', () => {
    const form = (held: boolean) => (
      <fieldset disabled={held}>
        <Select options={OPTIONS} />
      </fieldset>
    );
    const { rerender } = render(form(true));
    fireEvent.pointerDown(screen.getByRole('combobox'), { button: 0, pointerType: 'mouse' });
    expect(screen.queryByRole('listbox')).toBeNull();

    rerender(form(false));
    fireEvent.pointerDown(screen.getByRole('combobox'), { button: 0, pointerType: 'mouse' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('leaving the page with its list open, puts the focus on the nearest block still there', async () => {
    const list = (shown: boolean) => (
      <ul aria-label="Accounts">
        {shown ? (
          <li>
            <Select options={OPTIONS} />
          </li>
        ) : null}
      </ul>
    );
    const { rerender } = render(list(true));
    await userEvent.setup().click(screen.getByRole('combobox'));
    expect(screen.getByRole('listbox')).toContainElement(document.activeElement as HTMLElement);
    rerender(list(false));
    await waitFor(() => {
      expect(screen.getByRole('list', { name: 'Accounts' })).toHaveFocus();
    });
  });
});
