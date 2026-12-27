import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CompletionInput } from './completion-input';
import { Dialog } from './dialog';

function Harness({
  fetchCompletions,
  onError,
}: {
  fetchCompletions: (value: string) => Promise<readonly string[]>;
  onError?: (error: unknown) => void;
}) {
  const [value, setValue] = useState('');
  return (
    <CompletionInput
      value={value}
      onChange={setValue}
      fetchCompletions={fetchCompletions}
      onError={onError}
    />
  );
}

describe('CompletionInput', () => {
  it('renders completion suggestions for the typed value and fills the field on select', async () => {
    const user = userEvent.setup();
    const fetchCompletions = vi.fn(async (value: string) => [`${value}-alpha`, `${value}-beta`]);
    render(<Harness fetchCompletions={fetchCompletions} />);

    await user.type(screen.getByRole('combobox'), 'x');

    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['x-alpha', 'x-beta']);

    await user.click(screen.getByRole('option', { name: 'x-beta' }));
    expect(screen.getByRole('combobox')).toHaveValue('x-beta');
    // Suggestions clear after selection.
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('drops a stale earlier response so it cannot overwrite a newer request', async () => {
    const user = userEvent.setup();
    // Each fetch parks on a promise whose resolver is captured by its input value,
    // so resolution order is controlled independently of call order.
    const resolvers = new Map<string, (values: readonly string[]) => void>();
    const fetchCompletions = vi.fn(
      (value: string) =>
        new Promise<readonly string[]>((resolve) => {
          resolvers.set(value, resolve);
        }),
    );
    const resolveFetch = async (value: string, values: readonly string[]) => {
      const resolve = resolvers.get(value);
      if (resolve === undefined) throw new Error(`no in-flight fetch for ${value}`);
      await act(async () => {
        resolve(values);
      });
    };
    render(<Harness fetchCompletions={fetchCompletions} />);

    await user.type(screen.getByRole('combobox'), 'ab');
    // Two overlapping in-flight requests: the earlier 'a' and the newer 'ab'.
    expect(resolvers.has('a')).toBe(true);
    expect(resolvers.has('ab')).toBe(true);

    // The newer request resolves first and renders its suggestions.
    await resolveFetch('ab', ['ab-fresh']);
    expect(screen.getByRole('option')).toHaveTextContent('ab-fresh');

    // The earlier (slow) request resolves last — it is stale and must be dropped,
    // never overwriting the newer request's suggestions.
    await resolveFetch('a', ['a-stale']);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['ab-fresh']);
    expect(screen.queryByText('a-stale')).not.toBeInTheDocument();
  });

  it('surfaces a fetch failure through onError and shows no suggestions', async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    const fetchCompletions = vi.fn(async () => {
      throw new Error('completions handler failed');
    });
    render(<Harness fetchCompletions={fetchCompletions} onError={onError} />);

    await user.type(screen.getByRole('combobox'), 'q');

    await waitFor(() => {
      expect(onError).toHaveBeenCalled();
    });
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('wears the input and select-popup classes, with the combobox wiring intact', async () => {
    const user = userEvent.setup();
    const fetchCompletions = vi.fn(async (value: string) => [`${value}-alpha`]);
    render(<Harness fetchCompletions={fetchCompletions} />);

    const input = screen.getByRole('combobox');
    expect(input).toHaveClass('tai-input');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).toHaveAttribute('aria-autocomplete', 'list');

    await user.type(input, 'x');

    const option = await screen.findByRole('option', { name: 'x-alpha' });
    expect(option).toHaveClass('tai-select-item');

    const listbox = screen.getByRole('listbox');
    expect(listbox).toHaveClass('tai-select-content');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(input).toHaveAttribute('aria-controls', listbox.id);
  });

  it('wears the shared input class and renders suggestions as select items', async () => {
    const user = userEvent.setup();
    const fetchCompletions = vi.fn(async (value: string) => [`${value}-alpha`]);
    render(<Harness fetchCompletions={fetchCompletions} />);

    const input = screen.getByRole('combobox');
    expect(input).toHaveClass('tai-input');

    await user.type(input, 'x');
    expect(await screen.findByRole('option', { name: 'x-alpha' })).toHaveClass('tai-select-item');
  });

  it('floats the suggestion list out of flow so it never displaces the content below', async () => {
    const user = userEvent.setup();
    const fetchCompletions = vi.fn(async (value: string) => [`${value}-alpha`]);
    render(<Harness fetchCompletions={fetchCompletions} />);

    await user.type(screen.getByRole('combobox'), 'x');

    const listbox = await screen.findByRole('listbox');
    // Absolutely positioned within the relative wrapper: pinned to the field's
    // bottom edge, full field width, and taken out of flow (no displacement).
    expect(listbox).toHaveStyle({
      position: 'absolute',
      top: '100%',
      left: '0px',
      right: '0px',
    });
    // The wrapper the list is positioned against is the relative box.
    const wrapper = listbox.parentElement;
    if (wrapper === null) throw new Error('listbox has no wrapper');
    expect(wrapper).toHaveStyle({ position: 'relative' });
    // Its stacking (z-index) rides on the shared popover class, now live because
    // the list is positioned.
    expect(listbox).toHaveClass('tai-select-content');
  });

  it('keeps the focus in the page once a suggestion is chosen by keyboard', async () => {
    const user = userEvent.setup();
    render(<Harness fetchCompletions={vi.fn().mockResolvedValue(['alpha'])} />);
    await user.type(screen.getByRole('combobox'), 'a');
    (await screen.findByRole('option', { name: 'alpha' })).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('combobox')).toHaveValue('alpha');
    expect(screen.queryByRole('option', { name: 'alpha' })).toBeNull();
    expect(document.body).not.toHaveFocus();
  });

  it('closes the list on Escape, keeps the focus, and opens it again on typing', async () => {
    const user = userEvent.setup();
    render(<Harness fetchCompletions={vi.fn().mockResolvedValue(['alpha'])} />);
    const input = screen.getByRole('combobox');
    await user.type(input, 'a');
    await screen.findByRole('listbox');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).toHaveFocus();
    expect(input).toHaveValue('a');

    await user.keyboard('l');
    (await screen.findByRole('option', { name: 'alpha' })).focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveFocus();
  });

  it('closes the list alone on Escape in a dialog, and the dialog on the next one', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Dialog title="Settings" open onOpenChange={onOpenChange}>
        <Harness fetchCompletions={vi.fn().mockResolvedValue(['alpha'])} />
      </Dialog>,
    );
    await user.type(screen.getByRole('combobox'), 'a');
    await screen.findByRole('listbox');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('closes the list once the field and its list are left, not on the way into the list', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Harness fetchCompletions={vi.fn().mockResolvedValue(['alpha'])} />
        <button type="button">Next</button>
      </>,
    );
    await user.type(screen.getByRole('combobox'), 'a');
    await screen.findByRole('listbox');

    await user.tab();
    expect(screen.getByRole('option', { name: 'alpha' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('keeps the focus in the field while a suggestion is pressed', async () => {
    const user = userEvent.setup();
    render(<Harness fetchCompletions={vi.fn().mockResolvedValue(['alpha'])} />);
    const input = screen.getByRole('combobox');
    await user.type(input, 'a');
    await user.pointer({
      keys: '[MouseLeft>]',
      target: await screen.findByRole('option', { name: 'alpha' }),
    });
    expect(input).toHaveFocus();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('fetches once per edit, whatever a failure makes the parent draw', async () => {
    const user = userEvent.setup();
    const fetched = vi.fn();
    function InlineHost() {
      const [value, setValue] = useState('');
      const [failures, setFailures] = useState<readonly string[]>([]);
      return (
        <>
          <CompletionInput
            value={value}
            onChange={setValue}
            fetchCompletions={(typed) => {
              fetched(typed);
              return Promise.reject(new Error('down'));
            }}
            onError={(error) => {
              setFailures((before) => (before.length < 5 ? [...before, String(error)] : before));
            }}
          />
          <output>{failures.length}</output>
        </>
      );
    }
    render(<InlineHost />);
    expect(fetched).not.toHaveBeenCalled();

    await user.type(screen.getByRole('combobox'), 'q');
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('1');
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetched.mock.calls).toEqual([['q']]);
  });
});
