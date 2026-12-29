import type { StateUpdate } from '@tai42/api-client';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { ResolvedTemplateJq } from './catalog';
import type { BindingSourceSchemas, TemplatedTextCatalog } from './types';
import { UpdateList } from './UpdateRow';

const UPDATE_JQ: ResolvedTemplateJq[] = [
  {
    name: 'bump',
    ref: 'bump',
    template: 'tally',
    purpose: 'update',
    description: 'add to the tally',
    params: ['total', 'status'],
    writes: [['tally']],
  },
  {
    name: 'note',
    ref: 'note',
    template: 'tally',
    purpose: 'update',
    description: 'note the tally',
    params: ['total'],
    writes: [['tally']],
  },
];
const SOURCES: BindingSourceSchemas = { output: [{ path: ['total'], label: 'total' }] };

function Harness({
  updateJq = UPDATE_JQ,
  outcomeOnlyOnTurn = false,
}: {
  readonly updateJq?: ResolvedTemplateJq[];
  readonly outcomeOnlyOnTurn?: boolean;
}) {
  const [updates, setUpdates] = useState<StateUpdate[]>([]);
  return (
    <UpdateList
      updates={updates}
      updateJq={updateJq}
      outcomeOnlyOnTurn={outcomeOnlyOnTurn}
      sources={SOURCES}
      onChange={(next) => {
        setUpdates([...next]);
      }}
    />
  );
}

/** Renders `stored` and reports every change through `onLatest`. */
function StoredList({
  stored,
  updateJq = UPDATE_JQ,
  templates,
  onLatest,
}: {
  readonly stored: readonly StateUpdate[];
  readonly updateJq?: ResolvedTemplateJq[];
  readonly templates?: TemplatedTextCatalog;
  readonly onLatest: (next: readonly StateUpdate[]) => void;
}) {
  const [updates, setUpdates] = useState<readonly StateUpdate[]>(stored);
  return (
    <UpdateList
      updates={updates}
      updateJq={updateJq}
      templates={templates}
      outcomeOnlyOnTurn={false}
      onChange={(next) => {
        onLatest(next);
        setUpdates(next);
      }}
    />
  );
}

const TEMPLATE_UPDATE: StateUpdate = {
  template_jq: 'bump',
  jq: null,
  adapter: null,
  op_id: null,
  on: 'result',
};

const OUTCOME_NEEDS_TEMPLATE = "Waiting for the reply's delivery outcome needs a template jq.";
const OUTCOME_NEEDS_STATUS =
  "Waiting for the reply's delivery outcome needs a program that declares status.";
const STATUS_LINE = "status — set by the platform to the reply's delivery status";
const OUTCOME_ONLY_ON_TURN =
  "Applies only when this run is part of a conversation turn, or a conversation turn resumes it. Otherwise the run fails and none of this binding's updates apply.";
const LEAVE_STATUS_OUT =
  "Leave status out of this adapter: the platform sets it to the reply's delivery status, and a run whose adapter writes it is refused.";

describe('UpdateList', () => {
  it('adds a template update showing its declared writes and the adapter mapping', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    expect(screen.getByText('writes: tally')).toBeInTheDocument();
    // The named update's adapter renders one mapping row per declared input key.
    expect(screen.getByTestId('adapter-row-total')).toBeInTheDocument();
  });

  it('seeds a new template update with a null adapter (never the empty string)', async () => {
    const user = userEvent.setup();
    const calls: StateUpdate[][] = [];
    function Spy() {
      const [updates, setUpdates] = useState<StateUpdate[]>([]);
      return (
        <UpdateList
          updates={updates}
          updateJq={UPDATE_JQ}
          outcomeOnlyOnTurn={false}
          sources={SOURCES}
          onChange={(next) => {
            calls.push([...next]);
            setUpdates([...next]);
          }}
        />
      );
    }
    render(<Spy />);
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    // The add itself seeds `adapter: null`; the mount-time default is compiled after.
    expect(calls[0]?.[0]?.adapter).toBeNull();
    // At no point is an empty-content adapter stored (the platform refuses an empty adapter).
    expect(
      calls.some((call) => {
        const adapter = call[0]?.adapter;
        return (
          adapter !== null &&
          adapter !== undefined &&
          adapter.id === undefined &&
          (adapter.content ?? '') === ''
        );
      }),
    ).toBe(false);
  });

  it('adds a custom update when no update jq is available', async () => {
    const user = userEvent.setup();
    render(<Harness updateJq={[]} />);
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    expect(screen.getByRole('textbox', { name: 'Custom update jq 1' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Custom update jq 1' })).toHaveAccessibleDescription(
      'A jq over the tool output (.), with $input and $record bound, returning an op batch whose paths start at the record root.',
    );
  });

  it('switches a template update to custom and exposes the op-id field', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    await user.click(screen.getByRole('combobox', { name: 'Update source 1' }));
    await user.click(await screen.findByRole('option', { name: 'Custom jq' }));
    expect(screen.getByRole('textbox', { name: 'Custom update jq 1' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Op id' })).toBeInTheDocument();
  });

  it('keeps the other fields of a custom update when its jq is edited', async () => {
    const user = userEvent.setup();
    const stored = {
      template_jq: null,
      jq: { content: '[]' },
      adapter: null,
      op_id: { content: '.id' },
      on: 'result' as const,
      writes: [['tally', 'total']],
    };
    let latest: readonly StateUpdate[] = [stored];
    render(
      <StoredList
        stored={[stored]}
        onLatest={(next) => {
          latest = next;
        }}
      />,
    );
    await user.type(screen.getByRole('textbox', { name: 'Custom update jq 1' }), ' ');
    expect(latest).toEqual([{ ...stored, jq: { content: '[] ' } }]);
  });

  it('keeps when a stored update applies across a change of its template jq', async () => {
    const user = userEvent.setup();
    const updateJq: ResolvedTemplateJq[] = [
      ...UPDATE_JQ,
      {
        name: 'reset',
        ref: 'reset',
        template: 'tally',
        purpose: 'update',
        description: 'clear the tally',
        params: [],
        writes: [['tally']],
      },
    ];
    const stored: StateUpdate = { ...TEMPLATE_UPDATE, on: 'outcome' };
    let latest: readonly StateUpdate[] = [stored];
    render(
      <StoredList
        stored={[stored]}
        updateJq={updateJq}
        onLatest={(next) => {
          latest = next;
        }}
      />,
    );
    await user.click(screen.getByRole('combobox', { name: 'Update source 1' }));
    await user.click(await screen.findByRole('option', { name: 'reset — clear the tally' }));
    expect(latest[0]).toMatchObject({ template_jq: 'reset', on: 'outcome' });
  });

  it('offers when a template update applies, on the result by default', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    const applies = screen.getByRole('combobox', { name: 'Applies' });
    expect(applies).toHaveTextContent("On the run's result");
    await user.click(applies);
    expect(await screen.findByRole('option', { name: "On the run's result" })).toBeEnabled();
    expect(screen.getByRole('option', { name: "On the reply's delivery outcome" })).toBeEnabled();
    expect(screen.queryByText(OUTCOME_NEEDS_TEMPLATE)).not.toBeInTheDocument();
  });

  it('sets a template update to apply on the reply outcome', async () => {
    const user = userEvent.setup();
    let latest: readonly StateUpdate[] = [TEMPLATE_UPDATE];
    render(
      <StoredList
        stored={[TEMPLATE_UPDATE]}
        onLatest={(next) => {
          latest = next;
        }}
      />,
    );
    await user.click(screen.getByRole('combobox', { name: 'Applies' }));
    await user.click(
      await screen.findByRole('option', { name: "On the reply's delivery outcome" }),
    );
    expect(latest[0]).toMatchObject({ template_jq: 'bump', jq: null, on: 'outcome' });
    expect(screen.getByRole('combobox', { name: 'Applies' })).toHaveTextContent(
      "On the reply's delivery outcome",
    );
  });

  it('disables the outcome choice for a custom update and says why', async () => {
    const user = userEvent.setup();
    render(<Harness updateJq={[]} />);
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    const applies = screen.getByRole('combobox', { name: 'Applies' });
    expect(applies).toHaveTextContent("On the run's result");
    const helper = screen.getByText(OUTCOME_NEEDS_TEMPLATE);
    expect(applies).toHaveAttribute('aria-describedby', expect.stringContaining(helper.id));
    await user.click(applies);
    expect(
      await screen.findByRole('option', { name: "On the reply's delivery outcome" }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('applies on the result when an outcome update switches to custom jq', async () => {
    const user = userEvent.setup();
    const stored: StateUpdate = { ...TEMPLATE_UPDATE, on: 'outcome' };
    let latest: readonly StateUpdate[] = [stored];
    render(
      <StoredList
        stored={[stored]}
        onLatest={(next) => {
          latest = next;
        }}
      />,
    );
    await user.click(screen.getByRole('combobox', { name: 'Update source 1' }));
    await user.click(await screen.findByRole('option', { name: 'Custom jq' }));
    expect(latest[0]).toMatchObject({ template_jq: null, jq: { content: '' }, on: 'result' });
    expect(screen.getByRole('combobox', { name: 'Applies' })).toHaveTextContent(
      "On the run's result",
    );
    expect(screen.getByText(OUTCOME_NEEDS_TEMPLATE)).toBeInTheDocument();
  });

  it('leaves status out of the adapter of an outcome update and shows who sets it', async () => {
    const user = userEvent.setup();
    let latest: readonly StateUpdate[] = [TEMPLATE_UPDATE];
    render(
      <StoredList
        stored={[TEMPLATE_UPDATE]}
        onLatest={(next) => {
          latest = next;
        }}
      />,
    );
    expect(screen.getByTestId('adapter-row-status')).toBeInTheDocument();
    expect(screen.queryByTestId('adapter-platform-status')).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Applies' }));
    await user.click(
      await screen.findByRole('option', { name: "On the reply's delivery outcome" }),
    );
    expect(screen.queryByTestId('adapter-row-status')).not.toBeInTheDocument();
    expect(screen.getByTestId('adapter-row-total')).toBeInTheDocument();
    expect(screen.getByTestId('adapter-platform-status')).toHaveTextContent(STATUS_LINE);
    expect(latest[0]).toMatchObject({ on: 'outcome', adapter: { content: '{ total: (.) }' } });
  });

  it('disables the outcome choice for a program that does not declare status and says why', async () => {
    const user = userEvent.setup();
    const stored: StateUpdate = { ...TEMPLATE_UPDATE, template_jq: 'note' };
    render(<StoredList stored={[stored]} onLatest={() => undefined} />);
    const applies = screen.getByRole('combobox', { name: 'Applies' });
    expect(applies).toHaveAccessibleDescription(OUTCOME_NEEDS_STATUS);
    await user.click(applies);
    expect(
      await screen.findByRole('option', { name: "On the reply's delivery outcome" }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('applies on the result when an outcome update switches to a program without status', async () => {
    const user = userEvent.setup();
    const stored: StateUpdate = { ...TEMPLATE_UPDATE, on: 'outcome' };
    let latest: readonly StateUpdate[] = [stored];
    render(
      <StoredList
        stored={[stored]}
        onLatest={(next) => {
          latest = next;
        }}
      />,
    );
    await user.click(screen.getByRole('combobox', { name: 'Update source 1' }));
    await user.click(await screen.findByRole('option', { name: 'note — note the tally' }));
    expect(latest[0]).toMatchObject({ template_jq: 'note', on: 'result' });
    expect(screen.getByRole('combobox', { name: 'Applies' })).toHaveAccessibleDescription(
      OUTCOME_NEEDS_STATUS,
    );
  });

  it('says an outcome update applies only on a conversation turn, on a door whose runs may start outside one', async () => {
    const user = userEvent.setup();
    render(<Harness outcomeOnlyOnTurn />);
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    expect(screen.queryByText(OUTCOME_ONLY_ON_TURN)).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Applies' }));
    await user.click(
      await screen.findByRole('option', { name: "On the reply's delivery outcome" }),
    );
    expect(screen.getByRole('combobox', { name: 'Applies' })).toHaveAccessibleDescription(
      OUTCOME_ONLY_ON_TURN,
    );
  });

  it('adds no turn line to an outcome update on a door whose runs are conversation turns', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    await user.click(screen.getByRole('combobox', { name: 'Applies' }));
    await user.click(
      await screen.findByRole('option', { name: "On the reply's delivery outcome" }),
    );
    expect(screen.queryByText(OUTCOME_ONLY_ON_TURN)).not.toBeInTheDocument();
  });

  it('tells an outcome update with a stored adapter template to leave status out', () => {
    render(
      <UpdateList
        updates={[{ ...TEMPLATE_UPDATE, adapter: { id: 'tally_adapter' }, on: 'outcome' }]}
        updateJq={UPDATE_JQ}
        outcomeOnlyOnTurn={false}
        templates={{ templates: [{ id: 'tally_adapter' }] }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Adapter' })).toHaveAccessibleDescription(
      LEAVE_STATUS_OUT,
    );
  });

  it('adds no status line to a result update with a stored adapter template', () => {
    render(
      <UpdateList
        updates={[{ ...TEMPLATE_UPDATE, adapter: { id: 'tally_adapter' }, on: 'result' }]}
        updateJq={UPDATE_JQ}
        outcomeOnlyOnTurn={false}
        templates={{ templates: [{ id: 'tally_adapter' }] }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByText(LEAVE_STATUS_OUT)).not.toBeInTheDocument();
  });

  describe('the rows of a mapping', () => {
    const mapped: StateUpdate = {
      ...TEMPLATE_UPDATE,
      adapter: { content: '{ total: (1), status: ("sent") }' },
    };

    function openStored(stored: StateUpdate) {
      let latest: StateUpdate | undefined = stored;
      render(
        <StoredList
          stored={[stored]}
          templates={{ templates: [{ id: 'tally_adapter' }] }}
          onLatest={(next) => {
            latest = next[0];
          }}
        />,
      );
      return () => latest;
    }

    async function choose(user: ReturnType<typeof userEvent.setup>, select: string, name: string) {
      await user.click(screen.getByRole('combobox', { name: select }));
      await user.click(await screen.findByRole('option', { name }));
    }

    const adapterSource = (name: string) =>
      within(screen.getByRole('radiogroup', { name: 'Adapter source' })).getByRole('radio', {
        name,
      });

    it('stay, an unfinished one and the status one too, through a change of Applies', async () => {
      const user = userEvent.setup();
      const latest = openStored(mapped);
      await choose(user, 'Applies', "On the reply's delivery outcome");
      expect(latest()?.adapter).toEqual({ content: '{ total: (1) }' });
      expect(screen.queryByTestId('adapter-row-status')).toBeNull();
      await user.clear(screen.getByLabelText('Literal for total'));
      expect(latest()?.adapter).toBeNull();
      await choose(user, 'Applies', "On the run's result");
      expect(screen.getByLabelText('Literal for total')).toHaveValue('');
      expect(screen.getByLabelText('Literal for status')).toHaveValue('"sent"');
      await user.type(screen.getByLabelText('Literal for total'), '2');
      expect(latest()?.adapter).toEqual({ content: '{ total: (2), status: ("sent") }' });
    });

    it('store nothing once an unfinished status row is back', async () => {
      const user = userEvent.setup();
      const latest = openStored(mapped);
      await user.clear(screen.getByLabelText('Literal for status'));
      await choose(user, 'Applies', "On the reply's delivery outcome");
      expect(latest()?.adapter).toEqual({ content: '{ total: (1) }' });
      await choose(user, 'Applies', "On the run's result");
      expect(latest()?.adapter).toBeNull();
    });

    it('store what they compile to when Applies changes under an unedited jq', async () => {
      const user = userEvent.setup();
      const latest = openStored(mapped);
      await user.click(screen.getByRole('button', { name: 'Write jq' }));
      await choose(user, 'Applies', "On the reply's delivery outcome");
      expect(latest()?.adapter).toEqual({ content: '{ total: (1) }' });
      expect(screen.getByRole('textbox', { name: 'Adapter' })).toHaveValue('{ total: (1) }');
      await choose(user, 'Applies', "On the run's result");
      expect(latest()?.adapter).toEqual({ content: '{ total: (1), status: ("sent") }' });
    });

    it('add a newly mapped key when Applies changes under an unedited jq', async () => {
      const user = userEvent.setup();
      const latest = openStored({
        ...TEMPLATE_UPDATE,
        adapter: { content: '{ total: (1) }' },
        on: 'outcome',
      });
      await user.click(screen.getByRole('button', { name: 'Write jq' }));
      await choose(user, 'Applies', "On the run's result");
      expect(latest()?.adapter).toEqual({ content: '{ total: (1), status: (.) }' });
    });

    it('leave an edited jq as written when Applies changes', async () => {
      const user = userEvent.setup();
      const latest = openStored(mapped);
      await user.click(screen.getByRole('button', { name: 'Write jq' }));
      const edited = '{ total: (7), status: ("read") }';
      fireEvent.change(screen.getByRole('textbox', { name: 'Adapter' }), {
        target: { value: edited },
      });
      await choose(user, 'Applies', "On the reply's delivery outcome");
      expect(latest()?.adapter).toEqual({ content: edited });
    });

    it('stay, an unfinished one too, through a stored template and back', async () => {
      const user = userEvent.setup();
      const latest = openStored(mapped);
      await user.clear(screen.getByLabelText('Literal for total'));
      await user.click(adapterSource('Stored template'));
      await choose(user, 'Adapter', 'tally_adapter');
      expect(latest()?.adapter).toEqual({ id: 'tally_adapter' });
      await user.click(adapterSource('Inline text'));
      expect(screen.getByLabelText('Literal for total')).toHaveValue('');
      expect(screen.getByLabelText('Literal for status')).toHaveValue('"sent"');
      expect(latest()?.adapter).toBeNull();
    });

    it('follow a jq edited before the switch to a stored template', async () => {
      const user = userEvent.setup();
      const latest = openStored(mapped);
      await user.type(screen.getByLabelText('Literal for total'), '2');
      await user.click(screen.getByRole('button', { name: 'Write jq' }));
      const edited = '{ total: (7), status: ("read") }';
      fireEvent.change(screen.getByRole('textbox', { name: 'Adapter' }), {
        target: { value: edited },
      });
      await user.click(adapterSource('Stored template'));
      await user.click(adapterSource('Inline text'));
      expect(screen.getByLabelText('Literal for total')).toHaveValue('7');
      expect(latest()?.adapter).toEqual({ content: edited });
    });

    it('start anew with another program', async () => {
      const user = userEvent.setup();
      const latest = openStored(mapped);
      await user.type(screen.getByLabelText('Literal for total'), '2');
      await choose(user, 'Update source 1', 'note — note the tally');
      expect(screen.queryByLabelText('Literal for total')).toBeNull();
      expect(latest()?.adapter).toEqual({ content: '{ total: (.) }' });
    });
  });

  it('shows a stored qualified name as its program, whose choice again keeps the adapter', async () => {
    const user = userEvent.setup();
    const stored: StateUpdate = {
      ...TEMPLATE_UPDATE,
      template_jq: 'tally.note',
      adapter: { content: '{ total: (.sum) }' },
    };
    const onLatest = vi.fn();
    render(<StoredList stored={[stored]} onLatest={onLatest} />);
    const select = screen.getByRole('combobox', { name: 'Update source 1' });
    expect(select).toHaveTextContent('note — note the tally');
    expect(screen.queryByText(/not listed/)).toBeNull();
    expect(
      within(screen.getByTestId('adapter-row-total')).getByRole('textbox', { name: 'Field path' }),
    ).toHaveValue('sum');
    await user.click(select);
    await user.click(await screen.findByRole('option', { name: 'note — note the tally' }));
    expect(onLatest).not.toHaveBeenCalled();
    expect(
      within(screen.getByTestId('adapter-row-total')).getByRole('textbox', { name: 'Field path' }),
    ).toHaveValue('sum');
  });

  it('shows a stored program it does not list as the first option, marked, and keeps it', async () => {
    const user = userEvent.setup();
    const stored: StateUpdate = {
      ...TEMPLATE_UPDATE,
      template_jq: 'notes.add',
      adapter: { content: '{ total: (.total) }' },
    };
    const onLatest = vi.fn();
    render(<StoredList stored={[stored]} onLatest={onLatest} />);
    const select = screen.getByRole('combobox', { name: 'Update source 1' });
    expect(select).toHaveTextContent('notes.add (not listed)');
    expect(onLatest).not.toHaveBeenCalled();
    await user.click(select);
    const options = await screen.findAllByRole('option');
    expect(options[0]).toHaveTextContent('notes.add (not listed)');
    await user.click(screen.getByRole('option', { name: 'bump — add to the tally' }));
    expect(onLatest.mock.lastCall?.[0]).toMatchObject([{ template_jq: 'bump' }]);
    expect(screen.queryByText(/not listed/)).toBeNull();
  });

  it('removes the row', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    await user.click(screen.getByRole('button', { name: 'Remove update 1' }));
    expect(screen.queryByTestId('update-row-0')).not.toBeInTheDocument();
  });

  it('keeps the text of each update left when a middle one is removed', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateUpdate[])[] = [];
    const stored = ['one', 'two', 'three'].map((name) => ({
      ...TEMPLATE_UPDATE,
      template_jq: 'note',
      adapter: { content: `{ total: (.${name}) }` },
      op_id: { content: `.op_${name}` },
    }));
    render(<StoredList stored={stored} onLatest={(next) => saves.push(next)} />);
    await user.click(screen.getByRole('button', { name: 'Remove update 2' }));
    expect(screen.getByRole('button', { name: 'Remove update 2' })).toHaveFocus();

    const left = within(screen.getByTestId('update-row-1'));
    expect(left.getByRole('textbox', { name: 'Op id' })).toHaveValue('.op_three');
    const path = left.getByRole('textbox', { name: 'Field path' });
    expect(path).toHaveValue('three');
    await user.type(path, 'x');
    expect(path).toHaveFocus();
    expect(saves.at(-1)).toEqual([
      stored[0],
      { ...stored[2], adapter: { content: '{ total: (.threex) }' } },
    ]);
  });

  it('keeps the focus in the page as each update is removed, the last one too', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    await user.click(screen.getByRole('button', { name: 'Add update' }));
    for (const name of ['Remove update 2', 'Remove update 1']) {
      screen.getByRole('button', { name }).focus();
      await user.keyboard('{Enter}');
      expect(screen.queryByRole('button', { name })).toBeNull();
      expect(document.body).not.toHaveFocus();
    }
  });
});
