import type { TemplatedText } from '@tai42/api-client';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { KEY_VALUE_HINT } from './key-value-rows';
import { TemplatedTextField, templatedTextSummary } from './templated-text-field';

function Harness({
  onEmit,
  required = false,
  templates,
  initial = null,
}: {
  readonly onEmit: (value: TemplatedText | null) => void;
  readonly required?: boolean;
  readonly templates?: readonly { id: string; label?: string }[];
  readonly initial?: TemplatedText | null;
}) {
  const [value, setValue] = useState<TemplatedText | null>(initial);
  return (
    <TemplatedTextField
      label="Condition"
      value={value}
      required={required}
      templates={templates}
      onChange={(next) => {
        setValue(next);
        onEmit(next);
      }}
    />
  );
}

describe('TemplatedTextField', () => {
  it('emits inline content and clears an optional field to null', async () => {
    const user = userEvent.setup();
    const onEmit = vi.fn();
    render(<Harness onEmit={onEmit} initial={{ content: 'a' }} />);
    const editor = screen.getByRole('textbox', { name: 'Condition' });
    await user.clear(editor);
    expect(onEmit).toHaveBeenLastCalledWith(null);
    await user.type(editor, '.x');
    expect(onEmit).toHaveBeenLastCalledWith({ content: '.x' });
  });

  it('keeps a required field non-null, emitting an empty source the schema refuses', async () => {
    const user = userEvent.setup();
    const onEmit = vi.fn();
    render(<Harness onEmit={onEmit} required initial={{ content: 'a' }} />);
    await user.clear(screen.getByRole('textbox', { name: 'Condition' }));
    expect(onEmit).toHaveBeenLastCalledWith({ content: '' });
  });

  it('authors a stored template id, never both sources at once', async () => {
    const user = userEvent.setup();
    const onEmit = vi.fn();
    render(<Harness onEmit={onEmit} templates={[{ id: 'tmpl_a' }]} initial={{ content: '.x' }} />);
    await user.click(screen.getByRole('radio', { name: 'Stored template' }));
    await user.click(screen.getByRole('combobox', { name: 'Condition' }));
    await user.click(await screen.findByRole('option', { name: 'tmpl_a' }));
    const last = onEmit.mock.calls.at(-1)?.[0] as TemplatedText;
    expect(last).toEqual({ id: 'tmpl_a' });
    expect(last.content).toBeUndefined();
  });

  it('describes the stored-template picker with the stored-source help, in stored mode only', async () => {
    const user = userEvent.setup();
    render(
      <TemplatedTextField
        label="Condition"
        value={{ content: '.x' }}
        templates={[{ id: 'tmpl_a' }]}
        storedDescription="The stored template must return a boolean."
        onChange={vi.fn()}
      />,
    );
    expect(
      screen.queryByText('The stored template must return a boolean.'),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Stored template' }));
    expect(screen.getByRole('combobox', { name: 'Condition' })).toHaveAccessibleDescription(
      'The stored template must return a boolean.',
    );
  });

  it('carries render kwargs alongside the chosen source', async () => {
    const user = userEvent.setup();
    const onEmit = vi.fn();
    render(<Harness onEmit={onEmit} initial={{ content: '.x' }} />);
    await user.click(screen.getByRole('button', { name: 'Add render parameters' }));
    await user.type(screen.getByLabelText('Condition render parameters key 1'), 'tier');
    await user.type(screen.getByLabelText('Condition render parameters value 1'), 'pro');
    expect(onEmit).toHaveBeenLastCalledWith({ content: '.x', kwargs: { tier: 'pro' } });
  });

  it('says on its row that a parameter without a name, or with a repeated one, is not used', async () => {
    const user = userEvent.setup();
    const onEmit = vi.fn();
    render(<Harness onEmit={onEmit} initial={{ content: '.x' }} />);
    await user.click(screen.getByRole('button', { name: 'Add render parameters' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Condition render parameters value 1'), 'typed');
    expect(onEmit).toHaveBeenLastCalledWith({ content: '.x' });
    const name = screen.getByLabelText('Condition render parameters key 1');
    expect(name).toBeInvalid();
    expect(name).toHaveAccessibleDescription(/^Parameter 1 has no name, so it is not used/);
    expect(screen.getByRole('alert')).toHaveTextContent(/^Parameter 1 has no name/);
    await user.type(name, 'a');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add parameter' }));
    await user.type(screen.getByLabelText('Condition render parameters key 2'), 'a');
    expect(name).toHaveAccessibleDescription(
      /^Parameter 1 is not used: a later one is also named "a"/,
    );
  });

  it('says beside the render parameters how a value is kept as text', () => {
    render(<Harness onEmit={vi.fn()} initial={{ content: '.x', kwargs: { a: '1' } }} />);
    expect(
      screen.getByRole('group', { name: 'Condition render parameters' }),
    ).toHaveAccessibleDescription(
      String.raw`A value such as 8, true or [1, 2] is read as that; quotes keep it as text: "8". Inside the quotes, write \" for a quote, \\ for a backslash and \n for a line break.`,
    );
  });

  it('keeps the name of a parameter nobody edited as it is stored, and trims a typed one', async () => {
    const user = userEvent.setup();
    const onEmit = vi.fn();
    render(
      <Harness
        onEmit={onEmit}
        initial={{ content: '.x', kwargs: { ' a': 1, a: 2, '': 3, b: 'x' } }}
      />,
    );
    await user.type(screen.getByLabelText('Condition render parameters value 4'), 'y');
    expect(onEmit).toHaveBeenLastCalledWith({
      content: '.x',
      kwargs: { ' a': 1, a: 2, '': 3, b: 'xy' },
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Condition render parameters key 1'), ' ');
    expect(onEmit).toHaveBeenLastCalledWith({ content: '.x', kwargs: { a: 2, '': 3, b: 'xy' } });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Parameter 1 is not used: a later one is also named "a". Rename or remove it.',
    );
  });

  it('takes two names that differ only by a space around them for the same name', async () => {
    const user = userEvent.setup();
    const onEmit = vi.fn();
    render(<Harness onEmit={onEmit} initial={{ content: '.x', kwargs: { a: '1', b: '2' } }} />);
    const second = screen.getByLabelText('Condition render parameters key 2');
    await user.clear(second);
    await user.type(second, 'a ');
    expect(onEmit).toHaveBeenLastCalledWith({ content: '.x', kwargs: { a: '2' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/^Parameter 1 is not used/);
  });

  describe('named parameters without a source', () => {
    const parameters = () => screen.getByRole('group', { name: 'Condition render parameters' });

    it('are said to be left out while an optional inline text is empty', async () => {
      const user = userEvent.setup();
      const onEmit = vi.fn();
      render(<Harness onEmit={onEmit} initial={{ content: 'a', kwargs: { k: 'v' } }} />);
      const editor = screen.getByRole('textbox', { name: 'Condition' });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await user.clear(editor);
      expect(onEmit).toHaveBeenLastCalledWith(null);
      const words =
        'These parameters are left out: there is no inline text for them. Write it or remove them.';
      expect(screen.getByRole('alert')).toHaveTextContent(words);
      expect(parameters()).toHaveAccessibleDescription(`${KEY_VALUE_HINT} ${words}`);
      await user.type(editor, 'b');
      expect(onEmit).toHaveBeenLastCalledWith({ content: 'b', kwargs: { k: 'v' } });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(parameters()).toHaveAccessibleDescription(KEY_VALUE_HINT);
      await user.clear(editor);
      await user.click(screen.getByRole('button', { name: /^Remove Condition render/ }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('are said to be left out while no stored template is picked', async () => {
      const user = userEvent.setup();
      const onEmit = vi.fn();
      render(
        <Harness
          onEmit={onEmit}
          templates={[{ id: 'tmpl_a' }]}
          initial={{ content: 'a', kwargs: { k: 'v' } }}
        />,
      );
      await user.click(screen.getByRole('radio', { name: 'Stored template' }));
      expect(onEmit).toHaveBeenLastCalledWith(null);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'These parameters are left out: no template is picked for them. Pick one or remove them.',
      );
      await user.click(screen.getByRole('combobox', { name: 'Condition' }));
      await user.click(await screen.findByRole('option', { name: 'tmpl_a' }));
      expect(onEmit).toHaveBeenLastCalledWith({ id: 'tmpl_a', kwargs: { k: 'v' } });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('stay in a required field, which says nothing of them', async () => {
      const user = userEvent.setup();
      const onEmit = vi.fn();
      render(<Harness onEmit={onEmit} required initial={{ content: 'a', kwargs: { k: 'v' } }} />);
      await user.clear(screen.getByRole('textbox', { name: 'Condition' }));
      expect(onEmit).toHaveBeenLastCalledWith({ content: '', kwargs: { k: 'v' } });
      await user.click(screen.getByRole('radio', { name: 'Stored template' }));
      expect(onEmit).toHaveBeenLastCalledWith({ id: '', kwargs: { k: 'v' } });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('offers render parameters for a stored source alone where an inline one takes none', async () => {
    const user = userEvent.setup();
    render(
      <TemplatedTextField
        label="Condition"
        value={{ content: '.x' }}
        inlineTakesKwargs={false}
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Add render parameters' })).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Stored template' }));
    expect(screen.getByRole('button', { name: 'Add render parameters' })).toBeEnabled();
  });

  it('saves no parameters with an inline text that takes none, and has them again on the way back', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <TemplatedTextField
        label="Condition"
        value={{ id: 'tmpl_a', kwargs: { tier: 'pro' } }}
        templates={[{ id: 'tmpl_a' }]}
        inlineTakesKwargs={false}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole('radio', { name: 'Inline text' }));
    await user.type(screen.getByRole('textbox', { name: 'Condition' }), 'x');
    expect(onChange).toHaveBeenLastCalledWith({ content: 'x' });
    await user.click(screen.getByRole('radio', { name: 'Stored template' }));
    expect(onChange).toHaveBeenLastCalledWith({ id: 'tmpl_a', kwargs: { tier: 'pro' } });
  });

  it('keeps the focus in the page as each render parameter is removed, the last one too', async () => {
    const user = userEvent.setup();
    render(<Harness onEmit={vi.fn()} initial={{ content: '.x', kwargs: { a: '1', b: '2' } }} />);
    for (const name of [
      'Remove Condition render parameters 2',
      'Remove Condition render parameters 1',
    ]) {
      screen.getByRole('button', { name }).focus();
      await user.keyboard('{Enter}');
      expect(screen.queryByRole('button', { name })).toBeNull();
      expect(document.body).not.toHaveFocus();
    }
  });

  it('shows the template list error with a retry, not a broken picker', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <TemplatedTextField
        label="Condition"
        value={{ id: 'tmpl_a' }}
        onChange={vi.fn()}
        templatesError="Could not load templates."
        onTemplatesRetry={onRetry}
      />,
    );
    expect(screen.getByText('Could not load templates.')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('surfaces the verbatim server message for a stored id that no longer resolves', () => {
    render(
      <TemplatedTextField
        label="Condition"
        value={{ id: 'ghost' }}
        onChange={vi.fn()}
        templates={[{ id: 'tmpl_a' }]}
        resolveError="template 'ghost' not found"
      />,
    );
    expect(screen.getByText("template 'ghost' not found")).toBeInTheDocument();
  });

  it('summarizes a value for read-only display', () => {
    expect(templatedTextSummary(null)).toBe('(unset)');
    expect(templatedTextSummary({ content: '.x' })).toBe('.x');
    expect(templatedTextSummary({ id: 'tmpl_a' })).toBe('template: tmpl_a');
  });
});

describe('TemplatedTextField storage presence', () => {
  it('offers no source toggle or picker when storage is absent and the value is inline', () => {
    const onChange = vi.fn();
    render(
      <TemplatedTextField
        label="Condition"
        value={{ content: '.x' }}
        storageAbsent
        onChange={onChange}
      />,
    );
    expect(screen.queryByRole('radio', { name: 'Inline text' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Stored template' })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    // The inline editor stays; the value is untouched (no emit on mount).
    expect(screen.getByRole('textbox', { name: 'Condition' })).toHaveValue('.x');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('offers no source toggle or picker when storage is absent and the value is empty', () => {
    render(<TemplatedTextField label="Condition" value={null} storageAbsent onChange={vi.fn()} />);
    expect(screen.queryByRole('radio', { name: 'Stored template' })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Condition' })).toBeInTheDocument();
  });

  it('shows a stored id read-only with an unavailability note, keeping the value, when storage is absent', () => {
    const onChange = vi.fn();
    render(
      <TemplatedTextField
        label="Condition"
        value={{ id: 'welcome', kwargs: { locale: 'en' } }}
        storageAbsent
        onChange={onChange}
      />,
    );
    // No toggle, no picker, and no editable field: the id is a labeled read-only
    // reference, so a reader cannot mistake it for the literal condition text.
    expect(screen.queryByRole('radio', { name: 'Stored template' })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText('Stored template')).toBeInTheDocument();
    expect(screen.getByText('welcome')).toBeInTheDocument();
    // The stored render parameters are shown read-only as text (not muted disabled inputs
    // that read as empty placeholders), so the WHOLE saved value stays legible.
    expect(screen.getByText('Render parameters')).toBeInTheDocument();
    expect(screen.getByText('locale')).toBeInTheDocument();
    expect(screen.getByText('en')).toBeInTheDocument();
    // The value is neither converted nor dropped (no emit on mount).
    expect(screen.getByText(/no storage backend/i)).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows the error of a stored id under its read-only reference when storage is absent', () => {
    render(
      <TemplatedTextField
        label="Condition"
        value={{ id: 'welcome' }}
        storageAbsent
        error="This template is refused."
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText('welcome')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('This template is refused.');
  });

  it('renders a placeholder and no source controls while storage presence is unknown', () => {
    render(
      <TemplatedTextField
        label="Condition"
        value={{ content: '.x' }}
        storagePresenceLoading
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole('radio', { name: 'Inline text' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Stored template' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('keeps the source toggle when storage is present (unchanged behaviour)', () => {
    render(
      <TemplatedTextField
        label="Condition"
        value={{ content: '.x' }}
        templates={[{ id: 'tmpl_a' }]}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Inline text' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Stored template' })).toBeInTheDocument();
  });
});
