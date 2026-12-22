/**
 * Typing under a host that hands every change back as a copy: an equal copy leaves each
 * field's own state alone, and a value another owner really changed keeps the rows it
 * still matches. A host showing another record gives the form another `key`.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SchemaForm } from './SchemaForm';
import { besideText, LIST_FORM, MAP_FORM, renderOverJsonText } from './test-json-text-host';

const TEMPLATED_FORM = besideText({
  type: 'object',
  title: 'Body',
  'x-tai42-templated-text': { language: 'jinja' },
  properties: {
    content: { type: 'string' },
    id: { type: 'string' },
    kwargs: { type: 'object' },
  },
});

/** Type `text` into `box` a key at a time, wherever the focus is after each key. */
async function typeInto(box: HTMLElement, text: string): Promise<void> {
  const user = userEvent.setup();
  await user.click(box);
  await user.keyboard(text);
}

describe('SchemaForm — a host that hands back an equal copy', () => {
  it('keeps the text and focus of a list item being typed', async () => {
    const value = renderOverJsonText(LIST_FORM, ['', 'y']);
    const item = screen.getByRole('textbox', { name: /^Item 1/ });
    await typeInto(item, 'abc');
    expect(value()).toEqual(['abc', 'y']);
    expect(item).toHaveFocus();
  });

  it('keeps the text and focus of a map value being typed', async () => {
    const value = renderOverJsonText(MAP_FORM, { k: '' });
    const entry = screen.getByRole('textbox', { name: /^Text/ });
    await typeInto(entry, 'abc');
    expect(value()).toEqual({ k: 'abc' });
    expect(entry).toHaveFocus();
  });

  it('keeps an added map entry until its key is typed', async () => {
    const value = renderOverJsonText(MAP_FORM, { k: 'v' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add entry' }));
    await typeInto(screen.getByRole('textbox', { name: 'Key 2' }), 'nn');
    expect(value()).toEqual({ k: 'v', nn: '' });
  });

  it('keeps the text and focus of a templated text being typed', async () => {
    const value = renderOverJsonText(TEMPLATED_FORM, { content: '' });
    const [content] = screen.getAllByRole('textbox');
    if (content === undefined) throw new Error('the templated text draws no text box');
    await typeInto(content, 'abc');
    expect(value()).toEqual({ content: 'abc' });
    expect(content).toHaveFocus();
  });

  it('keeps half-typed JSON when another field changes', async () => {
    renderOverJsonText(besideText({ type: 'object' }), { a: 1 });
    const buffer = screen.getByRole('textbox', { name: 'f JSON' });
    fireEvent.change(buffer, { target: { value: '{"a": 1, "b"' } });
    await typeInto(screen.getByRole('textbox', { name: 'Other' }), 'x');
    expect(buffer).toHaveValue('{"a": 1, "b"');
  });
});

describe('SchemaForm — another owner changes the value while a person types', () => {
  it('keeps the text and focus of a list item, by its position', async () => {
    const value = renderOverJsonText(LIST_FORM, ['', 'y'], ({ f, ...rest }) => {
      const [first, ...others] = f as string[];
      return { ...rest, f: [first?.toUpperCase(), ...others, 'n'] };
    });
    const item = screen.getByRole('textbox', { name: /^Item 1/ });
    await typeInto(item, 'abc');
    expect(value()).toEqual(['ABC', 'y', 'n', 'n', 'n']);
    expect(item).toHaveFocus();
  });

  it('keeps the text and focus of a map value, by its key', async () => {
    const value = renderOverJsonText(MAP_FORM, { k: '' }, ({ f, ...rest }) => ({
      ...rest,
      f: { z: '1', k: (f as { k: string }).k.toUpperCase() },
    }));
    const entry = screen.getByRole('textbox', { name: /^Text/ });
    await typeInto(entry, 'abc');
    expect(value()).toEqual({ z: '1', k: 'ABC' });
    expect(entry).toHaveFocus();
  });

  it('drops an unnamed map entry once the map really changes', async () => {
    renderOverJsonText(MAP_FORM, { k: 'v' }, ({ f, ...rest }) => ({
      ...rest,
      f: rest.other === undefined ? f : { ...(f as object), z: '1' },
    }));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add entry' }));
    expect(screen.getByRole('textbox', { name: 'Key 2' })).toHaveValue('');
    await typeInto(screen.getByRole('textbox', { name: 'Other' }), 'x');
    expect(screen.getByRole('textbox', { name: 'Key 2' })).toHaveValue('z');
    expect(screen.queryByRole('textbox', { name: 'Key 3' })).toBeNull();
  });
});

describe('SchemaForm — another record with an equal value', () => {
  it('starts with no uncommitted row under another key', async () => {
    const formOf = (record: string) => (
      <SchemaForm
        key={record}
        schema={MAP_FORM}
        value={{ f: { k: 'v' } }}
        onChange={() => undefined}
      />
    );
    const { rerender } = render(formOf('first'));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add entry' }));
    rerender(formOf('first'));
    expect(screen.getByRole('textbox', { name: 'Key 2' })).toHaveValue('');
    rerender(formOf('second'));
    expect(screen.getByRole('textbox', { name: 'Key 1' })).toHaveValue('k');
    expect(screen.queryByRole('textbox', { name: 'Key 2' })).toBeNull();
  });
});
