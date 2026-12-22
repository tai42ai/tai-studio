import type { StateBinding } from '@tai42/api-client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { StateBindingBase } from './binding-value';
import type { TemplateCallNaming } from './catalog';
import { StateBindingEditor } from './StateBindingEditor';
import type { BindingStateOption, BindingTemplateOption } from './types';

const STATES: BindingStateOption[] = [
  { name: 'counters', attachments: { status: 'ready', templates: ['tally'] } },
  { name: 'notes' },
];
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
      inputInjections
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
        inputInjections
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

  it("says a failed catalog read with the server's text, and reads it again on Retry", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn(() => Promise.resolve());
    render(
      <StateBindingEditor
        inputInjections
        outcomeOnlyOnTurn={false}
        value={null}
        statesCatalog={[]}
        templatesCatalog={[]}
        onChange={vi.fn()}
        catalogReads={[
          { isLoadingError: false, error: null, refetch: vi.fn() },
          { isLoadingError: true, error: new Error('templates are unreadable'), refetch },
        ]}
      />,
    );
    expect(
      screen.getByText('Could not load the states and templates: templates are unreadable'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("says a failed read of the target's own binding with its text, and reads it again on Retry", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn(() => Promise.resolve());
    render(
      <StateBindingEditor
        inputInjections
        outcomeOnlyOnTurn={false}
        value={null}
        statesCatalog={STATES}
        templatesCatalog={TEMPLATES}
        onChange={vi.fn()}
        inheritedReads={[
          { isLoadingError: false, error: null, refetch: vi.fn() },
          { isLoadingError: true, error: new Error('versions are unreadable'), refetch },
        ]}
      />,
    );
    expect(
      screen.getByText("Could not read the target's own state binding: versions are unreadable"),
    ).toBeInTheDocument();
    expect(screen.getByText('No state bound')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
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

  it('keeps the focus in the page as each attached state is removed, the last one too', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Attach a state' }));
    await user.click(screen.getByRole('button', { name: 'Attach a state' }));
    for (const left of [1, 0]) {
      screen.getAllByRole('button', { name: 'Remove state (unset)' }).at(-1)?.focus();
      await user.keyboard('{Enter}');
      expect(screen.queryAllByRole('button', { name: 'Remove state (unset)' })).toHaveLength(left);
      expect(document.body).not.toHaveFocus();
    }
  });

  it('edits the input injections of an attach', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Attach a state' }));
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'counters' }));
    await user.click(screen.getByRole('checkbox', { name: 'tally' }));
    await user.click(screen.getByRole('button', { name: 'Add input' }));
    const value = onChange.mock.calls.at(-1)?.[0] as StateBinding | null;
    expect(value?.states[0]?.input_injections).toEqual([
      { template_jq: 'current', jq: null, params: null, into: '' },
    ]);
  });
});

function HarnessWithoutInjections({
  onChange,
}: {
  readonly onChange: (value: StateBindingBase | null) => void;
}) {
  const [value, setValue] = useState<StateBindingBase | null>(null);
  return (
    <StateBindingEditor
      inputInjections={false}
      outcomeOnlyOnTurn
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

describe('StateBindingEditor on a door without input injections', () => {
  it('says what an attached state does on this door', () => {
    render(<HarnessWithoutInjections onChange={vi.fn()} />);
    expect(
      screen.getByText(
        "Attach a state to call its templates from the run's jq and update the record after it.",
      ),
    ).toBeInTheDocument();
  });

  it('attaches and edits a state with subject, scope and updates and no inputs list', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<HarnessWithoutInjections onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Attach a state' }));
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'counters' }));
    await user.click(screen.getByRole('checkbox', { name: 'tally' }));
    expect(screen.getByRole('textbox', { name: 'Subject' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Scope' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add update' })).toBeInTheDocument();
    expect(screen.queryByText('Inputs')).not.toBeInTheDocument();
    const value = onChange.mock.calls.at(-1)?.[0] as StateBindingBase | null;
    expect(value).toEqual({
      states: [
        {
          state: 'counters',
          templates: ['tally'],
          subject_expr: null,
          scope_expr: null,
          updates: [],
        },
      ],
    });
  });
});

const TWO_STATES: StateBindingBase = {
  states: ['counters', 'notes'].map((state) => ({
    state,
    templates: ['tally'],
    subject_expr: null,
    scope_expr: null,
    updates: [],
  })),
};

function subjectField(state: string): HTMLElement {
  return within(screen.getByTestId(`state-attach-${state}`)).getByTestId('binding-jq-subject');
}

function subjectInserts(state: string): string[] {
  return within(subjectField(state))
    .queryAllByRole('button')
    .map((button) => button.textContent);
}

describe('StateBindingEditor template call naming', () => {
  it('names each insert by the platform naming of its attach row when the host gives none', () => {
    render(
      <StateBindingEditor
        inputInjections={false}
        outcomeOnlyOnTurn
        value={TWO_STATES}
        statesCatalog={STATES}
        templatesCatalog={TEMPLATES}
        onChange={vi.fn()}
      />,
    );
    expect(subjectInserts('counters')).toEqual(['tjq_current({})']);
    expect(subjectInserts('notes')).toEqual(['tjq_current({})']);
  });

  it('names each insert by the host naming, given the state, template, jq name and whole binding', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const naming = vi.fn<TemplateCallNaming>((target, binding) =>
      binding.states.filter((entry) => entry.templates.includes(target.template)).length > 1
        ? `${target.state}__${target.template}__${target.name}`
        : target.name,
    );
    render(
      <StateBindingEditor
        inputInjections={false}
        outcomeOnlyOnTurn
        value={TWO_STATES}
        statesCatalog={STATES}
        templatesCatalog={TEMPLATES}
        onChange={onChange}
        templateCallName={naming}
      />,
    );
    expect(subjectInserts('counters')).toEqual(['tjq_counters__tally__current({})']);
    expect(subjectInserts('notes')).toEqual(['tjq_notes__tally__current({})']);
    expect(naming).toHaveBeenCalledWith(
      { state: 'counters', template: 'tally', name: 'current' },
      TWO_STATES,
    );
    await user.click(
      within(subjectField('notes')).getByRole('button', {
        name: 'tjq_notes__tally__current({})',
      }),
    );
    const value = onChange.mock.calls.at(-1)?.[0] as StateBindingBase | null;
    expect(value?.states[1]?.subject_expr).toEqual({ content: 'tjq_notes__tally__current({})' });
  });
});
