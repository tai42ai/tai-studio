import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it } from 'vitest';

import { FormReadyHost } from '../testing';
import { checkFormAnswer } from './form-answer-check';
import { SchemaForm } from './SchemaForm';
import type { JsonSchema, SchemaFormErrors } from './types';

const how: JsonSchema = { type: 'string', enum: ['call', 'mail', 'visit'] };
const shape = (title: string, field: string, way: string): JsonSchema => ({
  type: 'object',
  title,
  properties: {
    how,
    [field]: { type: 'string', title: field, visibleWhen: { field: 'how', equals: way } },
  },
  required: [field],
});
const contact: JsonSchema = {
  anyOf: [shape('Call', 'number', 'call'), shape('Mail', 'address', 'mail')],
};
const formOf = (field: JsonSchema): JsonSchema => ({
  type: 'object',
  properties: { contact: field },
  required: ['contact'],
});

/** A host that holds the value as text, so every edit comes back as an equal copy. */
function TextHost({
  opened,
  schema = formOf(contact),
}: {
  readonly opened: unknown;
  readonly schema?: JsonSchema;
}): ReactNode {
  const [text, setText] = useState(() => JSON.stringify(opened));
  const [errors, setErrors] = useState<SchemaFormErrors>({});
  const value: unknown = JSON.parse(text);
  return (
    <>
      <FormReadyHost>
        <SchemaForm
          schema={schema}
          value={value}
          errors={errors}
          onChange={(next) => {
            setText(JSON.stringify(next));
          }}
        />
      </FormReadyHost>
      <button
        type="button"
        onClick={() => {
          setErrors(checkFormAnswer(schema, value).errors);
        }}
      >
        Check
      </button>
      <button
        type="button"
        onClick={() => {
          setText(JSON.stringify({ contact: { how: 'mail' } }));
        }}
      >
        Replace
      </button>
    </>
  );
}

const variant = (): HTMLElement => screen.getByRole('combobox', { name: 'Variant' });

describe('The variant of a union that is drawn', () => {
  it('stays, and is what is checked, where the host hands back an equal copy', async () => {
    const user = userEvent.setup();
    render(<TextHost opened={{ contact: { how: 'call' } }} />);
    expect(variant()).toHaveTextContent('Mail');

    await user.click(screen.getByRole('radio', { name: 'visit' }));
    expect(variant()).toHaveTextContent('Mail');
    await user.click(screen.getByRole('radio', { name: 'mail' }));
    expect(variant()).toHaveTextContent('Mail');
    expect(screen.getByLabelText(/address/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByText('"address" is required')).toBeInTheDocument();
  });

  it.each<[string, JsonSchema, unknown]>([
    ['a map', { type: 'object', additionalProperties: contact }, { home: { how: 'call' } }],
    ['a list', { type: 'array', items: contact }, [{ how: 'call' }]],
  ])('stays, and is what is checked, in %s of an equal copy', async (_place, field, entries) => {
    const user = userEvent.setup();
    render(<TextHost schema={formOf(field)} opened={{ contact: entries }} />);

    await user.click(screen.getByRole('radio', { name: 'mail' }));
    expect(variant()).toHaveTextContent('Mail');
    await user.click(screen.getByRole('button', { name: 'Check' }));

    expect(screen.getByText('"address" is required')).toBeInTheDocument();
  });

  it('stays where the second one was picked by hand', async () => {
    const user = userEvent.setup();
    render(<TextHost opened={{ contact: { how: 'visit' } }} />);
    expect(variant()).toHaveTextContent('Call');

    await user.click(variant());
    await user.click(await screen.findByRole('option', { name: 'Mail' }));
    await user.click(screen.getByRole('radio', { name: 'call' }));
    expect(variant()).toHaveTextContent('Mail');
    await user.click(screen.getByRole('radio', { name: 'mail' }));
    expect(variant()).toHaveTextContent('Mail');

    await user.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByText('"address" is required')).toBeInTheDocument();
  });

  it('is the one another value is in, once someone else sets it', async () => {
    const user = userEvent.setup();
    render(<TextHost opened={{ contact: { how: 'call' } }} />);
    expect(variant()).toHaveTextContent('Mail');

    await user.click(screen.getByRole('button', { name: 'Replace' }));

    expect(variant()).toHaveTextContent('Call');
    await user.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.queryByText(/is required/)).not.toBeInTheDocument();
  });
});
