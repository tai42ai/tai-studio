import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AdapterMapping } from './AdapterMapping';
import type { BindingSourceSchemas } from './types';

const SOURCES: BindingSourceSchemas = {
  output: [
    { path: ['total'], label: 'total' },
    { path: ['label'], label: 'label' },
  ],
  input: [{ path: ['memo'], label: 'memo' }],
};

function renderMapping(overrides: Partial<Parameters<typeof AdapterMapping>[0]> = {}) {
  const onChange = vi.fn();
  render(
    <AdapterMapping
      declaredInput={['total']}
      value=""
      onChange={onChange}
      sources={SOURCES}
      {...overrides}
    />,
  );
  return onChange;
}

describe('AdapterMapping — value sources', () => {
  it('compiles a picked field into the adapter jq', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping();
    await user.click(screen.getByRole('combobox', { name: 'Field' }));
    await user.click(await screen.findByRole('option', { name: 'total' }));
    expect(onChange).toHaveBeenLastCalledWith('{ total: (.total) }');
  });

  it('names the whole value in the field picker of a row that maps it', () => {
    renderMapping();
    expect(screen.getByRole('combobox', { name: 'Field' })).toHaveTextContent('(whole value)');
  });

  it('picks the whole value back after a field', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping();
    await user.click(screen.getByRole('combobox', { name: 'Field' }));
    await user.click(await screen.findByRole('option', { name: 'total' }));
    expect(screen.getByRole('combobox', { name: 'Field' })).toHaveTextContent('total');
    await user.click(screen.getByRole('combobox', { name: 'Field' }));
    await user.click(await screen.findByRole('option', { name: '(whole value)' }));
    expect(screen.getByRole('combobox', { name: 'Field' })).toHaveTextContent('(whole value)');
    expect(onChange).toHaveBeenLastCalledWith('{ total: (.) }');
  });

  it('picks a field from the input root', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping();
    await user.click(screen.getByRole('combobox', { name: 'Field root' }));
    await user.click(await screen.findByRole('option', { name: 'Run input' }));
    await user.click(screen.getByRole('combobox', { name: 'Field' }));
    await user.click(await screen.findByRole('option', { name: 'memo' }));
    expect(onChange).toHaveBeenLastCalledWith('{ total: ($input.memo) }');
  });

  it('compiles a hardcoded literal', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping();
    await user.click(screen.getByRole('combobox', { name: 'Source for total' }));
    await user.click(await screen.findByRole('option', { name: 'Literal' }));
    await user.type(screen.getByLabelText('Literal for total'), '"label-a"');
    expect(onChange).toHaveBeenLastCalledWith('{ total: ("label-a") }');
  });

  it('surfaces a malformed literal loudly and stores null (never the empty string)', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping();
    await user.click(screen.getByRole('combobox', { name: 'Source for total' }));
    await user.click(await screen.findByRole('option', { name: 'Literal' }));
    await user.type(screen.getByLabelText('Literal for total'), 'nope');
    expect(screen.getByText('total: This is not valid JSON.')).toBeInTheDocument();
    // A compile failure has no valid adapter: it emits null (no adapter), never '' —
    // the platform's save-time compile check refuses an empty adapter.
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(onChange).not.toHaveBeenCalledWith('');
  });

  it('compiles a jq expression', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping();
    await user.click(screen.getByRole('combobox', { name: 'Source for total' }));
    await user.click(await screen.findByRole('option', { name: 'Jq' }));
    await user.type(screen.getByLabelText('Jq for total'), '.total + 1');
    expect(onChange).toHaveBeenLastCalledWith('{ total: (.total + 1) }');
  });
});

describe('AdapterMapping — show jq on demand', () => {
  it('shows the per-row jq and the compiled adapter jq', async () => {
    const user = userEvent.setup();
    renderMapping();
    const row = screen.getByTestId('adapter-row-total');
    await user.click(within(row).getByRole('button', { name: 'Show jq' }));
    expect(screen.getByTestId('adapter-row-jq-total')).toHaveTextContent(/^\.$/);
    await user.click(screen.getByRole('button', { name: 'Show adapter jq' }));
    expect(screen.getByTestId('adapter-compiled-jq')).toHaveTextContent('{ total: (.) }');
  });
});

describe('AdapterMapping — escape hatch', () => {
  it('offers the raw jq box and authors the adapter directly', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping();
    await user.click(screen.getByRole('button', { name: 'Write jq' }));
    await user.type(screen.getByLabelText('Adapter'), '.total');
    expect(onChange).toHaveBeenCalled();
  });

  it('shows the run-input passthrough for a no-declared-input update, escape hatch available', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping({ declaredInput: [] });
    // No fields to map: the passthrough copy shows and null is stored (no adapter).
    expect(
      screen.getByText('This update runs with the run input as its input.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use run input' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Map fields' })).not.toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith(null);
    // The Write-jq escape hatch stays available: it reveals the raw adapter box.
    await user.click(screen.getByRole('button', { name: 'Write jq' }));
    expect(screen.getByLabelText('Adapter')).toBeInTheDocument();
  });

  it('reopens a generated adapter as the mapping form (round-trip from stored data)', async () => {
    const user = userEvent.setup();
    renderMapping({ value: '{ total: (.total) }' });
    // Rebuilt as the field form, not the raw box.
    expect(screen.queryByLabelText('Adapter')).not.toBeInTheDocument();
    const row = screen.getByTestId('adapter-row-total');
    await user.click(within(row).getByRole('button', { name: 'Show jq' }));
    expect(screen.getByTestId('adapter-row-jq-total')).toHaveTextContent('.total');
  });

  it('opens an unrecognised stored adapter in the raw jq box', () => {
    renderMapping({ value: '{ total: .total } | .' });
    expect(screen.getByLabelText('Adapter')).toHaveValue('{ total: .total } | .');
  });
});

const STATUS_SET_BY_PLATFORM = {
  key: 'status',
  setTo: "the reply's delivery status",
};
const LEAVE_STATUS_OUT =
  "Leave status out of this adapter: the platform sets it to the reply's delivery status, and a run whose adapter writes it is refused.";

describe('AdapterMapping — input keys the platform sets', () => {
  it('maps every declared key but the platform-set one and shows that one read-only', () => {
    const onChange = renderMapping({
      declaredInput: ['total', 'status'],
      platformInput: [STATUS_SET_BY_PLATFORM],
    });
    expect(screen.getByTestId('adapter-row-total')).toBeInTheDocument();
    expect(screen.queryByTestId('adapter-row-status')).not.toBeInTheDocument();
    expect(screen.getByTestId('adapter-platform-status')).toHaveTextContent(
      "status — set by the platform to the reply's delivery status",
    );
    expect(onChange).toHaveBeenLastCalledWith('{ total: (.) }');
  });

  it('drops a platform-set key from a stored adapter', () => {
    const onChange = renderMapping({
      declaredInput: ['total', 'status'],
      platformInput: [STATUS_SET_BY_PLATFORM],
      value: '{ total: (.total), status: (.) }',
    });
    expect(screen.queryByTestId('adapter-row-status')).not.toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith('{ total: (.total) }');
  });

  it('tells a hand-written adapter to leave the platform-set key out', () => {
    renderMapping({
      declaredInput: ['total', 'status'],
      platformInput: [STATUS_SET_BY_PLATFORM],
      value: '{ total: .total } | .',
    });
    expect(screen.getByLabelText('Adapter')).toHaveAccessibleDescription(
      `Maps the tool's output into what this update expects. . is the tool's output, $input the run's input. ${LEAVE_STATUS_OUT}`,
    );
    expect(screen.getByLabelText('Adapter')).toHaveAttribute('placeholder', '{ total: .total }');
  });

  it('adds no leave-out line while the declared keys are mapped as fields', () => {
    renderMapping({
      declaredInput: ['total', 'status'],
      platformInput: [STATUS_SET_BY_PLATFORM],
    });
    expect(screen.queryByText(LEAVE_STATUS_OUT, { exact: false })).not.toBeInTheDocument();
  });

  it('stores the empty object when the platform sets every declared key', () => {
    const onChange = renderMapping({
      declaredInput: ['status'],
      platformInput: [STATUS_SET_BY_PLATFORM],
    });
    expect(onChange).toHaveBeenLastCalledWith('{}');
  });

  it('adds a default row for a declared key a stored adapter does not map', () => {
    const onChange = renderMapping({
      declaredInput: ['total', 'status'],
      value: '{ total: (.total) }',
    });
    expect(screen.getByTestId('adapter-row-status')).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith('{ total: (.total), status: (.) }');
  });
});

describe('AdapterMapping — WYSIWYG default on mount', () => {
  it('emits the compiled default on mount so an accepted default is stored', () => {
    const onChange = renderMapping();
    expect(onChange).toHaveBeenCalledWith('{ total: (.) }');
  });

  it('does not emit on mount when a stored adapter is present (preserves it)', () => {
    const onChange = renderMapping({ value: '{ total: (.total) }' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('refuses a whitespace-only raw adapter and stores null, never the whitespace', async () => {
    const user = userEvent.setup();
    const seen: (string | null)[] = [];
    function Host() {
      const [value, setValue] = useState('');
      return (
        <AdapterMapping
          declaredInput={['total']}
          value={value}
          onChange={(next) => {
            seen.push(next);
            setValue(next ?? '');
          }}
          sources={SOURCES}
        />
      );
    }
    render(<Host />);
    await user.click(screen.getByRole('button', { name: 'Write jq' }));
    fireEvent.change(screen.getByLabelText('Adapter'), { target: { value: '   ' } });
    // Whitespace normalizes to null — never stored as '' or as the whitespace itself —
    // and the editor refuses an empty adapter loudly in its error slot.
    expect(seen).toContain(null);
    expect(seen.every((v) => v?.trim() !== '')).toBe(true);
    expect(
      screen.getByText(
        'Map the declared inputs or write an adapter jq — an empty adapter is refused.',
      ),
    ).toBeInTheDocument();
  });
});

describe('AdapterMapping — no schema', () => {
  it('falls back to a path text input when a root has no field schema', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping({ sources: undefined });
    await user.type(screen.getByLabelText('Field path'), 'a.b');
    expect(onChange).toHaveBeenLastCalledWith('{ total: (.a.b) }');
  });

  it('keeps a space typed inside a name, letter by letter', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping({ sources: undefined });
    await user.type(screen.getByLabelText('Field path'), 'odd key');
    expect(screen.getByLabelText('Field path')).toHaveValue('odd key');
    expect(onChange).toHaveBeenLastCalledWith('{ total: (.["odd key"]) }');
  });

  it('reads a leading dot as the same field', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping({ sources: undefined });
    await user.type(screen.getByLabelText('Field path'), '.total');
    expect(screen.getByLabelText('Field path')).toHaveValue('.total');
    expect(screen.getByLabelText('Field path')).toBeValid();
    expect(onChange).toHaveBeenLastCalledWith('{ total: (.total) }');
  });

  it.each(['a..b', 'a.', '.'])('refuses the path %s in its row and stores null', async (path) => {
    const user = userEvent.setup();
    const onChange = renderMapping({ sources: undefined });
    await user.type(screen.getByLabelText('Field path'), path);
    const box = screen.getByLabelText('Field path');
    expect(box).toHaveValue(path);
    expect(box).toBeInvalid();
    expect(box).toHaveAccessibleDescription(
      'A field path is names joined by dots, like user.name.',
    );
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

describe('AdapterMapping — a stored field the tool does not list', () => {
  it('shows it as the first option, marked, until another field is chosen', async () => {
    const user = userEvent.setup();
    const onChange = renderMapping({ value: '{ total: (.user.name) }' });
    const select = screen.getByRole('combobox', { name: 'Field' });
    expect(select).toHaveTextContent('user.name (not listed)');
    expect(onChange).not.toHaveBeenCalled();
    await user.click(select);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'user.name (not listed)',
      '(whole value)',
      'total',
      'label',
    ]);
    await user.click(screen.getByRole('option', { name: 'label' }));
    expect(onChange).toHaveBeenLastCalledWith('{ total: (.label) }');
    await user.click(screen.getByRole('combobox', { name: 'Field' }));
    expect(screen.queryByRole('option', { name: /not listed/ })).toBeNull();
  });

  it('reaches the marked option by keyboard', async () => {
    const user = userEvent.setup();
    renderMapping({ value: '{ total: (.user.name) }' });
    screen.getByRole('combobox', { name: 'Field' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('option', { name: 'user.name (not listed)' })).toHaveFocus();
  });
});

describe('AdapterMapping — tool-schema load states', () => {
  it('shows a skeleton in the field slot while the tool schema loads', () => {
    const { container } = render(
      <AdapterMapping
        declaredInput={['total']}
        value=""
        onChange={vi.fn()}
        sources={{ loading: true }}
      />,
    );
    expect(container.querySelector('.tai-skeleton')).not.toBeNull();
    expect(screen.queryByLabelText('Field path')).not.toBeInTheDocument();
  });

  it("says a failed schema read with the server's text and Retry, the path input still usable", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const refetch = vi.fn(() => Promise.resolve());
    render(
      <AdapterMapping
        declaredInput={['total']}
        value=""
        onChange={onChange}
        sources={{
          reads: [{ isLoadingError: true, error: new Error('schema is unreadable'), refetch }],
        }}
      />,
    );
    expect(
      screen.getByText('Could not load the fields to pick from: schema is unreadable'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
    await user.type(screen.getByLabelText('Field path'), 'total');
    expect(onChange).toHaveBeenLastCalledWith('{ total: (.total) }');
  });
});

describe('AdapterMapping — toggle back to fields re-derives from the current jq', () => {
  /** A controlled host so a raw-jq edit updates the value the component reads back. */
  function Controlled({
    initial,
    onEmit,
  }: {
    readonly initial: string;
    readonly onEmit: (value: string | null) => void;
  }) {
    const [value, setValue] = useState(initial);
    return (
      <AdapterMapping
        declaredInput={['total']}
        value={value}
        onChange={(next) => {
          onEmit(next);
          setValue(next ?? '');
        }}
        sources={SOURCES}
      />
    );
  }

  it('re-derives rows from the edited jq and never clobbers it with the stale mount rows', async () => {
    const user = userEvent.setup();
    const seen: (string | null)[] = [];
    render(<Controlled initial="{ total: (.total) }" onEmit={(v) => seen.push(v)} />);

    // Starts mappable (fields mode). Edit the raw jq to a DIFFERENT mappable adapter.
    await user.click(screen.getByRole('button', { name: 'Write jq' }));
    fireEvent.change(screen.getByLabelText('Adapter'), {
      target: { value: '{ total: (.label) }' },
    });

    // Toggle back: the rows reflect the EDITED jq, not the mount-time `.total`.
    await user.click(screen.getByRole('button', { name: 'Map fields' }));
    const row = screen.getByTestId('adapter-row-total');
    await user.click(within(row).getByRole('button', { name: 'Show jq' }));
    expect(screen.getByTestId('adapter-row-jq-total')).toHaveTextContent('.label');

    // The stored jq is never overwritten back to the stale mount value.
    expect(seen).not.toContain('{ total: (.total) }');
  });

  it('keeps the raw jq view and the value when the jq cannot be mapped to fields', async () => {
    const user = userEvent.setup();
    const seen: (string | null)[] = [];
    render(<Controlled initial="" onEmit={(v) => seen.push(v)} />);

    await user.click(screen.getByRole('button', { name: 'Write jq' }));
    fireEvent.change(screen.getByLabelText('Adapter'), {
      target: { value: '{ total: .total } | .' },
    });

    const before = seen.length;
    await user.click(screen.getByRole('button', { name: 'Map fields' }));

    // Still the raw jq box, value intact, and a note says why — no emit fired.
    expect(screen.getByLabelText('Adapter')).toHaveValue('{ total: .total } | .');
    expect(
      screen.getByText('This adapter jq cannot be shown as fields. Edit it here.'),
    ).toBeInTheDocument();
    expect(seen.length).toBe(before);
  });

  it('keeps an unfinished row through Write jq and back', async () => {
    const user = userEvent.setup();
    render(<Controlled initial="{ total: (1) }" onEmit={vi.fn()} />);
    await user.clear(screen.getByLabelText('Literal for total'));
    await user.type(screen.getByLabelText('Literal for total'), '"half');
    await user.click(screen.getByRole('button', { name: 'Write jq' }));
    expect(screen.getByLabelText('Adapter')).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Map fields' }));
    expect(screen.getByLabelText('Literal for total')).toHaveValue('"half');
    expect(screen.getAllByText(/This is not valid JSON\./)).not.toHaveLength(0);
  });

  it('keeps a stored jq byte for byte when it was not edited', async () => {
    const user = userEvent.setup();
    const onEmit = vi.fn();
    render(<Controlled initial="{total:(.total)}" onEmit={onEmit} />);
    await user.click(screen.getByRole('button', { name: 'Write jq' }));
    await user.click(screen.getByRole('button', { name: 'Map fields' }));
    expect(screen.getByRole('combobox', { name: 'Field' })).toHaveTextContent('total');
    expect(onEmit).not.toHaveBeenCalled();
  });
});

describe('AdapterMapping — keyboard', () => {
  it('reaches the mode toggle first by Tab', async () => {
    const user = userEvent.setup();
    renderMapping();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Map fields' })).toHaveFocus();
  });
});
