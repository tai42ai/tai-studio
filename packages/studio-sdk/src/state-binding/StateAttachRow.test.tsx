import type { StateAttach, StateInjection, StateUpdate } from '@tai42/api-client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { StateAttachBase } from './binding-value';
import type { TemplateJqTarget } from './catalog';
import { StateAttachRow } from './StateAttachRow';
import type { BindingStateOption, BindingTemplateOption } from './types';

const STATES: BindingStateOption[] = [
  {
    name: 'counters',
    attachments: { status: 'ready', templates: ['tally'] },
    fields: [{ path: ['count'], label: 'count' }],
  },
  { name: 'notes' },
];
const TEMPLATES: BindingTemplateOption[] = [
  {
    name: 'tally',
    templateJq: [
      { name: 'current', purpose: 'input', description: 'the head', params: [] },
      { name: 'since', purpose: 'input', params: ['day'] },
      { name: 'bump', purpose: 'update', params: ['total'], writes: [['tally']] },
    ],
  },
  { name: 'audit', templateJq: [{ name: 'trail', purpose: 'update', params: ['event'] }] },
];

function blank(): StateAttach {
  return {
    state: '',
    templates: [],
    subject_expr: null,
    scope_expr: null,
    input_injections: [],
    updates: [],
  };
}

function Harness({
  onRemove = vi.fn(),
  statesCatalog = STATES,
}: {
  readonly onRemove?: () => void;
  readonly statesCatalog?: readonly BindingStateOption[];
}) {
  const [attach, setAttach] = useState<StateAttach>(blank());
  return (
    <StateAttachRow
      outcomeOnlyOnTurn={false}
      attach={attach}
      statesCatalog={statesCatalog}
      templatesCatalog={TEMPLATES}
      onChange={(next) => {
        setAttach({ ...attach, ...next });
      }}
      injections={{
        value: attach.input_injections,
        onChange: (next) => {
          setAttach({ ...attach, input_injections: [...next] });
        },
      }}
      onRemove={onRemove}
    />
  );
}

const doorNaming = (target: TemplateJqTarget): string =>
  `${target.state}__${target.template}__${target.name}`;

const INJECTIONS: StateInjection[] = [
  { template_jq: null, jq: { content: '.count' }, params: null, into: 'a' },
  { template_jq: 'since', jq: null, params: { content: '{day: .day}' }, into: 'b' },
  // `current` declares no params, so its stored params show with the error the save would meet.
  { template_jq: 'current', jq: null, params: { content: '{day: .day}' }, into: 'c' },
];

const UPDATES: StateUpdate[] = [
  { template_jq: null, jq: { content: '.ops' }, adapter: null, op_id: null, on: 'result' },
  { template_jq: 'bump', jq: null, adapter: { content: '.raw' }, op_id: null, on: 'result' },
];

/** Each jq field of an update: its test id, its row, its key, and its text after one insert. */
const UPDATE_FIELDS: [string, number, 'jq' | 'adapter' | 'op_id', string][] = [
  ['binding-jq-custom-update-jq-1', 0, 'jq', '.ops tjq_counters__tally__current({})'],
  ['binding-jq-adapter', 1, 'adapter', '.raw tjq_counters__tally__current({})'],
  ['binding-jq-op-id', 1, 'op_id', 'tjq_counters__tally__current({})'],
];

/** Every other jq field of the card. */
const OTHER_FIELDS = [
  'binding-jq-subject',
  'binding-jq-scope',
  'binding-jq-custom-injection-jq-1',
  'binding-jq-injection-params-2',
  'binding-jq-injection-params-3',
];

/** Renders a card that shows every jq field a card can hold. */
function renderEveryField(templateCallName?: (target: TemplateJqTarget) => string) {
  const onChange = vi.fn<(attach: StateAttachBase) => void>();
  render(
    <StateAttachRow
      outcomeOnlyOnTurn={false}
      attach={{ ...blank(), state: 'counters', templates: ['tally'], updates: UPDATES }}
      statesCatalog={STATES}
      templatesCatalog={TEMPLATES}
      onChange={onChange}
      injections={{ value: INJECTIONS, onChange: vi.fn() }}
      onRemove={vi.fn()}
      templateCallName={templateCallName}
    />,
  );
  return onChange;
}

describe('StateAttachRow', () => {
  it('hides the templates/subject sections until a state is chosen', () => {
    render(<Harness />);
    expect(screen.queryByText('Templates')).not.toBeInTheDocument();
  });

  it('picks a state and reveals the templates, subject, inputs and updates sections', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'counters' }));
    expect(screen.getByText('Templates')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Subject' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add input' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add update' })).toBeInTheDocument();
  });

  it('shows the attach-on-use hint for a not-yet-attached template pick', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'counters' }));
    // `tally` is already attached → no hint; `audit` is not → hint on pick.
    await user.click(screen.getByRole('checkbox', { name: 'audit' }));
    expect(
      screen.getByText('This template will be attached to the state when you save.'),
    ).toBeInTheDocument();
    // An already-attached pick shows no hint.
    await user.click(screen.getByRole('checkbox', { name: 'tally' }));
    const hints = screen.getAllByText('This template will be attached to the state when you save.');
    expect(hints).toHaveLength(1);
  });

  it('shows the attachments read in progress and no hint until it lands', async () => {
    const user = userEvent.setup();
    render(<Harness statesCatalog={[{ name: 'counters', attachments: { status: 'loading' } }]} />);
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'counters' }));
    await user.click(screen.getByRole('checkbox', { name: 'audit' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Reading the templates attached to this state…',
    );
    expect(
      screen.queryByText('This template will be attached to the state when you save.'),
    ).not.toBeInTheDocument();
  });

  it('shows a failed attachments read and no hint', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        statesCatalog={[{ name: 'counters', attachments: { status: 'error', message: 'boom' } }]}
      />,
    );
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'counters' }));
    await user.click(screen.getByRole('checkbox', { name: 'audit' }));
    expect(
      screen.getByText("Couldn't read the templates attached to this state: boom"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('This template will be attached to the state when you save.'),
    ).not.toBeInTheDocument();
  });

  it('offers the update jq of a checked template in a new update row', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'counters' }));
    await user.click(screen.getByRole('checkbox', { name: 'tally' }));
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    expect(screen.getByText('writes: tally')).toBeInTheDocument();
  });

  it('removes the whole attached state', async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    render(<Harness onRemove={onRemove} />);
    await user.click(screen.getByRole('button', { name: /Remove state/ }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('names an unset state on the remove control', () => {
    render(<Harness />);
    expect(screen.getByRole('button', { name: 'Remove state (unset)' })).toBeInTheDocument();
  });

  it('resets template picks when the state changes', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'counters' }));
    await user.click(screen.getByRole('checkbox', { name: 'tally' }));
    expect(screen.getByRole('checkbox', { name: 'tally' })).toBeChecked();
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'notes' }));
    expect(screen.getByRole('checkbox', { name: 'tally' })).not.toBeChecked();
  });

  it('warns when it overrides an inherited subject, showing the preset subject/scope', () => {
    render(
      <StateAttachRow
        outcomeOnlyOnTurn={false}
        attach={{
          state: 'counters',
          templates: [],
          subject_expr: { content: '.a' },
          scope_expr: null,
          updates: [],
        }}
        statesCatalog={STATES}
        templatesCatalog={TEMPLATES}
        onChange={vi.fn()}
        onRemove={vi.fn()}
        inherited={{ subject_expr: { content: '.preset_key' }, scope_expr: { content: '.region' } }}
      />,
    );
    expect(screen.getByText('Overrides the preset’s subject')).toBeInTheDocument();
    expect(screen.getByRole('status').querySelector('svg')).not.toBeNull();
    expect(screen.getByText('Preset default:')).toBeInTheDocument();
    expect(screen.getByText(/subject: \.preset_key/)).toHaveTextContent('scope: .region');
  });

  it('notes that an omitted subject takes the preset subject', () => {
    render(
      <StateAttachRow
        outcomeOnlyOnTurn={false}
        attach={{
          state: 'counters',
          templates: [],
          subject_expr: null,
          scope_expr: null,
          updates: [],
        }}
        statesCatalog={STATES}
        templatesCatalog={TEMPLATES}
        onChange={vi.fn()}
        onRemove={vi.fn()}
        inherited={{ subject_expr: { content: '.preset_key' }, scope_expr: null }}
      />,
    );
    expect(screen.getByText('Uses the preset’s subject')).toBeInTheDocument();
    expect(screen.queryByText('Overrides the preset’s subject')).not.toBeInTheDocument();
    // Information, not a warning: no warning icon.
    expect(screen.getByRole('status').querySelector('svg')).toBeNull();
    expect(screen.getByText('subject: .preset_key')).toBeInTheDocument();
  });

  it('names a preset that omits its subject as taking it from the run context', () => {
    render(
      <StateAttachRow
        outcomeOnlyOnTurn={false}
        attach={{
          state: 'counters',
          templates: [],
          subject_expr: { content: '.a' },
          scope_expr: null,
          updates: [],
        }}
        statesCatalog={STATES}
        templatesCatalog={TEMPLATES}
        onChange={vi.fn()}
        onRemove={vi.fn()}
        inherited={{ subject_expr: null, scope_expr: null }}
      />,
    );
    expect(screen.getByText('subject: from the run context')).toBeInTheDocument();
  });

  it('shows the "Template not attached." error with the raw jq when a bound template is absent', () => {
    render(
      <StateAttachRow
        outcomeOnlyOnTurn={false}
        attach={{
          state: 'counters',
          templates: ['ghost'],
          subject_expr: { content: '.a' },
          scope_expr: null,
          updates: [],
        }}
        injections={{
          value: [
            { template_jq: 'ghost.read', jq: null, params: { content: '{n: .k}' }, into: 'x' },
          ],
          onChange: vi.fn(),
        }}
        statesCatalog={STATES}
        templatesCatalog={TEMPLATES}
        onChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    expect(screen.getByText('Template not attached.')).toBeInTheDocument();
    // The raw jq is visible, never a blank form.
    expect(screen.getByText(/subject: \.a/)).toBeInTheDocument();
    expect(screen.getByText(/input x <- ghost\.read params \{n: \.k\}/)).toBeInTheDocument();
    // No live pickers when unresolved.
    expect(screen.queryByRole('button', { name: 'Add input' })).not.toBeInTheDocument();
  });

  it('names an absent subject as taken from the run context in the raw jq fallback', () => {
    render(
      <StateAttachRow
        outcomeOnlyOnTurn={false}
        attach={{
          state: 'counters',
          templates: ['ghost'],
          subject_expr: null,
          scope_expr: null,
          updates: [],
        }}
        statesCatalog={STATES}
        templatesCatalog={TEMPLATES}
        onChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    expect(screen.getByText('Template not attached.')).toBeInTheDocument();
    expect(screen.getByText(/^subject: from the run context$/)).toBeInTheDocument();
  });

  it('marks an update that applies on the reply outcome in the raw jq fallback', () => {
    render(
      <StateAttachRow
        outcomeOnlyOnTurn={false}
        attach={{
          state: 'counters',
          templates: ['ghost'],
          subject_expr: { content: '.a' },
          scope_expr: null,
          updates: [
            {
              template_jq: 'ghost.bump',
              jq: null,
              adapter: { content: '{n: .k}' },
              op_id: null,
              on: 'outcome',
            },
            { template_jq: 'ghost.mark', jq: null, adapter: null, op_id: null, on: 'result' },
          ],
        }}
        statesCatalog={STATES}
        templatesCatalog={TEMPLATES}
        onChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    const code = screen.getByText(/update ghost\.bump/).textContent;
    const lines = code.split('\n');
    expect(lines).toContain(
      "update ghost.bump adapter {n: .k} applies on the reply's delivery outcome",
    );
    expect(lines).toContain('update ghost.mark');
  });

  it('shows the error state when the bound state itself is absent on the server', () => {
    render(
      <StateAttachRow
        outcomeOnlyOnTurn={false}
        attach={{
          state: 'vanished',
          templates: [],
          subject_expr: { content: '.a' },
          scope_expr: null,
          updates: [],
        }}
        statesCatalog={STATES}
        templatesCatalog={TEMPLATES}
        onChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    expect(screen.getByText('Template not attached.')).toBeInTheDocument();
  });

  it('shows no template jq insert in any field when the door names no call', () => {
    renderEveryField();
    for (const testId of [...UPDATE_FIELDS.map(([id]) => id), ...OTHER_FIELDS]) {
      expect(screen.getAllByTestId(testId).length).toBeGreaterThan(0);
    }
    expect(screen.queryByRole('button', { name: /tjq_/ })).not.toBeInTheDocument();
  });

  it.each(UPDATE_FIELDS)(
    "writes the door's name of an input jq from the insert in %s",
    async (testId, index, key, content) => {
      const user = userEvent.setup();
      const onChange = renderEveryField(doorNaming);
      const jqField = within(screen.getByTestId(`update-row-${String(index)}`)).getByTestId(testId);
      expect(within(jqField).queryByRole('button', { name: /bump/ })).not.toBeInTheDocument();
      await user.click(
        within(jqField).getByRole('button', { name: 'tjq_counters__tally__current({})' }),
      );
      const written = onChange.mock.lastCall?.[0].updates[index]?.[key];
      expect(written).toEqual({ content });
    },
  );

  it.each(OTHER_FIELDS)('shows no template jq insert in %s, the door naming calls', (testId) => {
    renderEveryField(doorNaming);
    for (const jqField of screen.getAllByTestId(testId)) {
      expect(within(jqField).queryByRole('button', { name: /tjq_/ })).not.toBeInTheDocument();
    }
  });

  it('keeps within-card structure reachable', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'counters' }));
    const card = screen.getByTestId('state-attach-counters');
    expect(within(card).getByRole('textbox', { name: 'Scope' })).toBeInTheDocument();
  });
});
