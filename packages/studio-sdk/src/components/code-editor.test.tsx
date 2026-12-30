import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it } from 'vitest';

import { CodeEditor, type CodeEditorProps } from './code-editor';
import { Field } from './field';

function Host({
  initial,
  ...props
}: { readonly initial: string } & Partial<CodeEditorProps>): ReactNode {
  const [value, setValue] = useState(initial);
  return (
    <>
      <Field label="Source">
        <CodeEditor {...props} value={value} onChange={setValue} />
      </Field>
      <button type="button">After</button>
    </>
  );
}

function renderEditor(initial: string, props: Partial<CodeEditorProps> = {}) {
  const { container } = render(<Host initial={initial} {...props} />);
  return {
    area: screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Source' }),
    numbers: container.querySelector<HTMLElement>('.tai-code-editor-numbers'),
  };
}

describe('CodeEditor', () => {
  it('numbers every line, and one more as a line is typed', async () => {
    const { area, numbers } = renderEditor('a\nb');
    expect(numbers?.textContent).toBe('1\n2');
    await userEvent.setup().type(area, '{Enter}c');
    expect(area).toHaveValue('a\nb\nc');
    expect(numbers?.textContent).toBe('1\n2\n3');
  });

  it('moves the numbers with the text it scrolls', () => {
    const { area, numbers } = renderEditor('a\nb');
    fireEvent.scroll(area, { target: { scrollTop: 40 } });
    expect(numbers).toHaveStyle({ transform: 'translateY(-40px)' });
  });

  it('shows the language as a caption and describes the field by the keys line', () => {
    const { area } = renderEditor('', { language: 'python' });
    expect(screen.getByText('python')).toBeInTheDocument();
    expect(area).toHaveAccessibleDescription('Tab moves on · Ctrl-] indents (Cmd-] on a Mac)');
  });

  it('Tab moves focus on and leaves the text as it is', async () => {
    const { area } = renderEditor('a');
    const user = userEvent.setup();
    await user.click(area);
    await user.tab();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
    expect(area).toHaveValue('a');
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])(
    'indents and dedents the line of the caret, which stays on its character ($ctrlKey, $metaKey)',
    (modifier) => {
      const { area } = renderEditor('one\ntwo');
      area.setSelectionRange(5, 5);
      fireEvent.keyDown(area, { key: ']', ...modifier });
      expect(area).toHaveValue('one\n    two');
      expect([area.selectionStart, area.selectionEnd]).toEqual([9, 9]);
      fireEvent.keyDown(area, { key: '[', ...modifier });
      expect(area).toHaveValue('one\ntwo');
      expect([area.selectionStart, area.selectionEnd]).toEqual([5, 5]);
    },
  );

  it('indents and dedents every line a selection touches', () => {
    const { area } = renderEditor('one\ntwo\nthree');
    area.setSelectionRange(1, 5);
    fireEvent.keyDown(area, { key: ']', ctrlKey: true });
    expect(area).toHaveValue('    one\n    two\nthree');
    expect([area.selectionStart, area.selectionEnd]).toEqual([5, 13]);
    fireEvent.keyDown(area, { key: '[', ctrlKey: true });
    expect(area).toHaveValue('one\ntwo\nthree');
    expect([area.selectionStart, area.selectionEnd]).toEqual([1, 5]);
  });

  it('indents an empty first line from its start', () => {
    const { area } = renderEditor('\ntwo');
    area.setSelectionRange(0, 0);
    fireEvent.keyDown(area, { key: ']', ctrlKey: true });
    expect(area).toHaveValue('    \ntwo');
    expect(area.selectionStart).toBe(4);
  });

  it.each([
    { text: '  two', caret: 1, left: 'two' },
    { text: '\ttwo', caret: 1, left: 'two' },
    { text: 'two', caret: 2, left: 'two' },
  ])('dedents "$text" by what it has', ({ text, caret, left }) => {
    const { area } = renderEditor(text);
    area.setSelectionRange(caret, caret);
    fireEvent.keyDown(area, { key: '[', ctrlKey: true });
    expect(area).toHaveValue(left);
    expect(area.selectionStart).toBe(text === left ? caret : 0);
  });

  it('leaves a bracket typed with Ctrl and Alt to the field', () => {
    const { area } = renderEditor('a');
    expect(fireEvent.keyDown(area, { key: ']', ctrlKey: true, altKey: true })).toBe(true);
    expect(area).toHaveValue('a');
  });
});
