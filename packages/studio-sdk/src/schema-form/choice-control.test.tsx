import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { FormReadyHost } from '../testing';
import { SchemaForm } from './SchemaForm';
import type { FieldWords, JsonSchema } from './types';
import { validateAgainstSchema } from './validate';

/** Owns the value as a caller does, and mirrors it into an <output> for the assertions. */
function Harness({
  schema,
  initial,
  fieldWording,
}: {
  schema: JsonSchema;
  initial: unknown;
  fieldWording?: Readonly<Record<string, FieldWords>>;
}) {
  const [value, setValue] = useState<unknown>(initial);
  return (
    <>
      <FormReadyHost>
        <SchemaForm schema={schema} value={value} onChange={setValue} fieldWording={fieldWording} />
      </FormReadyHost>
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  );
}

function emitted(): string {
  return screen.getByTestId('value').textContent;
}

describe('SchemaForm — dropdown control', () => {
  it('draws a short `control: dropdown` enum as the Select, chosen by keyboard', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        color: { enum: ['red', 'green', 'blue'], title: 'Color', control: 'dropdown' },
      },
    };
    render(<Harness schema={schema} initial={{}} />);
    const trigger = screen.getByRole('combobox', { name: 'Color' });
    expect(trigger).toHaveTextContent('Select…');
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();

    trigger.focus();
    await user.keyboard('{Enter}');
    expect(screen.getAllByRole('option')).toHaveLength(3);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(emitted()).toBe('{"color":"green"}');
    expect(trigger).toHaveTextContent('green');
  });

  it('draws a one-option dropdown empty until it is chosen', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { color: { enum: ['red'], title: 'Color', control: 'dropdown' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByRole('combobox', { name: 'Color' })).toHaveTextContent('Select…');
  });

  it('keeps the checkbox group for a `control: dropdown` array', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        tags: {
          type: 'array',
          control: 'dropdown',
          items: { type: 'string', enum: ['red', 'green'] },
          title: 'Tags',
        },
      },
    };
    render(<Harness schema={schema} initial={{ tags: [] }} />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});

describe('SchemaForm — radio control', () => {
  it('draws a string choice as radios at any list length', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        size: {
          type: 'string',
          title: 'Size',
          enum: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
          control: 'radio',
        },
      },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getAllByRole('radio')).toHaveLength(8);
    await user.click(screen.getByRole('radio', { name: 'h' }));
    expect(emitted()).toBe('{"size":"h"}');
  });

  it('draws a yes/no field as its two words, neither picked until the person does', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        agree: { type: 'boolean', title: 'Agree', control: 'radio' },
        share: { type: 'boolean', title: 'Share', control: 'radio' },
      },
      required: ['agree'],
    };
    const words = { share: { trueLabel: 'Share it', falseLabel: 'Keep it' } };
    render(<Harness schema={schema} initial={{}} fieldWording={words} />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
    expect(validateAgainstSchema(schema, {})).toHaveProperty('agree');

    const agree = screen.getByRole('group', { name: 'Agree' });
    expect(within(agree).getByRole('radio', { name: 'Yes' })).toBeInTheDocument();
    await user.click(within(agree).getByRole('radio', { name: 'No' }));
    await user.click(screen.getByRole('radio', { name: 'Share it' }));
    expect(emitted()).toBe('{"agree":false,"share":true}');
    expect(screen.getByRole('radio', { name: 'Keep it' })).not.toBeChecked();
  });

  it('keeps the checkbox of a yes/no field that asks for no control', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { agree: { type: 'boolean', title: 'Agree' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByRole('checkbox', { name: 'Agree' })).toBeInTheDocument();
  });
});

/** `count` choices, each named apart from its value. */
function named(count: number): JsonSchema[] {
  return Array.from({ length: count }, (_, i) => ({
    const: `v${String(i)}`,
    title: `Choice ${String(i)}`,
  }));
}

describe('SchemaForm — named choices', () => {
  it.each([
    [5, 'radio'],
    [6, 'combobox'],
  ])('draws %i named choices as a %s', (count, role) => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { size: { type: 'string', title: 'Size', oneOf: named(count) } },
    };
    render(<Harness schema={schema} initial={{ size: 'v1' }} />);
    expect(screen.getAllByRole(role)).toHaveLength(role === 'radio' ? count : 1);
    if (role === 'combobox') expect(screen.getByRole(role)).toHaveTextContent('Choice 1');
    else expect(screen.getByRole(role, { name: 'Choice 1' })).toBeChecked();
  });

  it('draws the names of an array field, and refuses a value the list does not hold', async () => {
    const user = userEvent.setup();
    const items: JsonSchema = {
      type: 'string',
      oneOf: [{ const: 'a', title: 'First', description: 'The one to start with' }, { const: 'b' }],
    };
    const schema: JsonSchema = {
      type: 'object',
      properties: { tags: { type: 'array', title: 'Tags', items } },
    };
    render(<Harness schema={schema} initial={{ tags: [] }} />);
    await user.click(screen.getByRole('checkbox', { name: 'First — The one to start with' }));
    await user.click(screen.getByRole('checkbox', { name: 'b' }));
    expect(emitted()).toBe('{"tags":["a","b"]}');
    expect(validateAgainstSchema(schema, { tags: ['a'] })).toEqual({});
    expect(validateAgainstSchema(schema, { tags: ['First'] })).toHaveProperty('tags');
  });
});
