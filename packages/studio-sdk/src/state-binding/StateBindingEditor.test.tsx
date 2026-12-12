import type { StateBinding } from '@tai42/api-client';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { StateBindingEditor } from './StateBindingEditor';
import type { BindingStateOption, BindingTemplateOption } from './types';

const STATES: BindingStateOption[] = [{ name: 'counters' }, { name: 'notes' }];
const TEMPLATES: BindingTemplateOption[] = [
  { name: 'tally', templateJq: [{ name: 'current', purpose: 'input' }] },
];

function Harness({
  onChange = vi.fn(),
}: {
  readonly onChange?: (value: StateBinding | null) => void;
}) {
  const [value, setValue] = useState<StateBinding | null>(null);
  return (
    <StateBindingEditor
      outcomeOnlyOnTurn={false}
      value={value}
      statesCatalog={STATES}
      templatesCatalog={TEMPLATES}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe('StateBindingEditor', () => {
  it('shows the empty state with an Attach a state action', () => {
    render(<Harness />);
    expect(screen.getByText('No state bound')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Attach a state' })).toBeInTheDocument();
  });

  it('renders a Skeleton while the catalog loads', () => {
    const { container } = render(
      <StateBindingEditor
        outcomeOnlyOnTurn={false}
        value={null}
        statesCatalog={[]}
        templatesCatalog={[]}
        onChange={vi.fn()}
        loading
      />,
    );
    expect(container.querySelector('.tai-skeleton')).not.toBeNull();
  });

  it('shows the catalog error state', () => {
    render(
      <StateBindingEditor
        outcomeOnlyOnTurn={false}
        value={null}
        statesCatalog={[]}
        templatesCatalog={[]}
        onChange={vi.fn()}
        error="boom"
      />,
    );
    expect(screen.getByText("Couldn't load states and templates.")).toBeInTheDocument();
  });

  it('attaches a first state and then a second', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Attach a state' }));
    expect(screen.getByRole('combobox', { name: 'State' })).toBeInTheDocument();
    // With one card open, the footer "Attach a state" adds another.
    await user.click(screen.getByRole('button', { name: 'Attach a state' }));
    expect(screen.getAllByRole('combobox', { name: 'State' })).toHaveLength(2);
  });

  it('emits a { states: [...] } object with at least one attach, never { states: [] }', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Attach a state' }));
    const value = onChange.mock.calls.at(-1)?.[0] as StateBinding | null;
    expect(value).not.toBeNull();
    expect(value?.states.length).toBeGreaterThanOrEqual(1);
  });

  it('attaches a state with its subject omitted', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Attach a state' }));
    const value = onChange.mock.calls.at(-1)?.[0] as StateBinding | null;
    expect(value?.states[0]?.subject_expr).toBeNull();
  });

  it('reports null when the last attached state is removed', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Attach a state' }));
    await user.click(screen.getByRole('button', { name: /Remove state/ }));
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(screen.getByText('No state bound')).toBeInTheDocument();
  });
});
