import type { StateAttach, StateInjection, StateUpdate } from '@tai42/api-client';
import { act, render as renderBare, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactElement, useEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FULL_PROJECTION, writeSession } from '../hooks/test-write-session';
import type { StateAttachBase } from './binding-value';
import type { TemplateJqTarget } from './catalog';
import { StateAttachRow } from './StateAttachRow';
import type { BindingStateOption, BindingTemplateOption } from './types';

const OWNER = FULL_PROJECTION.user_id;

/** Lets the session's access be read, which says whose a state is. */
const sessionRead = () => act(() => Promise.resolve());

/** Renders as the member who owns {@link STATES}. */
const render = (ui: ReactElement) => renderBare(ui, { wrapper: writeSession({}) });

const TALLY: BindingTemplateOption = {
  name: 'tally',
  templateJq: [
    { name: 'current', purpose: 'input', description: 'the head', params: [] },
    { name: 'since', purpose: 'input', params: ['day'] },
    { name: 'bump', purpose: 'update', params: ['total'], writes: [['tally']] },
  ],
};
const TEMPLATES: BindingTemplateOption[] = [
  TALLY,
  { name: 'audit', templateJq: [{ name: 'trail', purpose: 'update', params: ['event'] }] },
];
const STATES: BindingStateOption[] = [
  {
    name: 'counters',
    owner: OWNER,
    attachments: { status: 'ready', templates: [TALLY] },
    fields: [{ path: ['count'], label: 'count' }],
  },
  { name: 'notes', owner: OWNER },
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
    render(
      <Harness
        statesCatalog={[{ name: 'counters', owner: OWNER, attachments: { status: 'loading' } }]}
      />,
    );
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name: 'counters' }));
    await user.click(screen.getByRole('checkbox', { name: 'audit' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Reading the templates attached to this state…',
    );
    expect(screen.getByRole('textbox', { name: 'Subject' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add input' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add update' })).toBeNull();
    expect(
      screen.queryByText('This template will be attached to the state when you save.'),
    ).not.toBeInTheDocument();
  });

  it('shows a failed attachments read and no hint', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        statesCatalog={[
          { name: 'counters', owner: OWNER, attachments: { status: 'error', message: 'boom' } },
        ]}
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

  it('qualifies a name two templates bear, whatever the purpose of each program', async () => {
    const user = userEvent.setup();
    const program = (purpose: 'input' | 'update') => ({ name: 'entry', purpose });
    render(
      <StateAttachRow
        outcomeOnlyOnTurn={false}
        attach={{
          state: 'notes',
          templates: ['log', 'journal'],
          subject_expr: null,
          scope_expr: null,
          updates: [
            { template_jq: null, jq: { content: '.' }, adapter: null, op_id: null, on: 'result' },
          ],
        }}
        statesCatalog={STATES}
        templatesCatalog={[
          { name: 'log', templateJq: [program('update')] },
          { name: 'journal', templateJq: [program('input')] },
        ]}
        onChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('combobox', { name: 'Update source 1' }));
    expect(await screen.findByRole('option', { name: 'log.entry' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /journal/ })).toBeNull();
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

describe('StateAttachRow over the attached templates', () => {
  const update = (template_jq: string): StateUpdate => ({
    template_jq,
    jq: null,
    adapter: { content: '{ total: (.sum) }' },
    op_id: null,
    on: 'result',
  });

  /** Renders a card on `state`, which attaches `attached`, with `templates` checked. */
  function renderCard({
    owner = OWNER,
    attached,
    templates = [],
    updates = [],
    catalog = TEMPLATES,
  }: {
    readonly owner?: string;
    readonly attached: BindingStateOption['attachments'];
    readonly templates?: string[];
    readonly updates?: StateUpdate[];
    readonly catalog?: readonly BindingTemplateOption[];
  }) {
    const onChange = vi.fn<(attach: StateAttachBase) => void>();
    render(
      <StateAttachRow
        outcomeOnlyOnTurn={false}
        attach={{ state: 'counters', templates, subject_expr: null, scope_expr: null, updates }}
        statesCatalog={[{ name: 'counters', owner, attachments: attached }]}
        templatesCatalog={catalog}
        onChange={onChange}
        onRemove={vi.fn()}
      />,
    );
    return onChange;
  }

  const HINT = 'This template will be attached to the state when you save.';

  it('binds the programs of an attached template the catalog does not hold', () => {
    renderCard({
      owner: 'someone-else',
      attached: { status: 'ready', templates: [TALLY] },
      templates: ['tally'],
      updates: [update('bump')],
      catalog: [],
    });
    expect(screen.queryByText('Template not attached.')).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'tally' })).toBeChecked();
    expect(screen.getByRole('combobox', { name: 'Update source 1' })).toHaveTextContent('bump');
    expect(screen.queryByText(/not listed/)).toBeNull();
    expect(screen.getByTestId('adapter-row-total')).toBeInTheDocument();
  });

  it("offers the programs of an attached template no box checks, from the attachment's own", async () => {
    const user = userEvent.setup();
    const onChange = renderCard({ attached: { status: 'ready', templates: [TALLY] } });
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    expect(onChange.mock.lastCall?.[0].updates[0]?.template_jq).toBe('bump');
  });

  it("lists the templates to attach on the reader's own state", async () => {
    renderCard({ attached: { status: 'ready', templates: [TALLY] }, templates: ['audit'] });
    expect(await screen.findByRole('checkbox', { name: 'audit' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'tally' })).not.toBeChecked();
    expect(screen.getByText(HINT)).toBeInTheDocument();
  });

  it("lists the attachments alone on another's state", async () => {
    renderCard({
      owner: 'someone-else',
      attached: { status: 'ready', templates: [TALLY] },
      templates: ['tally'],
    });
    await sessionRead();
    expect(screen.getAllByRole('checkbox')).toEqual([
      screen.getByRole('checkbox', { name: 'tally' }),
    ]);
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it("says another's state with nothing attached has no template", async () => {
    renderCard({ owner: 'someone-else', attached: { status: 'ready', templates: [] } });
    await sessionRead();
    expect(screen.getByText('No templates available.')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it("says a checked template another's state does not hold is not attached", async () => {
    renderCard({
      owner: 'someone-else',
      attached: { status: 'ready', templates: [TALLY] },
      templates: ['audit'],
    });
    await sessionRead();
    expect(screen.getByText('Template not attached.')).toBeInTheDocument();
  });

  it('lists an attachment whose template is gone, with no program', () => {
    renderCard({
      attached: { status: 'ready', templates: [{ name: 'gone', templateJq: [] }] },
      templates: ['gone'],
      updates: [update('gone.bump')],
    });
    expect(screen.getByRole('checkbox', { name: 'gone' })).toBeChecked();
    expect(screen.queryByText(HINT)).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Update source 1' })).toHaveTextContent(
      'gone.bump (not listed)',
    );
  });

  it('keeps a checked template the catalog does not hold listed over a failed read', () => {
    renderCard({
      attached: { status: 'error', message: 'boom' },
      templates: ['lent'],
      updates: [update('lent.bump')],
    });
    expect(screen.getByRole('checkbox', { name: 'lent' })).toBeChecked();
    expect(screen.queryByText('Template not attached.')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Update source 1' })).toHaveTextContent(
      'lent.bump (not listed)',
    );
  });
});

describe('StateAttachRow while a part of the card is off the screen', () => {
  const PROGRAM = { name: 'bump', purpose: 'update' as const, params: ['total', 'note'] };
  const TWO_FIELDS: BindingTemplateOption = { name: 'tally', templateJq: [PROGRAM] };
  const READY: BindingStateOption['attachments'] = { status: 'ready', templates: [TWO_FIELDS] };
  const DETACHED: BindingStateOption['attachments'] = { status: 'ready', templates: [] };
  const FAILED: BindingStateOption['attachments'] = { status: 'error', message: 'down' };
  const LOADING: BindingStateOption['attachments'] = { status: 'loading' };

  const mapped = (total: number): StateUpdate => ({
    template_jq: 'bump',
    jq: null,
    adapter: { content: `{ total: (${String(total)}), note: ("sent") }` },
    op_id: null,
    on: 'result',
  });

  /** A card on `counters`, whose attachments and those of `notes` the test sets as it goes. */
  function openCard(
    counters: BindingStateOption['attachments'],
    { updates = [mapped(1)], owner = OWNER }: { updates?: StateUpdate[]; owner?: string } = {},
  ) {
    let latest: StateAttach = {
      ...blank(),
      state: 'counters',
      templates: ['tally'],
      input_injections: [
        { template_jq: null, jq: { content: '.count' }, params: null, into: 'count' },
      ],
      updates,
    };
    let setReads: (reads: Record<string, BindingStateOption['attachments']>) => void;
    function Card() {
      const [attach, setAttach] = useState(latest);
      const [reads, set] = useState<Record<string, BindingStateOption['attachments']>>({
        counters,
        notes: LOADING,
      });
      useEffect(() => {
        setReads = set;
        latest = attach;
      }, [attach]);
      return (
        <StateAttachRow
          outcomeOnlyOnTurn={false}
          attach={attach}
          statesCatalog={['counters', 'notes'].map((name) => ({
            name,
            owner,
            attachments: reads[name],
          }))}
          templatesCatalog={[TWO_FIELDS]}
          onChange={(next) => {
            setAttach((current) => ({ ...current, ...next }));
          }}
          injections={{
            value: attach.input_injections,
            onChange: (next) => {
              setAttach((current) => ({ ...current, input_injections: [...next] }));
            },
          }}
          onRemove={vi.fn()}
        />
      );
    }
    render(<Card />);
    const read = (next: Record<string, BindingStateOption['attachments']>): void => {
      act(() => {
        setReads(next);
      });
    };
    return { read, latest: () => latest };
  }

  const literals = (key: string) =>
    screen.getAllByLabelText<HTMLInputElement>(`Literal for ${key}`).map((input) => input.value);

  const expectNoUpdates = () => {
    expect(screen.queryByRole('button', { name: 'Add update' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add input' })).toBeNull();
  };

  async function pickState(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(screen.getByRole('combobox', { name: 'State' }));
    await user.click(await screen.findByRole('option', { name }));
  }

  it.each([
    ['answers', READY],
    ['fails again', FAILED],
  ])('keeps an unfinished mapping when a failed read is asked again and %s', async (_, end) => {
    const user = userEvent.setup();
    const card = openCard(FAILED);
    await sessionRead();
    await user.clear(screen.getByLabelText('Literal for total'));
    card.read({ counters: LOADING });
    expectNoUpdates();
    expect(card.latest().updates[0]?.adapter).toBeNull();
    card.read({ counters: end });
    expect(literals('total')).toEqual(['']);
    expect(literals('note')).toEqual(['"sent"']);
    expect(card.latest().updates[0]?.adapter).toBeNull();
  });

  it('keeps the unsaved words of an update and of an input when a failed read is asked again', async () => {
    const user = userEvent.setup();
    const card = openCard(FAILED);
    await sessionRead();
    const source = (field: string, name: string) =>
      within(screen.getByRole('radiogroup', { name: `${field} source` })).getByRole('radio', {
        name,
      });
    await user.type(screen.getByRole('textbox', { name: 'Op id' }), '.id');
    await user.click(source('Op id', 'Stored template'));
    await user.click(source('Custom injection jq 1', 'Stored template'));
    card.read({ counters: LOADING });
    expectNoUpdates();
    card.read({ counters: READY });
    await user.click(source('Op id', 'Inline text'));
    await user.click(source('Custom injection jq 1', 'Inline text'));
    expect(screen.getByRole('textbox', { name: 'Op id' })).toHaveValue('.id');
    expect(screen.getByRole('textbox', { name: 'Custom injection jq 1' })).toHaveValue('.count');
  });

  it('keeps an unfinished mapping when another state is picked that attaches the template', async () => {
    const user = userEvent.setup();
    const card = openCard(READY);
    await sessionRead();
    await user.clear(screen.getByLabelText('Literal for total'));
    await pickState(user, 'notes');
    expectNoUpdates();
    card.read({ counters: READY, notes: READY });
    expect(literals('total')).toEqual(['']);
    expect(literals('note')).toEqual(['"sent"']);
    expect(card.latest()).toMatchObject({ state: 'notes', updates: [{ adapter: null }] });
  });

  it('keeps an unfinished mapping when another state is picked and the template checked there', async () => {
    const user = userEvent.setup();
    const card = openCard(READY);
    await sessionRead();
    await user.clear(screen.getByLabelText('Literal for total'));
    await pickState(user, 'notes');
    card.read({ counters: READY, notes: DETACHED });
    await user.click(screen.getByRole('checkbox', { name: 'tally' }));
    expect(literals('total')).toEqual(['']);
    expect(literals('note')).toEqual(['"sent"']);
    expect(card.latest().updates[0]?.adapter).toBeNull();
  });

  it('keeps an unfinished mapping while a checked template is not attached', async () => {
    const user = userEvent.setup();
    const card = openCard(READY, { owner: 'someone-else' });
    await sessionRead();
    await user.clear(screen.getByLabelText('Literal for total'));
    card.read({ counters: DETACHED });
    expect(screen.getByText('Template not attached.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
    card.read({ counters: READY });
    expect(screen.queryByText('Template not attached.')).toBeNull();
    expect(literals('total')).toEqual(['']);
    expect(card.latest().updates[0]?.adapter).toBeNull();
  });

  it('gives an update nobody mapped its default rows once the read ends', async () => {
    const card = openCard(LOADING, { updates: [{ ...mapped(1), adapter: null }] });
    await sessionRead();
    expect(card.latest().updates[0]?.adapter).toBeNull();
    card.read({ counters: READY });
    expect(card.latest().updates[0]?.adapter).toEqual({ content: '{ total: (.), note: (.) }' });
  });

  it('opens a stored mapping as its rows once the first read ends', async () => {
    const card = openCard(LOADING);
    await sessionRead();
    card.read({ counters: READY });
    expect(literals('total')).toEqual(['1']);
  });

  it('keeps each update its own rows as one is removed and one is added around a read', async () => {
    const user = userEvent.setup();
    const card = openCard(FAILED, { updates: [mapped(1), mapped(2), mapped(3)] });
    await sessionRead();
    const second = screen.getAllByLabelText('Literal for total')[1];
    if (second === undefined) throw new Error('no second update');
    await user.clear(second);
    await user.click(screen.getByRole('button', { name: 'Remove update 1' }));
    card.read({ counters: LOADING });
    card.read({ counters: READY });
    expect(literals('total')).toEqual(['', '3']);
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    expect(literals('total')).toEqual(['', '3']);
    expect(card.latest().updates.map((update) => update.adapter)).toEqual([
      null,
      { content: '{ total: (3), note: ("sent") }' },
      { content: '{ total: (.), note: (.) }' },
    ]);
  });
});
