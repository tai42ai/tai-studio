import type { StateInjection } from '@tai42/api-client';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { ResolvedTemplateJq } from './catalog';
import { INJECTION_PARAMS_LABEL, InjectionList } from './InputInjectionRow';

const CURRENT: ResolvedTemplateJq = {
  name: 'current',
  ref: 'current',
  template: 'tally',
  purpose: 'input',
  description: 'the head',
  params: [],
};

const WINDOW: ResolvedTemplateJq = {
  name: 'window',
  ref: 'window',
  template: 'tally',
  purpose: 'input',
  description: 'a slice',
  params: ['size'],
};

const SPAN: ResolvedTemplateJq = {
  name: 'span',
  ref: 'span',
  template: 'tally',
  purpose: 'input',
  description: 'a range',
  params: ['size'],
};

const INPUT_JQ: ResolvedTemplateJq[] = [CURRENT, WINDOW, SPAN];

/** A catalog whose first program declares params. */
const PARAMS_FIRST: ResolvedTemplateJq[] = [WINDOW, CURRENT];

/** A catalog where `window` now declares no params, as after its template was replaced. */
const WINDOW_WITHOUT_PARAMS: ResolvedTemplateJq[] = [CURRENT, { ...WINDOW, params: [] }];

/** A catalog entry whose declared params are not resolved. */
const UNRESOLVED: ResolvedTemplateJq[] = [
  { name: 'loose', ref: 'loose', template: 'tally', purpose: 'input', description: 'unread' },
];

const WITH_PARAMS: StateInjection = {
  template_jq: 'window',
  jq: null,
  params: { content: '{size: .limit}' },
  into: 'slice',
};

function Harness({
  inputJq = INPUT_JQ,
  initial = [],
  onSave,
}: {
  readonly inputJq?: ResolvedTemplateJq[];
  readonly initial?: StateInjection[];
  readonly onSave?: (injections: readonly StateInjection[]) => void;
}) {
  const [injections, setInjections] = useState<StateInjection[]>(initial);
  return (
    <InjectionList
      injections={injections}
      inputJq={inputJq}
      onChange={(next) => {
        setInjections([...next]);
        onSave?.(next);
      }}
    />
  );
}

describe('InjectionList', () => {
  it('adds a template-jq injection defaulting to the first input jq', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add input' }));
    expect(screen.getByTestId('injection-row-0')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Injection source 1' })).toHaveTextContent(
      'current',
    );
  });

  it('adds a custom injection when no input jq is available', async () => {
    const user = userEvent.setup();
    render(<Harness inputJq={[]} />);
    await user.click(screen.getByRole('button', { name: 'Add input' }));
    expect(screen.getByRole('textbox', { name: 'Custom injection jq 1' })).toBeInTheDocument();
  });

  it('switches a row to a custom jq and back to a template jq', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add input' }));
    await user.click(screen.getByRole('combobox', { name: 'Injection source 1' }));
    await user.click(await screen.findByRole('option', { name: 'Custom jq' }));
    expect(screen.getByRole('textbox', { name: 'Custom injection jq 1' })).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Injection source 1' }));
    await user.click(await screen.findByRole('option', { name: 'current — the head' }));
    expect(
      screen.queryByRole('textbox', { name: 'Custom injection jq 1' }),
    ).not.toBeInTheDocument();
  });

  it('shows an empty box after a switch to custom jq, and the stored params after the way back', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<Harness initial={[WITH_PARAMS]} onSave={onSave} />);
    await user.click(screen.getByRole('combobox', { name: 'Injection source 1' }));
    await user.click(await screen.findByRole('option', { name: 'Custom jq' }));
    expect(screen.getByRole('textbox', { name: 'Custom injection jq 1' })).toHaveValue('');
    expect(onSave).toHaveBeenLastCalledWith([
      { template_jq: null, jq: { content: '' }, params: null, into: 'slice' },
    ]);
    await user.type(screen.getByRole('textbox', { name: 'Custom injection jq 1' }), '.head');
    await user.click(screen.getByRole('combobox', { name: 'Injection source 1' }));
    await user.click(await screen.findByRole('option', { name: 'window — a slice' }));
    expect(screen.getByRole('textbox', { name: 'Injection params 1' })).toHaveValue('');
    expect(onSave).toHaveBeenLastCalledWith([
      { template_jq: 'window', jq: null, params: { content: '' }, into: 'slice' },
    ]);
  });

  it('shows a stored qualified name as its program, whose choice again changes nothing', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<Harness initial={[{ ...WITH_PARAMS, template_jq: 'tally.window' }]} onSave={onSave} />);
    const select = screen.getByRole('combobox', { name: 'Injection source 1' });
    expect(select).toHaveTextContent('window — a slice');
    expect(screen.queryByText(/not listed/)).toBeNull();
    expect(
      screen.getByRole('group', { name: `${INJECTION_PARAMS_LABEL} 1` }),
    ).toHaveAccessibleDescription(/with keys: size/);
    await user.click(select);
    await user.click(await screen.findByRole('option', { name: 'window — a slice' }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows a stored program it does not list as the first option, marked', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[{ ...WITH_PARAMS, template_jq: 'tally.gone' }]} />);
    const select = screen.getByRole('combobox', { name: 'Injection source 1' });
    expect(select).toHaveTextContent('tally.gone (not listed)');
    await user.click(select);
    const options = await screen.findAllByRole('option');
    expect(options[0]).toHaveTextContent('tally.gone (not listed)');
    await user.click(screen.getByRole('option', { name: 'span — a range' }));
    expect(screen.queryByText(/not listed/)).toBeNull();
  });

  it('edits the into field and removes the row', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add input' }));
    await user.type(screen.getByLabelText('Into field 1'), 'opening');
    expect(screen.getByLabelText('Into field 1')).toHaveValue('opening');
    await user.click(screen.getByRole('button', { name: 'Remove input 1' }));
    expect(screen.queryByTestId('injection-row-0')).not.toBeInTheDocument();
  });

  it('labels the params field with the exported label', async () => {
    render(<Harness initial={[WITH_PARAMS]} />);
    expect(screen.getByRole('textbox', { name: `${INJECTION_PARAMS_LABEL} 1` })).toHaveValue(
      '{size: .limit}',
    );
  });

  it('shows the params field only while a params-declaring template jq is the source', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[WITH_PARAMS]} />);
    expect(screen.getByRole('textbox', { name: 'Injection params 1' })).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Injection source 1' }));
    await user.click(await screen.findByRole('option', { name: 'Custom jq' }));
    expect(screen.queryByRole('textbox', { name: 'Injection params 1' })).not.toBeInTheDocument();
  });

  it('shows no params field for a template jq declaring none', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add input' }));
    expect(screen.queryByRole('textbox', { name: 'Injection params 1' })).not.toBeInTheDocument();
  });

  it('follows the stored params while the program is unresolved', () => {
    render(
      <Harness
        inputJq={UNRESOLVED}
        initial={[
          { template_jq: 'loose', jq: null, params: { content: '{n: 1}' }, into: 'a' },
          { template_jq: 'loose', jq: null, params: null, into: 'b' },
        ]}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Injection params 1' })).toHaveValue('{n: 1}');
    expect(screen.queryByRole('textbox', { name: 'Injection params 2' })).not.toBeInTheDocument();
  });

  it('keeps a stored params when the into field is edited', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateInjection[])[] = [];
    render(<Harness initial={[WITH_PARAMS]} onSave={(next) => saves.push(next)} />);
    await user.type(screen.getByLabelText('Into field 1'), 's');
    expect(saves.at(-1)).toEqual([{ ...WITH_PARAMS, into: 'slices' }]);
  });

  it('keeps a stored params when another params-declaring template jq is picked', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateInjection[])[] = [];
    render(<Harness initial={[WITH_PARAMS]} onSave={(next) => saves.push(next)} />);
    await user.click(screen.getByRole('combobox', { name: 'Injection source 1' }));
    await user.click(await screen.findByRole('option', { name: 'span — a range' }));
    expect(saves.at(-1)).toEqual([{ ...WITH_PARAMS, template_jq: 'span' }]);
  });

  it('clears params when a template jq declaring none is picked', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateInjection[])[] = [];
    render(<Harness initial={[WITH_PARAMS]} onSave={(next) => saves.push(next)} />);
    await user.click(screen.getByRole('combobox', { name: 'Injection source 1' }));
    await user.click(await screen.findByRole('option', { name: 'current — the head' }));
    expect(saves.at(-1)).toEqual([{ ...WITH_PARAMS, template_jq: 'current', params: null }]);
    expect(screen.queryByRole('textbox', { name: 'Injection params 1' })).not.toBeInTheDocument();
  });

  it('asks for params when a params-declaring template jq is picked', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateInjection[])[] = [];
    render(<Harness onSave={(next) => saves.push(next)} />);
    await user.click(screen.getByRole('button', { name: 'Add input' }));
    await user.click(screen.getByRole('combobox', { name: 'Injection source 1' }));
    await user.click(await screen.findByRole('option', { name: 'window — a slice' }));
    expect(saves.at(-1)).toEqual([
      { template_jq: 'window', jq: null, params: { content: '' }, into: '' },
    ]);
    expect(screen.getByRole('textbox', { name: 'Injection params 1' })).toHaveValue('');
  });

  it('keeps a required params non-null when its text is cleared', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateInjection[])[] = [];
    render(<Harness initial={[WITH_PARAMS]} onSave={(next) => saves.push(next)} />);
    await user.clear(screen.getByRole('textbox', { name: 'Injection params 1' }));
    expect(saves.at(-1)).toEqual([{ ...WITH_PARAMS, params: { content: '' } }]);
  });

  it('edits the params text and keeps the rest of the injection', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateInjection[])[] = [];
    render(<Harness initial={[WITH_PARAMS]} onSave={(next) => saves.push(next)} />);
    await user.type(screen.getByRole('textbox', { name: 'Injection params 1' }), ' ');
    expect(saves.at(-1)).toEqual([{ ...WITH_PARAMS, params: { content: '{size: .limit} ' } }]);
  });

  it('clears params when the injection switches to a custom jq', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateInjection[])[] = [];
    render(<Harness initial={[WITH_PARAMS]} onSave={(next) => saves.push(next)} />);
    await user.click(screen.getByRole('combobox', { name: 'Injection source 1' }));
    await user.click(await screen.findByRole('option', { name: 'Custom jq' }));
    expect(saves.at(-1)).toEqual([
      { template_jq: null, jq: { content: '' }, params: null, into: 'slice' },
    ]);
  });

  it("describes the params field with the program's declared params", () => {
    render(<Harness initial={[WITH_PARAMS]} />);
    expect(screen.getByRole('group', { name: 'Injection params 1' })).toHaveAccessibleDescription(
      /\$params object with keys: size/,
    );
  });

  it('adds a template-jq injection with no params when the program declares none', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateInjection[])[] = [];
    render(<Harness onSave={(next) => saves.push(next)} />);
    await user.click(screen.getByRole('button', { name: 'Add input' }));
    expect(saves.at(-1)).toEqual([{ template_jq: 'current', jq: null, params: null, into: '' }]);
  });

  it('adds a template-jq injection with a required empty params when the program declares params', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateInjection[])[] = [];
    render(<Harness inputJq={PARAMS_FIRST} onSave={(next) => saves.push(next)} />);
    await user.click(screen.getByRole('button', { name: 'Add input' }));
    expect(saves.at(-1)).toEqual([
      { template_jq: 'window', jq: null, params: { content: '' }, into: '' },
    ]);
    expect(screen.getByRole('textbox', { name: 'Injection params 1' })).toHaveValue('');
    expect(screen.getByRole('group', { name: 'Injection params 1' })).toHaveAccessibleDescription(
      "A jq over the run input (.) returning the program's $params object with keys: size.",
    );
  });

  it('shows a stored params its program no longer declares, with the error the save would hit', () => {
    render(<Harness inputJq={WINDOW_WITHOUT_PARAMS} initial={[WITH_PARAMS]} />);
    expect(screen.getByRole('textbox', { name: 'Injection params 1' })).toHaveValue(
      '{size: .limit}',
    );
    expect(
      screen.getByText('This template jq declares no params. Clear this params jq to save.'),
    ).toBeInTheDocument();
  });

  it('drops a stored params its program no longer declares once the user clears it', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateInjection[])[] = [];
    render(
      <Harness
        inputJq={WINDOW_WITHOUT_PARAMS}
        initial={[WITH_PARAMS]}
        onSave={(next) => saves.push(next)}
      />,
    );
    await user.clear(screen.getByRole('textbox', { name: 'Injection params 1' }));
    expect(saves.at(-1)).toEqual([{ ...WITH_PARAMS, params: null }]);
    expect(screen.queryByRole('textbox', { name: 'Injection params 1' })).not.toBeInTheDocument();
  });

  it('keeps the text of the input left when the first is removed', async () => {
    const user = userEvent.setup();
    const saves: (readonly StateInjection[])[] = [];
    const custom = (name: string): StateInjection => ({
      template_jq: null,
      jq: { content: `.${name}` },
      params: null,
      into: name,
    });
    render(
      <Harness initial={[custom('one'), custom('two')]} onSave={(next) => saves.push(next)} />,
    );
    await user.click(screen.getByRole('button', { name: 'Remove input 1' }));
    expect(screen.getByRole('button', { name: 'Remove input 1' })).toHaveFocus();
    const jq = screen.getByRole('textbox', { name: 'Custom injection jq 1' });
    expect(jq).toHaveValue('.two');
    await user.type(jq, 'x');
    expect(saves.at(-1)).toEqual([{ ...custom('two'), jq: { content: '.twox' } }]);
  });

  it('keeps the focus in the page as each input is removed, the last one too', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add input' }));
    await user.click(screen.getByRole('button', { name: 'Add input' }));
    for (const name of ['Remove input 2', 'Remove input 1']) {
      screen.getByRole('button', { name }).focus();
      await user.keyboard('{Enter}');
      expect(screen.queryByRole('button', { name })).toBeNull();
      expect(document.body).not.toHaveFocus();
    }
  });
});
