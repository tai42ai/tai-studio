import type { StateBinding, StateUpdate } from '@tai42/api-client';
import { render as renderBare, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactElement, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FULL_PROJECTION, writeSession } from '../hooks/test-write-session';
import type { StateBindingBase } from './binding-value';
import type { TemplateCallNaming } from './catalog';
import { StateBindingEditor } from './StateBindingEditor';
import type { BindingStateOption, BindingTemplateOption } from './types';

const TEMPLATES: BindingTemplateOption[] = [
  { name: 'tally', templateJq: [{ name: 'current', purpose: 'input' }] },
];
const OWNER = FULL_PROJECTION.user_id;
const STATES: BindingStateOption[] = [
  { name: 'counters', owner: OWNER, attachments: { status: 'ready', templates: TEMPLATES } },
  { name: 'notes', owner: OWNER },
];

const render = (ui: ReactElement) => renderBare(ui, { wrapper: writeSession({}) });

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

  it('says the binding is loading, over a Skeleton, while the catalog loads', () => {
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
    expect(screen.getByRole('status', { name: 'Loading the state binding' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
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

  it('reads every failed catalog read again on one Retry, and opens', async () => {
    const user = userEvent.setup();
    const held = vi.fn(() => Promise.resolve());
    const refetches = [vi.fn(), vi.fn()];
    function Door(): ReactElement {
      const [answered, setAnswered] = useState<readonly number[]>([]);
      return (
        <StateBindingEditor
          inputInjections
          outcomeOnlyOnTurn={false}
          value={null}
          statesCatalog={STATES}
          templatesCatalog={TEMPLATES}
          onChange={vi.fn()}
          catalogReads={[
            { isLoadingError: false, error: null, refetch: held },
            ...refetches.map((refetch, index) => ({
              isLoadingError: !answered.includes(index),
              error: new Error(`read ${String(index)} refused`),
              refetch: () => {
                refetch();
                setAnswered((before) => [...before, index]);
                return Promise.resolve();
              },
            })),
          ]}
        />
      );
    }
    render(<Door />);
    expect(
      screen.getByText('Could not load the states and templates: read 0 refused'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    for (const refetch of refetches) expect(refetch).toHaveBeenCalledTimes(1);
    expect(held).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.getByText('No state bound')).toBeInTheDocument();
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
    updates: [
      { template_jq: null, jq: { content: '[]' }, adapter: null, op_id: null, on: 'result' },
    ],
  })),
};

function opIdField(state: string): HTMLElement {
  return within(screen.getByTestId(`state-attach-${state}`)).getByTestId('binding-jq-op-id');
}

function opIdInserts(state: string): string[] {
  return within(opIdField(state))
    .queryAllByRole('button')
    .map((button) => button.textContent);
}

describe('StateBindingEditor template call naming', () => {
  it('shows no insert in any field when the host names no call', () => {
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
    expect(opIdField('counters')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /tjq_/ })).not.toBeInTheDocument();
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
    expect(opIdInserts('counters')).toEqual(['tjq_counters__tally__current({})']);
    expect(opIdInserts('notes')).toEqual(['tjq_notes__tally__current({})']);
    expect(naming).toHaveBeenCalledWith(
      { state: 'counters', template: 'tally', name: 'current' },
      TWO_STATES,
    );
    await user.click(
      within(opIdField('notes')).getByRole('button', {
        name: 'tjq_notes__tally__current({})',
      }),
    );
    const value = onChange.mock.calls.at(-1)?.[0] as StateBindingBase | null;
    expect(value?.states[1]?.updates[0]?.op_id).toEqual({
      content: 'tjq_notes__tally__current({})',
    });
  });
});

const GROWN_TEMPLATES: BindingTemplateOption[] = [
  {
    name: 'tally',
    templateJq: ['add', 'subtract'].map((name) => ({
      name,
      purpose: 'update',
      params: ['total', 'unit'],
    })),
  },
];

/** An update stored before its template jq declared `unit`. */
function storedUpdate(templateJq: string): StateUpdate {
  return {
    template_jq: templateJq,
    jq: null,
    adapter: { content: '{ total: (.total) }' },
    op_id: null,
    on: 'result',
  };
}

function boundState(state: string, updates: StateUpdate[]): StateBindingBase['states'][number] {
  return { state, templates: ['tally'], subject_expr: null, scope_expr: null, updates };
}

/** Opens the editor on `stored`; the host keeps each report, and `templates` can change. */
function openStored(stored: StateBindingBase, opening: BindingTemplateOption[]) {
  const onChange = vi.fn<(value: StateBindingBase | null) => void>();
  function StoredHarness({ templates }: { readonly templates: BindingTemplateOption[] }) {
    const [value, setValue] = useState<StateBindingBase | null>(stored);
    return (
      <StateBindingEditor
        inputInjections={false}
        outcomeOnlyOnTurn
        value={value}
        statesCatalog={STATES.map((state) => ({
          ...state,
          attachments: { status: 'ready', templates },
        }))}
        templatesCatalog={templates}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }
  const view = render(<StoredHarness templates={opening} />);
  return {
    reported: () => onChange.mock.lastCall?.[0]?.states ?? [],
    changeTemplates: (templates: BindingTemplateOption[]) => {
      view.rerender(<StoredHarness templates={templates} />);
    },
  };
}

function adaptersOf(states: StateBindingBase['states']): (string | null | undefined)[] {
  return states.flatMap((entry) => entry.updates.map((update) => update.adapter?.content));
}

/** Opens the editor on `stored` and gives each update's adapter as last reported. */
function adaptersAfterOpening(stored: StateBindingBase): (string | null | undefined)[] {
  return adaptersOf(openStored(stored, GROWN_TEMPLATES).reported());
}

describe('StateBindingEditor when several updates report as it opens', () => {
  const fitted = '{ total: (.total), unit: (.) }';

  it('keeps the new input of both updates of one state', () => {
    expect(
      adaptersAfterOpening({
        states: [boundState('counters', [storedUpdate('add'), storedUpdate('subtract')])],
      }),
    ).toEqual([fitted, fitted]);
  });

  it('keeps the new input of one update in each of two states', () => {
    expect(
      adaptersAfterOpening({
        states: [
          boundState('counters', [storedUpdate('add')]),
          boundState('notes', [storedUpdate('add')]),
        ],
      }),
    ).toEqual([fitted, fitted]);
  });
});

describe('StateBindingEditor while it is open', () => {
  it('stores an input the template gains in every update that lacks it', () => {
    const before = GROWN_TEMPLATES.map((template) => ({
      ...template,
      templateJq: template.templateJq.map((entry) => ({ ...entry, params: ['total'] })),
    }));
    const editor = openStored(
      { states: [boundState('counters', [storedUpdate('add'), storedUpdate('subtract')])] },
      before,
    );
    expect(editor.reported()).toEqual([]);
    editor.changeTemplates(GROWN_TEMPLATES);
    expect(screen.getAllByTestId('adapter-row-unit')).toHaveLength(2);
    const fitted = '{ total: (.total), unit: (.) }';
    expect(adaptersOf(editor.reported())).toEqual([fitted, fitted]);
  });

  it('keeps the text of the state left when the first is removed', async () => {
    const user = userEvent.setup();
    const bound = (state: string) => ({
      ...boundState(state, [
        { ...storedUpdate('add'), adapter: { content: `{ total: (.${state}), unit: (.) }` } },
      ]),
      subject_expr: { content: `.key_${state}` },
    });
    const editor = openStored({ states: [bound('counters'), bound('notes')] }, GROWN_TEMPLATES);
    await user.click(screen.getByRole('button', { name: 'Remove state counters' }));
    expect(screen.getByRole('button', { name: 'Remove state notes' })).toHaveFocus();

    const left = within(screen.getByTestId('state-attach-notes'));
    const total = within(left.getByTestId('adapter-row-total'));
    expect(total.getByRole('textbox', { name: 'Field path' })).toHaveValue('notes');
    const subject = left.getByRole('textbox', { name: 'Subject' });
    expect(subject).toHaveValue('.key_notes');
    await user.type(subject, 'x');
    expect(editor.reported()).toEqual([
      { ...bound('notes'), subject_expr: { content: '.key_notesx' } },
    ]);
  });
});
