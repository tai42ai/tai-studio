import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AlertTriangleIcon, XCircleIcon } from '../components/icons';
import { FormReadyHost } from '../testing';
import { type RecordEntryRenderer, RecordEntryRendererContext } from './context';
import { defaultValueForSchema } from './default-value';
import { type CompletionProvider, SchemaForm } from './SchemaForm';
import type { FieldWords, JsonSchema } from './types';
import { validateAgainstSchema } from './validate';

/**
 * A controlled harness: it owns the value the way a real caller (the tools run
 * panel) does, and mirrors it into an <output> so tests can assert the exact
 * emitted JS value after each edit.
 */
function Harness({
  schema,
  initial,
  completionProvider,
  fieldWording,
}: {
  schema: JsonSchema;
  initial: unknown;
  completionProvider?: CompletionProvider;
  fieldWording?: Readonly<Record<string, FieldWords>>;
}) {
  const [value, setValue] = useState<unknown>(initial);
  return (
    <>
      <FormReadyHost>
        <SchemaForm
          schema={schema}
          value={value}
          onChange={setValue}
          completionProvider={completionProvider}
          fieldWording={fieldWording}
        />
      </FormReadyHost>
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  );
}

function emitted(): string {
  return screen.getByTestId('value').textContent;
}

/** The Nth control matching a role/name — used where a record renders one per row. */
function nthByRole(role: string, name: string, index: number): HTMLElement {
  const matches = screen.getAllByRole(role, { name });
  const match = matches[index];
  if (match === undefined)
    throw new Error(`expected a "${name}" ${role} at index ${String(index)}`);
  return match;
}

describe('SchemaForm — primitives', () => {
  it('edits a string and emits the typed string', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: { name: { type: 'string', title: 'Name' } },
      required: ['name'],
    };
    render(<Harness schema={schema} initial={{}} />);
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'ada');
    expect(emitted()).toBe('{"name":"ada"}');
  });

  it('coerces an integer field to a number', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: { age: { type: 'integer', title: 'Age' } },
      required: ['age'],
    };
    render(<Harness schema={schema} initial={{}} />);
    await user.type(screen.getByRole('spinbutton', { name: 'Age' }), '7');
    expect(emitted()).toBe('{"age":7}');
  });

  it('emits a boolean from a checkbox', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: { active: { type: 'boolean', title: 'Active' } },
      required: ['active'],
    };
    render(<Harness schema={schema} initial={{}} />);
    await user.click(screen.getByRole('checkbox', { name: 'Active' }));
    expect(emitted()).toBe('{"active":true}');
  });

  it('renders a const field as a fixed, disabled value', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { kind: { const: 'widget', title: 'Kind' } },
      required: ['kind'],
    };
    render(<Harness schema={schema} initial={defaultValueForSchema(schema)} />);
    const input = screen.getByRole('textbox', { name: 'Kind' });
    expect(input).toHaveValue('widget');
    expect(input).toBeDisabled();
  });

  it('renders every scalar control through the token-styled design-system class', () => {
    // The theming contract: a scalar field is a design-system control, never a bare
    // native element. `.tai-input` / `.tai-select-trigger` are what carry the `--tai-*`
    // background and text tokens, so both themes resolve; a native `<input>` would keep
    // the UA fill and read as a light box under dark text.
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        notes: { type: 'string', title: 'Notes' },
        count: { type: 'integer', title: 'Count' },
        // More than the radio threshold, so it draws as a Select (the control under test).
        size: { enum: ['xs', 's', 'm', 'l', 'xl', 'xxl'], title: 'Size' },
      },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveClass('tai-input');
    expect(screen.getByRole('spinbutton', { name: 'Count' })).toHaveClass('tai-input');
    expect(screen.getByRole('combobox', { name: 'Size' })).toHaveClass('tai-select-trigger');
  });
});

describe('SchemaForm — string formats', () => {
  it('renders a `format: date` string as a native date input and emits the ISO value', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { when: { type: 'string', format: 'date', title: 'When' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    const input = screen.getByLabelText('When');
    expect(input).toHaveAttribute('type', 'date');
    fireEvent.change(input, { target: { value: '2024-05-01' } });
    expect(emitted()).toBe('{"when":"2024-05-01"}');
  });

  it('renders a `format: time` string as a native time input and emits HH:mm', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { at: { type: 'string', format: 'time', title: 'At' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    const input = screen.getByLabelText('At');
    expect(input).toHaveAttribute('type', 'time');
    fireEvent.change(input, { target: { value: '09:30' } });
    expect(emitted()).toBe('{"at":"09:30"}');
  });

  it('keeps the native email and url controls for their formats', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        mail: { type: 'string', format: 'email', title: 'Mail' },
        link: { type: 'string', format: 'uri', title: 'Link' },
      },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByLabelText('Mail')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Link')).toHaveAttribute('type', 'url');
  });

  it('renders an unrecognised `format` as a plain text box', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { id: { type: 'string', format: 'uuid', title: 'Id' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByRole('textbox', { name: 'Id' })).toHaveAttribute('type', 'text');
  });
});

describe('SchemaForm — input mode', () => {
  it('renders `inputMode: email` as a native email control', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { mail: { type: 'string', inputMode: 'email', title: 'Mail' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByLabelText('Mail')).toHaveAttribute('type', 'email');
  });

  it('renders `inputMode: url` as a native url control', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { link: { type: 'string', inputMode: 'url', title: 'Link' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByLabelText('Link')).toHaveAttribute('type', 'url');
  });

  it('renders `inputMode: tel` as a native tel control', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { contact: { type: 'string', inputMode: 'tel', title: 'Contact' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByLabelText('Contact')).toHaveAttribute('type', 'tel');
  });

  it('renders `inputMode: numeric` as a text box with the numeric keyboard hint', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { code: { type: 'string', inputMode: 'numeric', title: 'Code' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    const input = screen.getByLabelText('Code');
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('inputmode', 'numeric');
  });

  it('renders `inputMode: decimal` as a text box with the decimal keyboard hint', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { amount: { type: 'string', inputMode: 'decimal', title: 'Amount' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    const input = screen.getByLabelText('Amount');
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('inputmode', 'decimal');
  });

  it('renders `inputMode: text` as a plain text box with no keyboard hint', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { note: { type: 'string', inputMode: 'text', title: 'Note' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    const input = screen.getByRole('textbox', { name: 'Note' });
    expect(input).toHaveAttribute('type', 'text');
    expect(input).not.toHaveAttribute('inputmode');
  });

  it('lets `inputMode` outrank `format` for the control', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        code: { type: 'string', format: 'email', inputMode: 'numeric', title: 'Code' },
      },
    };
    render(<Harness schema={schema} initial={{}} />);
    const input = screen.getByLabelText('Code');
    // The mode wins: a numeric keyboard on a text box, not the format's email control.
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('inputmode', 'numeric');
  });

  it('reads an unknown `inputMode` value as absent — a plain text box', () => {
    // A value outside the supported set (the typed keyword forbids it, so this
    // models a schema off the wire): the permissive client renders the plain text
    // box — the server ask door is the authority that refuses it.
    const schema = JSON.parse(
      '{"type":"object","properties":{"note":{"type":"string","inputMode":"phone","title":"Note"}}}',
    ) as JsonSchema;
    render(<Harness schema={schema} initial={{}} />);
    const input = screen.getByRole('textbox', { name: 'Note' });
    expect(input).toHaveAttribute('type', 'text');
    expect(input).not.toHaveAttribute('inputmode');
  });

  it('keeps a numeric field value as the typed string (never coerced)', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { code: { type: 'string', inputMode: 'numeric', title: 'Code' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '007' } });
    // The leading zeros survive — a string, never a JSON number.
    expect(emitted()).toBe('{"code":"007"}');
  });
});

describe('SchemaForm — enum', () => {
  it('renders a small enum as selectable radios and emits the real value', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: { color: { enum: ['red', 'green'], title: 'Color' } },
      required: ['color'],
    };
    render(<Harness schema={schema} initial={{}} />);
    await user.click(screen.getByRole('radio', { name: 'green' }));
    expect(emitted()).toBe('{"color":"green"}');
  });

  it('renders a large enum as a Select', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      // More than the radio threshold (5) of options, so the enum draws as a Select.
      type: 'object',
      properties: { size: { enum: ['xs', 's', 'm', 'l', 'xl', 'xxl'], title: 'Size' } },
      required: ['size'],
    };
    render(<Harness schema={schema} initial={{}} />);
    await user.click(screen.getByRole('combobox', { name: 'Size' }));
    await user.click(await screen.findByRole('option', { name: 'l' }));
    expect(emitted()).toBe('{"size":"l"}');
  });

  it('renders an enum at the radio threshold as radios, and above it as a Select', async () => {
    // The documented boundary (5): five options still draw as radios, six as a Select.
    const five: JsonSchema = {
      type: 'object',
      properties: { pick: { enum: ['a', 'b', 'c', 'd', 'e'], title: 'Pick' } },
    };
    const { unmount } = render(<Harness schema={five} initial={{}} />);
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(screen.queryByRole('combobox', { name: 'Pick' })).not.toBeInTheDocument();
    unmount();

    const six: JsonSchema = {
      type: 'object',
      properties: { pick: { enum: ['a', 'b', 'c', 'd', 'e', 'f'], title: 'Pick' } },
    };
    render(<Harness schema={six} initial={{}} />);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Pick' })).toBeInTheDocument();
  });
});

describe('SchemaForm — composite', () => {
  it('resolves a $ref and renders the referenced object', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { address: { $ref: '#/$defs/Address' } },
      $defs: {
        Address: { type: 'object', properties: { street: { type: 'string', title: 'Street' } } },
      },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByRole('textbox', { name: 'Street' })).toBeInTheDocument();
  });

  it('treats a null-union as an optional field that is valid empty', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        nickname: { anyOf: [{ type: 'string' }, { type: 'null' }], title: 'Nickname' },
      },
    };
    render(<Harness schema={schema} initial={defaultValueForSchema(schema)} />);
    expect(screen.getByRole('textbox', { name: 'Nickname' })).toBeInTheDocument();
    // No value seeded for the optional field.
    expect(emitted()).toBe('{}');
  });

  it('edits a nested object', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        user: {
          type: 'object',
          title: 'User',
          properties: { name: { type: 'string', title: 'Full name' } },
          required: ['name'],
        },
      },
      required: ['user'],
    };
    render(<Harness schema={schema} initial={{}} />);
    await user.type(screen.getByRole('textbox', { name: 'Full name' }), 'x');
    expect(emitted()).toBe('{"user":{"name":"x"}}');
  });

  it('adds and removes array items, updating the value array', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: { tags: { type: 'array', items: { type: 'string' }, title: 'Tags' } },
    };
    render(<Harness schema={schema} initial={{}} />);

    await user.click(screen.getByRole('button', { name: 'Add item' }));
    expect(emitted()).toBe('{"tags":[""]}');

    await user.type(screen.getByRole('textbox', { name: 'Item 1' }), 'z');
    expect(emitted()).toBe('{"tags":["z"]}');

    await user.click(screen.getByRole('button', { name: 'Remove Item 1' }));
    expect(emitted()).toBe('{"tags":[]}');
  });
});

describe('SchemaForm — record (additionalProperties map)', () => {
  it("shows the key schema's first example as the placeholder of a key input, none without one", async () => {
    const user = userEvent.setup();
    const map: JsonSchema = { type: 'object', additionalProperties: { type: 'string' } };
    render(
      <Harness
        schema={{
          type: 'object',
          properties: {
            texts: { ...map, title: 'Texts', propertyNames: { examples: ['de', 'fr'] } },
            labels: { ...map, title: 'Labels' },
          },
        }}
        initial={{}}
      />,
    );
    const texts = within(screen.getByRole('group', { name: 'Texts' }));
    const labels = within(screen.getByRole('group', { name: 'Labels' }));
    await user.click(texts.getByRole('button', { name: 'Add entry' }));
    await user.click(labels.getByRole('button', { name: 'Add entry' }));
    expect(texts.getByRole('textbox', { name: 'Key 1' })).toHaveAttribute('placeholder', 'de');
    expect(labels.getByRole('textbox', { name: 'Key 1' })).not.toHaveAttribute('placeholder');
  });

  it("draws a map's own words on its keys and its add button, on that map alone", async () => {
    const user = userEvent.setup();
    const map: JsonSchema = { type: 'object', additionalProperties: { type: 'string' } };
    render(
      <Harness
        schema={{
          type: 'object',
          properties: { texts: { ...map, title: 'Texts' }, labels: { ...map, title: 'Labels' } },
        }}
        initial={{ texts: { en: 'Hi' }, labels: { a: '1' } }}
        fieldWording={{ texts: { keyLabel: 'Language', addEntry: 'Add a language' } }}
      />,
    );
    const texts = within(screen.getByRole('group', { name: 'Texts' }));
    await user.click(texts.getByRole('button', { name: 'Add a language' }));
    expect(texts.getByText('Language is required')).toBeInTheDocument();
    expect(texts.getByText(/^1 entry with a blank language/)).toBeInTheDocument();
    await user.type(nthByRole('textbox', 'Language', 1), 'en');
    expect(texts.getByText('Duplicate language')).toBeInTheDocument();

    const labels = within(screen.getByRole('group', { name: 'Labels' }));
    expect(labels.getByRole('textbox', { name: 'Key 1' })).toBeInTheDocument();
    expect(labels.getByRole('button', { name: 'Add entry' })).toBeInTheDocument();
  });

  const recordSchema: JsonSchema = {
    type: 'object',
    properties: {
      env: { type: 'object', additionalProperties: { type: 'string' }, title: 'Env' },
    },
  };

  it('renders existing map entries as key/value rows', () => {
    render(<Harness schema={recordSchema} initial={{ env: { A: '1' } }} />);
    expect(screen.getByRole('textbox', { name: 'Key 1' })).toHaveValue('A');
    expect(screen.getByRole('textbox', { name: 'Value' })).toHaveValue('1');
  });

  it('propagates a value edit into the map', async () => {
    const user = userEvent.setup();
    render(<Harness schema={recordSchema} initial={{ env: { A: '1' } }} />);
    const value = screen.getByRole('textbox', { name: 'Value' });
    await user.clear(value);
    await user.type(value, '2');
    expect(emitted()).toBe('{"env":{"A":"2"}}');
  });

  it('propagates a key rename into the map', async () => {
    const user = userEvent.setup();
    render(<Harness schema={recordSchema} initial={{ env: { A: '1' } }} />);
    const key = screen.getByRole('textbox', { name: 'Key 1' });
    await user.clear(key);
    await user.type(key, 'HOST');
    expect(emitted()).toBe('{"env":{"HOST":"1"}}');
  });

  it('adds a blank entry, then fills it into the map', async () => {
    const user = userEvent.setup();
    render(<Harness schema={recordSchema} initial={{ env: { A: '1' } }} />);
    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    // A blank key is withheld from the emitted map (surfaced, never silently kept).
    expect(emitted()).toBe('{"env":{"A":"1"}}');
    await user.type(screen.getByRole('textbox', { name: 'Key 2' }), 'B');
    await user.type(nthByRole('textbox', 'Value', 1), '2');
    expect(emitted()).toBe('{"env":{"A":"1","B":"2"}}');
  });

  it('removes an entry from the map', async () => {
    const user = userEvent.setup();
    render(<Harness schema={recordSchema} initial={{ env: { A: '1', B: '2' } }} />);
    await user.click(screen.getByRole('button', { name: 'Remove entry 1' }));
    expect(emitted()).toBe('{"env":{"B":"2"}}');
  });

  it('surfaces a blank key and does not emit it', async () => {
    const user = userEvent.setup();
    render(<Harness schema={recordSchema} initial={{ env: { A: '1' } }} />);
    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    await user.type(nthByRole('textbox', 'Value', 1), 'orphan');
    expect(screen.getByText('Key is required')).toBeInTheDocument();
    expect(emitted()).toBe('{"env":{"A":"1"}}');
  });

  it('surfaces a duplicate key and does not clobber the first entry', async () => {
    const user = userEvent.setup();
    render(<Harness schema={recordSchema} initial={{ env: { A: '1' } }} />);
    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    await user.type(screen.getByRole('textbox', { name: 'Key 2' }), 'A');
    await user.type(nthByRole('textbox', 'Value', 1), '2');
    expect(screen.getByText('Duplicate key')).toBeInTheDocument();
    // The first entry keeps its value; the duplicate is withheld, not merged over it.
    expect(emitted()).toBe('{"env":{"A":"1"}}');
  });

  it('tells a host-supplied renderer the map and the key of an entry whose key holds a dot, and a duplicate', async () => {
    const user = userEvent.setup();
    const renderer: RecordEntryRenderer = ({ mapPath, keyName, duplicateKey }) => (
      <span data-testid="entry">{JSON.stringify([mapPath, keyName, duplicateKey])}</span>
    );
    render(
      <RecordEntryRendererContext.Provider value={renderer}>
        <Harness schema={recordSchema} initial={{ env: { 'a.b': 'x' } }} />
      </RecordEntryRendererContext.Provider>,
    );
    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    await user.type(screen.getByRole('textbox', { name: 'Key 2' }), 'a.b');
    expect(screen.getAllByTestId('entry').map((entry) => entry.textContent)).toEqual([
      '["env","a.b",false]',
      '["env","a.b",true]',
    ]);
  });

  it('mounts a host-supplied value renderer in the entry slot', () => {
    const renderer: RecordEntryRenderer = (entry) => (
      <span data-testid="adornment">{`secret:${entry.keyName}`}</span>
    );
    render(
      <RecordEntryRendererContext.Provider value={renderer}>
        <FormReadyHost>
          <SchemaForm schema={recordSchema} value={{ env: { TOKEN: 'x' } }} onChange={vi.fn()} />
        </FormReadyHost>
      </RecordEntryRendererContext.Provider>,
    );
    // The injected renderer replaces the default value editor for the entry.
    expect(screen.getByTestId('adornment')).toHaveTextContent('secret:TOKEN');
    expect(screen.queryByRole('textbox', { name: 'Value' })).not.toBeInTheDocument();
  });
});

describe('SchemaForm — unions', () => {
  const petSchema: JsonSchema = {
    $defs: {
      Cat: {
        type: 'object',
        title: 'Cat',
        properties: { kind: { const: 'cat' }, meow: { type: 'boolean', title: 'meow' } },
        required: ['kind', 'meow'],
      },
      Dog: {
        type: 'object',
        title: 'Dog',
        properties: { kind: { const: 'dog' }, bark: { type: 'boolean', title: 'bark' } },
        required: ['kind', 'bark'],
      },
    },
    discriminator: { propertyName: 'kind' },
    oneOf: [{ $ref: '#/$defs/Cat' }, { $ref: '#/$defs/Dog' }],
  };

  it('switches a discriminated union sub-form and the value shape', async () => {
    const user = userEvent.setup();
    render(<Harness schema={petSchema} initial={undefined} />);

    // The picker is named after the discriminator property, title-cased.
    await user.click(screen.getByRole('combobox', { name: 'Kind' }));
    await user.click(await screen.findByRole('option', { name: 'dog' }));

    // The seed is a full skeleton: the required boolean is minted, not absent.
    expect(emitted()).toBe('{"kind":"dog","bark":false}');
    expect(screen.getByRole('checkbox', { name: 'bark *' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'meow *' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'bark *' }));
    expect(emitted()).toBe('{"kind":"dog","bark":true}');
  });

  it('offers a best-effort variant selector for a plain (non-discriminated) union', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      anyOf: [
        {
          type: 'object',
          title: 'A',
          properties: { a: { type: 'string', default: 'x', title: 'a' } },
          required: ['a'],
        },
        {
          type: 'object',
          title: 'B',
          properties: { b: { type: 'string', default: 'y', title: 'b' } },
          required: ['b'],
        },
      ],
    };
    render(<Harness schema={schema} initial={undefined} />);

    await user.click(screen.getByRole('combobox', { name: 'Variant' }));
    await user.click(await screen.findByRole('option', { name: 'B' }));

    expect(emitted()).toBe('{"b":"y"}');
    expect(screen.getByRole('textbox', { name: 'b *' })).toHaveValue('y');
  });
});

describe('SchemaForm — scalar unions', () => {
  // A non-discriminated `Union[str, int]` as Pydantic emits it.
  const scalarUnion: JsonSchema = { anyOf: [{ type: 'string' }, { type: 'integer' }] };

  it('validates a held string value without a "no matching variant" error', () => {
    expect(validateAgainstSchema(scalarUnion, 'hello')).toEqual({});
    expect(validateAgainstSchema(scalarUnion, 7)).toEqual({});
  });

  it('keeps the string variant active while a string value is held', () => {
    render(<Harness schema={scalarUnion} initial="hello" />);
    // The string variant renders its text input seeded with the held value —
    // the picker does not snap back to the empty placeholder.
    expect(screen.getByRole('textbox')).toHaveValue('hello');
    expect(emitted()).toBe('"hello"');
  });

  it('seeds a concrete 0 and renders the numeric input when the integer variant is picked', async () => {
    const user = userEvent.setup();
    render(<Harness schema={scalarUnion} initial={undefined} />);

    await user.click(screen.getByRole('combobox', { name: 'Variant' }));
    await user.click(await screen.findByRole('option', { name: 'Whole number' }));

    expect(emitted()).toBe('0');
    expect(screen.getByRole('spinbutton')).toHaveValue(0);
  });
});

describe('SchemaForm — union variant switching and cues', () => {
  // A synthetic discriminated union whose variants SHARE fields — the shape any
  // tagged union takes. Alpha and Beta share `endpoint`; each carries fields of
  // its own; Alpha mixes required (string, array) and optional (integer, string)
  // members so the skeleton and the cues are both observable.
  const modeSchema: JsonSchema = {
    $defs: {
      Alpha: {
        type: 'object',
        title: 'Alpha',
        properties: {
          mode: { const: 'alpha' },
          endpoint: { type: 'string', title: 'endpoint' },
          headers: { type: 'array', items: { type: 'string' }, title: 'headers' },
          retries: { type: 'integer', title: 'retries' },
          note: { type: 'string', title: 'note' },
        },
        required: ['mode', 'endpoint', 'headers'],
      },
      Beta: {
        type: 'object',
        title: 'Beta',
        properties: {
          mode: { const: 'beta' },
          endpoint: { type: 'string', title: 'endpoint' },
          channel: { type: 'string', title: 'channel' },
        },
        required: ['mode', 'endpoint', 'channel'],
      },
    },
    discriminator: { propertyName: 'mode' },
    oneOf: [{ $ref: '#/$defs/Alpha' }, { $ref: '#/$defs/Beta' }],
  };

  it('preserves the fields both variants share across a switch, both ways', async () => {
    const user = userEvent.setup();
    render(<Harness schema={modeSchema} initial={undefined} />);

    await user.click(screen.getByRole('combobox', { name: 'Mode' }));
    await user.click(await screen.findByRole('option', { name: 'alpha' }));
    await user.type(screen.getByRole('textbox', { name: 'endpoint *' }), 'svc-1');

    // Alpha → Beta: the typed `endpoint` survives; Alpha-only `headers` is
    // dropped; Beta's own required `channel` is minted; the tag is Beta's.
    await user.click(screen.getByRole('combobox', { name: 'Mode' }));
    await user.click(await screen.findByRole('option', { name: 'beta' }));
    expect(emitted()).toBe('{"mode":"beta","endpoint":"svc-1","channel":""}');
    expect(screen.getByRole('textbox', { name: 'endpoint *' })).toHaveValue('svc-1');

    // Beta → Alpha: `endpoint` survives again; `channel` is dropped; Alpha's
    // required `headers` reseeds.
    await user.click(screen.getByRole('combobox', { name: 'Mode' }));
    await user.click(await screen.findByRole('option', { name: 'alpha' }));
    expect(emitted()).toBe('{"mode":"alpha","endpoint":"svc-1","headers":[]}');
  });

  it('seeds a self-consistent skeleton that validates against the chosen variant', async () => {
    const user = userEvent.setup();
    render(<Harness schema={modeSchema} initial={undefined} />);

    await user.click(screen.getByRole('combobox', { name: 'Mode' }));
    await user.click(await screen.findByRole('option', { name: 'alpha' }));

    // Required string AND required array both mint their empty value (optional
    // fields stay absent) — the seed is already valid against its own face.
    expect(emitted()).toBe('{"mode":"alpha","endpoint":"","headers":[]}');
    expect(validateAgainstSchema(modeSchema, JSON.parse(emitted()))).toEqual({});
  });

  it('labels the picker from the discriminator: schema title first, else the title-cased name', async () => {
    // Title-cased property name (covered above as "Mode"); snake_case splits.
    const snake: JsonSchema = {
      discriminator: { propertyName: 'content_type' },
      oneOf: [
        {
          type: 'object',
          title: 'Plain',
          properties: { content_type: { const: 'plain' } },
          required: ['content_type'],
        },
        {
          type: 'object',
          title: 'Rich',
          properties: { content_type: { const: 'rich' } },
          required: ['content_type'],
        },
      ],
    };
    const { unmount } = render(<Harness schema={snake} initial={undefined} />);
    expect(screen.getByRole('combobox', { name: 'Content Type' })).toBeInTheDocument();
    unmount();

    // A schema `title` on the discriminator property wins over the cased name.
    const titled: JsonSchema = {
      discriminator: { propertyName: 'mode' },
      oneOf: [
        {
          type: 'object',
          title: 'Push',
          properties: { mode: { const: 'push', title: 'Delivery Mode' } },
          required: ['mode'],
        },
        {
          type: 'object',
          title: 'Pull',
          properties: { mode: { const: 'pull', title: 'Delivery Mode' } },
          required: ['mode'],
        },
      ],
    };
    render(<Harness schema={titled} initial={undefined} />);
    expect(screen.getByRole('combobox', { name: 'Delivery Mode' })).toBeInTheDocument();
    // The generic fallback stays pinned by the non-discriminated union tests.
  });

  it("marks the active variant's required fields and leaves its optional fields bare", async () => {
    const user = userEvent.setup();
    render(<Harness schema={modeSchema} initial={undefined} />);

    await user.click(screen.getByRole('combobox', { name: 'Mode' }));
    await user.click(await screen.findByRole('option', { name: 'alpha' }));

    expect(screen.getByRole('textbox', { name: 'endpoint *' })).toBeInTheDocument();
    expect(screen.getByText('headers *')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'retries' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'note' })).toBeInTheDocument();
  });

  it('suppresses the synthetic root heading but keeps a nested union heading', () => {
    const { unmount } = render(<Harness schema={modeSchema} initial={undefined} />);
    // At the root the host already labels the surface — no synthetic "Value".
    expect(screen.queryByText('Value')).not.toBeInTheDocument();
    unmount();

    // Nested below the root, the union keeps its heading — there it is the only
    // thing naming the group. (Inline variants: a $ref union would resolve
    // against THIS root, not the fixture's.)
    const nested: JsonSchema = {
      type: 'object',
      properties: {
        choice: {
          anyOf: [
            { type: 'object', title: 'A', properties: { a: { type: 'string' } }, required: ['a'] },
            { type: 'object', title: 'B', properties: { b: { type: 'string' } }, required: ['b'] },
          ],
        },
      },
      required: ['choice'],
    };
    render(<Harness schema={nested} initial={undefined} />);
    expect(screen.getByRole('group', { name: 'choice' })).toBeInTheDocument();
  });
});

describe('SchemaForm — completion provider', () => {
  const nameSchema: JsonSchema = {
    type: 'object',
    properties: { name: { type: 'string', title: 'Name' } },
    required: ['name'],
  };

  it('routes a string field through CompletionInput when a provider is supplied', async () => {
    const user = userEvent.setup();
    const completionProvider = vi.fn((_argName: string, partial: string) =>
      Promise.resolve([`${partial}-one`, `${partial}-two`]),
    );
    render(<Harness schema={nameSchema} initial={{}} completionProvider={completionProvider} />);

    const input = screen.getByRole('combobox', { name: 'Name' });
    await user.type(input, 'a');

    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['a-one', 'a-two']);
    expect(completionProvider).toHaveBeenCalledWith('name', 'a');

    await user.click(screen.getByRole('option', { name: 'a-two' }));
    expect(emitted()).toBe('{"name":"a-two"}');
  });

  it('renders a plain text input (no combobox) when no provider is supplied', () => {
    render(<Harness schema={nameSchema} initial={{}} />);
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('surfaces a completion-fetch failure instead of swallowing it', async () => {
    const user = userEvent.setup();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const completionProvider = vi.fn(() => Promise.reject(new Error('completions boom')));
    render(<Harness schema={nameSchema} initial={{}} completionProvider={completionProvider} />);

    await user.type(screen.getByRole('combobox', { name: 'Name' }), 'a');

    await waitFor(() => {
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('completion fetch failed for field "name"'),
        expect.any(Error),
      );
    });
    // No suggestions surface from a failed fetch.
    expect(screen.queryByRole('option')).not.toBeInTheDocument();

    // And the human is told, not just the console: the reason the suggestions
    // vanished reaches the surface as a hint under the field. It is a
    // DEGRADATION, not a rejected value, so it wears the hint style and the
    // warning mark rather than the field-error one.
    const notice = await screen.findByText(/Suggestions are unavailable: completions boom/);
    expect(notice).toHaveClass('tai-field-hint');
    expect(notice.querySelector('svg')).toHaveClass('tai-icon');
    expect(screen.getByRole('combobox', { name: 'Name' })).toBeInTheDocument();
    consoleError.mockRestore();
  });

  it('drops the completion failure notice as soon as the human types again', async () => {
    const user = userEvent.setup();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail = true;
    const completionProvider = vi.fn(() =>
      fail ? Promise.reject(new Error('completions boom')) : Promise.resolve(['ok']),
    );
    render(<Harness schema={nameSchema} initial={{}} completionProvider={completionProvider} />);

    const input = screen.getByRole('combobox', { name: 'Name' });
    await user.type(input, 'a');
    await screen.findByText(/Suggestions are unavailable/);

    // The next keystroke starts a fresh fetch, so the previous failure has
    // stopped being true about the suggestions on screen.
    fail = false;
    await user.type(input, 'b');
    await waitFor(() => {
      expect(screen.queryByText(/Suggestions are unavailable/)).not.toBeInTheDocument();
    });
    consoleError.mockRestore();
  });

  it('does not re-fetch completions when an unrelated field re-renders', async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    const completionProvider = vi.fn((_argName: string, partial: string) => {
      calls.push(partial);
      return Promise.resolve([`${partial}-x`]);
    });
    const twoFieldSchema: JsonSchema = {
      type: 'object',
      properties: {
        name: { type: 'string', title: 'Name' },
        count: { type: 'integer', title: 'Count' },
      },
    };
    render(
      <Harness schema={twoFieldSchema} initial={{}} completionProvider={completionProvider} />,
    );

    await user.type(screen.getByRole('combobox', { name: 'Name' }), 'a');
    await screen.findByRole('option', { name: 'a-x' });
    expect(calls.filter((partial) => partial === 'a')).toHaveLength(1);

    // Editing an unrelated field re-renders the whole form. The name field's
    // value is unchanged, so the memoised bridge must NOT trigger a fresh fetch.
    await user.type(screen.getByRole('spinbutton', { name: 'Count' }), '3');

    expect(calls.filter((partial) => partial === 'a')).toHaveLength(1);
  });
});

describe('SchemaForm — media upload', () => {
  const avatarSchema: JsonSchema = {
    type: 'object',
    properties: {
      avatar: { type: 'string', title: 'Avatar', format: 'data-url', contentMediaType: 'image/*' },
    },
    required: ['avatar'],
  };

  const pdfSchema: JsonSchema = {
    type: 'object',
    properties: {
      doc: {
        type: 'string',
        title: 'Doc',
        contentEncoding: 'base64',
        contentMediaType: 'application/pdf',
      },
    },
    required: ['doc'],
  };

  it('renders an upload control for an image field and emits a data-url with a preview', async () => {
    const user = userEvent.setup();
    render(<Harness schema={avatarSchema} initial={{}} />);

    const input = screen.getByLabelText('Avatar');
    expect(input).toHaveAttribute('type', 'file');

    await user.upload(input, new File(['hello'], 'a.png', { type: 'image/png' }));

    await waitFor(() => {
      expect(emitted()).toBe('{"avatar":"data:image/png;base64,aGVsbG8="}');
    });
    // An image type previews as a thumbnail sourced from the data-url.
    expect(screen.getByRole('img', { name: 'a.png' })).toHaveAttribute(
      'src',
      'data:image/png;base64,aGVsbG8=',
    );
  });

  it('emits a bare base64 body (no data: prefix) for a contentEncoding:base64 field', async () => {
    const user = userEvent.setup();
    render(<Harness schema={pdfSchema} initial={{}} />);

    await user.upload(
      screen.getByLabelText('Doc'),
      new File(['hello'], 'a.pdf', { type: 'application/pdf' }),
    );

    await waitFor(() => {
      expect(emitted()).toBe('{"doc":"aGVsbG8="}');
    });
    // A non-image type shows a filename chip, not a thumbnail.
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('a.pdf')).toBeInTheDocument();
  });

  it('keeps a plain (unannotated) string field as a text input — no upload control', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { name: { type: 'string', title: 'Name' } },
    };
    const { container } = render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument();
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });

  it('renders the upload control for an OPTIONAL media field (annotations on the null-union wrapper)', async () => {
    const user = userEvent.setup();
    // Pydantic places media keywords on the OUTER anyOf wrapper of an optional
    // (`str | None`) field, not the inner string member.
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        avatar: {
          anyOf: [{ type: 'string' }, { type: 'null' }],
          title: 'Avatar',
          format: 'data-url',
          contentMediaType: 'image/*',
        },
      },
    };
    render(<Harness schema={schema} initial={{}} />);

    const input = screen.getByLabelText('Avatar');
    expect(input).toHaveAttribute('type', 'file');

    await user.upload(input, new File(['hello'], 'a.png', { type: 'image/png' }));
    await waitFor(() => {
      expect(emitted()).toBe('{"avatar":"data:image/png;base64,aGVsbG8="}');
    });
  });

  it('rejects an over-cap file loudly and never truncates the value', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        avatar: {
          type: 'string',
          title: 'Avatar',
          format: 'data-url',
          contentMediaType: 'image/*',
          contentMaxBytes: 4,
        },
      },
      required: ['avatar'],
    };
    render(<Harness schema={schema} initial={{}} />);

    await user.upload(
      screen.getByLabelText('Avatar'),
      new File(['hello world'], 'big.png', { type: 'image/png' }),
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/over the/i);
    });
    // Nothing was accepted — the value stays empty, never a truncated blob.
    expect(emitted()).toBe('{}');
  });

  it('enforces the maxUploadBytes prop as the default cap when the schema declares none', async () => {
    const user = userEvent.setup();
    // `avatarSchema` carries no `contentMaxBytes`, so the component-level prop cap
    // (drilled through context) is the limit an over-cap file must trip.
    function CapHarness() {
      const [value, setValue] = useState<unknown>({});
      return (
        <>
          <FormReadyHost>
            <SchemaForm
              schema={avatarSchema}
              value={value}
              onChange={setValue}
              maxUploadBytes={4}
            />
          </FormReadyHost>
          <output data-testid="value">{JSON.stringify(value)}</output>
        </>
      );
    }
    render(<CapHarness />);

    await user.upload(
      screen.getByLabelText('Avatar'),
      new File(['hello world'], 'big.png', { type: 'image/png' }),
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/over the/i);
    });
    expect(screen.getByTestId('value')).toHaveTextContent('{}');
  });

  const cappedAvatarSchema: JsonSchema = {
    type: 'object',
    properties: {
      avatar: {
        type: 'string',
        title: 'Avatar',
        format: 'data-url',
        contentMediaType: 'image/*',
        contentMaxBytes: 4,
      },
    },
    required: ['avatar'],
  };

  it('rejects an over-cap PASTED value loudly and never accepts it', async () => {
    const user = userEvent.setup();
    render(<Harness schema={cappedAvatarSchema} initial={{}} />);

    const paste = screen.getByLabelText('Or paste a value');
    await user.click(paste);
    // "aGVsbG8gd29ybGQ=" decodes to 11 bytes, over the 4-byte cap.
    await user.paste('aGVsbG8gd29ybGQ=');

    expect(screen.getByRole('alert')).toHaveTextContent(/over the/i);
    // Nothing accepted — the value stays empty, never a truncated blob.
    expect(emitted()).toBe('{}');
  });

  it('accepts an under-cap PASTED value', async () => {
    const user = userEvent.setup();
    render(<Harness schema={cappedAvatarSchema} initial={{}} />);

    const paste = screen.getByLabelText('Or paste a value');
    await user.click(paste);
    // "aGk=" decodes to 2 bytes, under the 4-byte cap.
    await user.paste('aGk=');

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(emitted()).toBe('{"avatar":"aGk="}');
  });

  it('paste path: the field contentMaxBytes overrides a larger maxUploadBytes prop', async () => {
    const user = userEvent.setup();
    // Field cap 4, generous prop cap 1000 → the 11-byte paste must trip the FIELD cap.
    function CapHarness() {
      const [value, setValue] = useState<unknown>({});
      return (
        <>
          <FormReadyHost>
            <SchemaForm
              schema={cappedAvatarSchema}
              value={value}
              onChange={setValue}
              maxUploadBytes={1000}
            />
          </FormReadyHost>
          <output data-testid="value">{JSON.stringify(value)}</output>
        </>
      );
    }
    render(<CapHarness />);

    const paste = screen.getByLabelText('Or paste a value');
    await user.click(paste);
    await user.paste('aGVsbG8gd29ybGQ=');

    expect(screen.getByRole('alert')).toHaveTextContent(/over the/i);
    expect(screen.getByTestId('value')).toHaveTextContent('{}');
  });

  it('paste path: the maxUploadBytes prop overrides the default when the schema pins no cap', async () => {
    const user = userEvent.setup();
    // `avatarSchema` carries no `contentMaxBytes`; the prop cap of 4 is the limit.
    function CapHarness() {
      const [value, setValue] = useState<unknown>({});
      return (
        <>
          <FormReadyHost>
            <SchemaForm
              schema={avatarSchema}
              value={value}
              onChange={setValue}
              maxUploadBytes={4}
            />
          </FormReadyHost>
          <output data-testid="value">{JSON.stringify(value)}</output>
        </>
      );
    }
    render(<CapHarness />);

    const paste = screen.getByLabelText('Or paste a value');
    await user.click(paste);
    await user.paste('aGVsbG8gd29ybGQ=');

    expect(screen.getByRole('alert')).toHaveTextContent(/over the/i);
    expect(screen.getByTestId('value')).toHaveTextContent('{}');
  });

  it('rejects a MIME-mismatched file loudly', async () => {
    // `applyAccept: false` bypasses the browser accept filter so the component's
    // own MIME check is what rejects the file.
    const user = userEvent.setup({ applyAccept: false });
    render(<Harness schema={avatarSchema} initial={{}} />);

    await user.upload(
      screen.getByLabelText('Avatar'),
      new File(['hello'], 'note.txt', { type: 'text/plain' }),
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/does not match/i);
    });
    expect(emitted()).toBe('{}');
  });

  it('renders the uploaded filename as escaped text, never as HTML', async () => {
    const user = userEvent.setup();
    const payload = '<img src=x onerror=alert(1)>.pdf';
    const { container } = render(<Harness schema={pdfSchema} initial={{}} />);

    await user.upload(
      screen.getByLabelText('Doc'),
      new File(['hello'], payload, { type: 'application/pdf' }),
    );

    await waitFor(() => {
      expect(screen.getByText(payload)).toBeInTheDocument();
    });
    // The filename is a text node — no element was ever created from it.
    expect(container.querySelector('img')).toBeNull();
  });

  it('drops a stale attachment chip when the field value is reset externally', async () => {
    const user = userEvent.setup();
    function ResetHarness() {
      const [value, setValue] = useState<unknown>({});
      return (
        <>
          <FormReadyHost>
            <SchemaForm schema={avatarSchema} value={value} onChange={setValue} />
          </FormReadyHost>
          <button
            type="button"
            onClick={() => {
              setValue({});
            }}
          >
            Reset
          </button>
          <output data-testid="value">{JSON.stringify(value)}</output>
        </>
      );
    }
    render(<ResetHarness />);

    await user.upload(
      screen.getByLabelText('Avatar'),
      new File(['hello'], 'a.png', { type: 'image/png' }),
    );
    await waitFor(() => {
      expect(screen.getByRole('img', { name: 'a.png' })).toBeInTheDocument();
    });

    // The parent resets the field value out-of-band; the stale chip/thumbnail must go.
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.queryByRole('img', { name: 'a.png' })).not.toBeInTheDocument();
    expect(screen.getByTestId('value')).toHaveTextContent('{}');
  });

  it('round-trips the produced value through a SchemaForm submit', async () => {
    const user = userEvent.setup();
    function SubmitHarness() {
      const [value, setValue] = useState<unknown>({});
      const [submitted, setSubmitted] = useState<string | undefined>(undefined);
      return (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setSubmitted(JSON.stringify(value));
          }}
        >
          <FormReadyHost>
            <SchemaForm schema={avatarSchema} value={value} onChange={setValue} />
          </FormReadyHost>
          <button type="submit">Run</button>
          <output data-testid="submitted">{submitted}</output>
        </form>
      );
    }
    render(<SubmitHarness />);

    await user.upload(
      screen.getByLabelText('Avatar'),
      new File(['hello'], 'a.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Run' }));

    expect(screen.getByTestId('submitted')).toHaveTextContent(
      '{"avatar":"data:image/png;base64,aGVsbG8="}',
    );
  });
});

describe('SchemaForm — safety', () => {
  it('renders a JSON editor for a shapeless construct without dropping the field', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { anything: { title: 'anything' } },
      required: ['anything'],
    };
    render(<Harness schema={schema} initial={{}} />);
    // The field is EDITABLE, not a dead badge: a free-form JSON textarea stands in.
    expect(screen.getByRole('textbox', { name: 'anything JSON' })).toBeInTheDocument();
    expect(screen.getByText(/free-form JSON — this field has no structured schema/)).toHaveClass(
      'tai-field-hint',
    );
    expect(screen.queryByText('Unsupported')).toBeNull();
  });

  it('seeds the JSON editor with the current value and commits a parsed edit', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { config: { type: 'object', title: 'Config' } },
      required: ['config'],
    };
    render(<Harness schema={schema} initial={{ config: { a: 1 } }} />);

    // Seeded, pretty-printed, from the current value.
    const editor = screen.getByRole('textbox', { name: 'Config JSON' });
    expect(editor).toHaveValue(JSON.stringify({ a: 1 }, null, 2));

    // A valid edit commits the PARSED object through the normal onChange path.
    fireEvent.change(editor, { target: { value: '{ "b": 2 }' } });
    expect(emitted()).toBe(JSON.stringify({ config: { b: 2 } }));
  });

  it('shows an inline error and does NOT commit an unparseable buffer', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { config: { type: 'object', title: 'Config' } },
      required: ['config'],
    };
    render(<Harness schema={schema} initial={{ config: { keep: true } }} />);
    const editor = screen.getByRole('textbox', { name: 'Config JSON' });

    fireEvent.change(editor, { target: { value: '{ not json' } });
    // Loud inline error…
    expect(screen.getByRole('alert')).toHaveTextContent(/Invalid JSON/);
    // …and the last committed value stands — the broken buffer never wrote through.
    expect(emitted()).toBe(JSON.stringify({ config: { keep: true } }));
    // The invalid text is still in the box for the user to fix.
    expect(editor).toHaveValue('{ not json');
  });

  it('rejects a well-formed value of the wrong container without committing', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { config: { type: 'object', title: 'Config' } },
      required: ['config'],
    };
    render(<Harness schema={schema} initial={{ config: {} }} />);
    const editor = screen.getByRole('textbox', { name: 'Config JSON' });

    // Parses, but a JSON object was required — flagged, not committed.
    fireEvent.change(editor, { target: { value: '[1, 2, 3]' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/Must be a JSON object/);
    expect(emitted()).toBe(JSON.stringify({ config: {} }));
  });

  it('edits a bare (items-less) array as JSON and commits a parsed array', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { tags: { type: 'array', title: 'Tags' } },
      required: ['tags'],
    };
    render(<Harness schema={schema} initial={{ tags: ['a'] }} />);
    const editor = screen.getByRole('textbox', { name: 'Tags JSON' });
    expect(editor).toHaveValue(JSON.stringify(['a'], null, 2));
    expect(screen.getByText(/free-form JSON array/)).toBeInTheDocument();

    fireEvent.change(editor, { target: { value: '["x", "y"]' } });
    expect(emitted()).toBe(JSON.stringify({ tags: ['x', 'y'] }));
    // A non-array is rejected and not committed.
    fireEvent.change(editor, { target: { value: '{"not": "an array"}' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/Must be a JSON array/);
    expect(emitted()).toBe(JSON.stringify({ tags: ['x', 'y'] }));
  });

  it('reseeds the JSON editor when the parent swaps in a different value', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { config: { type: 'object', title: 'Config' } },
      required: ['config'],
    };
    function ResetHarness() {
      const [value, setValue] = useState<unknown>({ config: { a: 1 } });
      return (
        <>
          <FormReadyHost>
            <SchemaForm schema={schema} value={value} onChange={setValue} />
          </FormReadyHost>
          <button
            type="button"
            onClick={() => {
              setValue({ config: { swapped: true } });
            }}
          >
            swap
          </button>
        </>
      );
    }
    render(<ResetHarness />);
    const editor = screen.getByRole('textbox', { name: 'Config JSON' });
    expect(editor).toHaveValue(JSON.stringify({ a: 1 }, null, 2));

    // A value that did not come from this field's own commit resyncs the buffer.
    fireEvent.click(screen.getByRole('button', { name: 'swap' }));
    expect(editor).toHaveValue(JSON.stringify({ swapped: true }, null, 2));
  });

  it('does NOT clobber the buffer when the parent merely echoes or re-renders', () => {
    // The other direction of the resync guard: our own commit echoing back keeps
    // the typed text (no reformat to pretty-print), and an unrelated sibling
    // commit re-rendering the form keeps an in-progress INVALID buffer + error.
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        config: { type: 'object', title: 'Config' },
        name: { type: 'string', title: 'Name' },
      },
      required: ['config', 'name'],
    };
    render(<Harness schema={schema} initial={{ config: { a: 1 } }} />);
    const editor = screen.getByRole('textbox', { name: 'Config JSON' });

    // Own commit echo: compact typed text survives, not the pretty-print reseed.
    fireEvent.change(editor, { target: { value: '{"b":2}' } });
    expect(emitted()).toBe(JSON.stringify({ config: { b: 2 } }));
    expect(editor).toHaveValue('{"b":2}');

    // In-progress invalid buffer survives a sibling field's commit re-render.
    fireEvent.change(editor, { target: { value: '{ not json' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'ada' },
    });
    expect(emitted()).toBe(JSON.stringify({ config: { b: 2 }, name: 'ada' }));
    expect(editor).toHaveValue('{ not json');
    expect(screen.getByRole('alert')).toHaveTextContent(/Invalid JSON/);
  });

  it('an any-typed JSON field commits bare scalars and null', () => {
    // An open schema permits every JSON value — scalars and null included.
    const schema: JsonSchema = {
      type: 'object',
      properties: { anything: { title: 'anything' } },
      required: ['anything'],
    };
    render(<Harness schema={schema} initial={{ anything: { seed: 1 } }} />);
    const editor = screen.getByRole('textbox', { name: 'anything JSON' });

    fireEvent.change(editor, { target: { value: '42' } });
    expect(emitted()).toBe(JSON.stringify({ anything: 42 }));

    fireEvent.change(editor, { target: { value: 'null' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(emitted()).toBe(JSON.stringify({ anything: null }));
  });

  it('clears the value when the JSON buffer is emptied', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { config: { type: 'object', title: 'Config' } },
      required: ['config'],
    };
    render(<Harness schema={schema} initial={{ config: { a: 1 } }} />);
    const editor = screen.getByRole('textbox', { name: 'Config JSON' });

    fireEvent.change(editor, { target: { value: '' } });
    // The key is dropped (emitted `undefined` collapses out of the object).
    expect(emitted()).toBe(JSON.stringify({}));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders schema-supplied title/description as escaped text, never as HTML', () => {
    const payload = '<script>alert(1)</script>';
    const schema: JsonSchema = { type: 'string', title: payload, description: payload };
    const { container } = render(
      <FormReadyHost>
        <SchemaForm schema={schema} value="" onChange={() => undefined} />
      </FormReadyHost>,
    );

    // The literal text is present (React escaped it into text nodes)…
    expect(within(container).getAllByText(payload).length).toBeGreaterThan(0);
    // …and no <script> element was ever created from the schema string.
    expect(container.querySelector('script')).toBeNull();
  });
});

describe('SchemaForm — design system', () => {
  const nestedSchema: JsonSchema = {
    type: 'object',
    properties: {
      user: {
        type: 'object',
        title: 'User',
        description: 'Who is asking',
        properties: { name: { type: 'string', title: 'Full name' } },
      },
    },
  };

  it('lays the form root out on the shared stack class', () => {
    render(<Harness schema={nestedSchema} initial={{}} />);
    expect(screen.getByTestId('schema-form')).toHaveClass('tai-stack');
  });

  it('renders a nested group on the card surface with a field label and hint', () => {
    const { container } = render(<Harness schema={nestedSchema} initial={{}} />);

    expect(screen.getByText('User')).toHaveClass('tai-field-label');
    expect(screen.getByText('Who is asking')).toHaveClass('tai-field-hint');

    const group = container.querySelector('.tai-card');
    expect(group).not.toBeNull();
    expect(group).toHaveClass('tai-stack', 'tai-stack-3');
    expect(within(group as HTMLElement).getByRole('textbox', { name: 'Full name' })).toBeVisible();
  });

  it('pairs a group-level error with an icon AND the message, never a hue alone', () => {
    render(
      <FormReadyHost>
        <SchemaForm
          schema={nestedSchema}
          value={{}}
          onChange={() => undefined}
          errors={{ user: 'User is incomplete' }}
        />
      </FormReadyHost>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveClass('tai-field-error');
    expect(alert).toHaveTextContent('User is incomplete');
    expect(alert.querySelector('svg')).toHaveClass('tai-icon');
  });

  it('marks every field error with the ERROR mark, never the warning one', () => {
    // The mark vocabulary: the crossed circle is a definite negative, the
    // triangle is a warning. A rejected value is a negative, so `.tai-field-error`
    // takes the crossed circle at BOTH the leaf `Field` and the nested
    // `FieldGroup` — one class stating two severities says neither. Derived over
    // whatever the form rendered, so a third error surface is judged too.
    const error = render(<XCircleIcon />).container.querySelector('svg')?.innerHTML;
    const warning = render(<AlertTriangleIcon />).container.querySelector('svg')?.innerHTML;
    expect(error).not.toBe(warning);

    const { container } = render(
      <FormReadyHost>
        <SchemaForm
          schema={nestedSchema}
          value={{}}
          onChange={() => undefined}
          errors={{ user: 'User is incomplete', 'user.name': 'Full name is required' }}
        />
      </FormReadyHost>,
    );

    const marks = [...container.querySelectorAll('.tai-field-error')].map(
      (node) => node.querySelector('svg')?.innerHTML,
    );
    expect(marks).toHaveLength(2);
    expect(marks).toEqual([error, error]);
  });

  it('gives the array remove control its mark, its visible label and a real name', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { tags: { type: 'array', items: { type: 'string' }, title: 'Tags' } },
    };
    render(<Harness schema={schema} initial={{ tags: ['a'] }} />);

    const remove = screen.getByRole('button', { name: 'Remove Item 1' });
    expect(remove).toHaveClass('tai-btn', 'tai-btn-secondary');
    // The mark accompanies the word; no Unicode glyph stands in for either.
    expect(remove.querySelector('svg')).toHaveClass('tai-icon');
    expect(remove).toHaveTextContent('Remove');
  });

  it('renders the empty array state as a field hint', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { tags: { type: 'array', items: { type: 'string' }, title: 'Tags' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByText('No items')).toHaveClass('tai-field-hint');
  });

  it('renders the union variant picker and its object fields on the group surface', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      anyOf: [
        {
          type: 'object',
          title: 'A',
          properties: { a: { type: 'string', default: 'x', title: 'a' } },
          required: ['a'],
        },
        {
          type: 'object',
          title: 'B',
          properties: { b: { type: 'string', default: 'y', title: 'b' } },
          required: ['b'],
        },
      ],
    };
    const { container } = render(<Harness schema={schema} initial={undefined} />);

    await user.click(screen.getByRole('combobox', { name: 'Variant' }));
    await user.click(await screen.findByRole('option', { name: 'B' }));

    const cards = container.querySelectorAll('.tai-card');
    const variantFields = cards[cards.length - 1] as HTMLElement;
    expect(variantFields).toHaveClass('tai-stack', 'tai-stack-3');
    expect(within(variantFields).getByRole('textbox', { name: 'b *' })).toBeVisible();
  });

  it('renders the JSON fallback on the mono textarea with a muted hint', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { anything: { title: 'anything' } },
      required: ['anything'],
    };
    render(<Harness schema={schema} initial={{}} />);

    const editor = screen.getByRole('textbox', { name: 'anything JSON' });
    expect(editor).toHaveClass('tai-textarea', 'tai-textarea-mono');
    expect(screen.getByText(/free-form JSON — this field has no structured schema/)).toHaveClass(
      'tai-field-hint',
    );
  });

  it('renders the media drop zone, its hint and the paste fallback on DS classes', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        avatar: {
          type: 'string',
          title: 'Avatar',
          format: 'data-url',
          contentMediaType: 'image/*',
        },
      },
    };
    render(<Harness schema={schema} initial={{}} />);

    const file = screen.getByLabelText('Avatar');
    expect(file.parentElement).toHaveClass('tai-card', 'tai-stack', 'tai-stack-2');
    expect(screen.getByText(/Drag & drop a file here/)).toHaveClass('tai-field-hint');
    expect(screen.getByText('Or paste a value')).toHaveClass('tai-field-hint');
    expect(screen.getByLabelText('Or paste a value')).toHaveAttribute('type', 'text');
  });

  it('pairs a rejected upload with an icon AND the message', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        avatar: {
          type: 'string',
          title: 'Avatar',
          description: 'Upload one.',
          format: 'data-url',
          contentMediaType: 'image/*',
          contentMaxBytes: 4,
        },
      },
      required: ['avatar'],
    };
    render(<Harness schema={schema} initial={{}} />);

    await user.upload(
      screen.getByLabelText('Avatar'),
      new File(['hello world'], 'big.png', { type: 'image/png' }),
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveClass('tai-field-error');
    expect(alert).toHaveTextContent(/over the/i);
    expect(alert.querySelector('svg')).toHaveClass('tai-icon');

    // The message is raised by the input surfaces, not by the schema, so `Field`
    // cannot wire it: both surfaces that can raise it point AT it and report
    // themselves invalid. Announced by nothing, the rejection was visual only —
    // and it JOINS the field's own description rather than replacing it.
    const alertId = alert.getAttribute('id');
    expect(alertId).not.toBeNull();
    const descriptionId = screen.getByText('Upload one.').id;
    for (const control of [
      screen.getByLabelText('Avatar'),
      screen.getByLabelText('Or paste a value'),
    ]) {
      expect(control).toHaveAttribute('aria-invalid', 'true');
      const describedBy = control.getAttribute('aria-describedby')?.split(' ');
      expect(describedBy).toContain(alertId);
      expect(describedBy).toContain(descriptionId);
    }
  });

  it('drops the upload error wiring once the rejection is cleared', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        avatar: {
          type: 'string',
          title: 'Avatar',
          description: 'Upload one.',
          format: 'data-url',
          contentMediaType: 'image/*',
          contentMaxBytes: 4,
        },
      },
    };
    render(<Harness schema={schema} initial={{}} />);

    await user.upload(
      screen.getByLabelText('Avatar'),
      new File(['hello world'], 'big.png', { type: 'image/png' }),
    );
    await screen.findByRole('alert');

    // A within-cap paste clears the rejection: the invalid flag goes with it, and
    // the field's own description is the only thing left describing the control.
    await user.type(screen.getByLabelText('Or paste a value'), 'ok');

    expect(screen.queryByRole('alert')).toBeNull();
    const paste = screen.getByLabelText('Or paste a value');
    expect(paste).not.toHaveAttribute('aria-invalid');
    expect(screen.getByText('Upload one.').id).toBe(paste.getAttribute('aria-describedby'));
  });

  it('caps an image preview at the width it is given', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        avatar: {
          type: 'string',
          title: 'Avatar',
          format: 'data-url',
          contentMediaType: 'image/*',
        },
      },
    };
    render(<Harness schema={schema} initial={{}} />);

    await user.upload(
      screen.getByLabelText('Avatar'),
      new File(['hello'], 'a.png', { type: 'image/png' }),
    );

    const preview = await screen.findByRole('img', { name: 'a.png' });
    expect(preview).toHaveStyle({ maxWidth: '100%' });
  });

  it('renders nested fields on the design-system classes with accessible names', () => {
    render(<Harness schema={nestedSchema} initial={{}} />);

    expect(screen.getByTestId('schema-form')).toHaveClass('tai-stack');
    expect(screen.getByText('User')).toHaveClass('tai-field-label');
    expect(screen.getByRole('textbox', { name: 'Full name' })).toBeVisible();
  });

  it('names the nested group and its controls sit inside it', () => {
    // Before this, every nested object/array/union in every schema form rendered
    // a heading, a description and an error with ZERO association: the container
    // carried no role, no `aria-labelledby` and no `aria-describedby`, and the
    // heading was a `<span>` rather than a heading element — so a screen-reader
    // user entering a nested object heard the controls with no indication of
    // which group they belonged to.
    render(<Harness schema={nestedSchema} initial={{}} />);

    const group = screen.getByRole('group', { name: 'User' });
    expect(group).toContainElement(screen.getByRole('textbox', { name: 'Full name' }));
    // …and the heading is the element the name comes FROM, not a stray label.
    expect(screen.getByText('User').id).toBe(group.getAttribute('aria-labelledby'));
  });

  it('describes the nested group from its own description AND its error', () => {
    render(
      <FormReadyHost>
        <SchemaForm
          schema={nestedSchema}
          value={{}}
          onChange={() => undefined}
          errors={{ user: 'User is incomplete' }}
        />
      </FormReadyHost>,
    );

    // Read as a consumer does: resolve the IDREF list to the elements it names
    // and take their text. Every id has to LAND — `aria-describedby` pointing at
    // an id no element carries computes an empty description, so the group's
    // hint and its validation error are both announced by nothing.
    const group = screen.getByRole('group', { name: 'User' });
    const ids = (group.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id !== '');
    const described = ids.map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(['Who is asking', 'User is incomplete']);
    expect(group).toHaveAccessibleDescription('Who is asking User is incomplete');
  });
});

describe('SchemaForm — date constraints', () => {
  it('passes minDate/maxDate to the native date control', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        day: {
          type: 'string',
          format: 'date',
          title: 'Day',
          minDate: '2026-01-10',
          maxDate: '2026-01-20',
        },
      },
    };
    render(<Harness schema={schema} initial={{}} />);
    const input = screen.getByLabelText('Day');
    expect(input).toHaveAttribute('type', 'date');
    expect(input).toHaveAttribute('min', '2026-01-10');
    expect(input).toHaveAttribute('max', '2026-01-20');
  });
});

describe('SchemaForm — multi-select', () => {
  it('renders an array of a fixed string set as a checkbox group and emits the selection', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        tags: {
          type: 'array',
          items: { type: 'string', enum: ['red', 'green', 'blue'] },
          title: 'Tags',
        },
      },
    };
    render(<Harness schema={schema} initial={{ tags: [] }} />);
    // A checkbox per option — not the add/remove array control.
    expect(screen.getByRole('checkbox', { name: 'red' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add item' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'green' }));
    await user.click(screen.getByRole('checkbox', { name: 'red' }));
    // The selection reads in the options' declared order, not click order.
    expect(emitted()).toBe('{"tags":["red","green"]}');

    await user.click(screen.getByRole('checkbox', { name: 'red' }));
    expect(emitted()).toBe('{"tags":["green"]}');
  });

  it('keeps an array of free strings as the add/remove control', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { notes: { type: 'array', items: { type: 'string' }, title: 'Notes' } },
    };
    render(<Harness schema={schema} initial={{ notes: [] }} />);
    expect(screen.getByRole('button', { name: 'Add item' })).toBeInTheDocument();
  });
});

describe('SchemaForm — conditional fields', () => {
  it('shows and hides a field as its predicate flips on the current values', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        hasPet: { type: 'boolean', title: 'Has pet' },
        petName: {
          type: 'string',
          title: 'Pet name',
          visibleWhen: { field: 'hasPet', equals: true },
        },
      },
    };
    render(<Harness schema={schema} initial={{ hasPet: false }} />);
    expect(screen.queryByRole('textbox', { name: 'Pet name' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Has pet' }));
    expect(screen.getByRole('textbox', { name: 'Pet name' })).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Has pet' }));
    expect(screen.queryByRole('textbox', { name: 'Pet name' })).not.toBeInTheDocument();
  });

  it('hides a field with the field that shows it', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        hasPet: { type: 'boolean', title: 'Has pet' },
        kind: { type: 'string', title: 'Kind', visibleWhen: { field: 'hasPet', equals: true } },
        name: { type: 'string', title: 'Name', visibleWhen: { field: 'kind', equals: 'cat' } },
      },
    };
    render(<Harness schema={schema} initial={{ hasPet: true, kind: 'cat' }} />);
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Has pet' }));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('draws a field shown while another is unanswered', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        first: { type: 'string', title: 'First' },
        second: {
          type: 'string',
          title: 'Second',
          visibleWhen: { field: 'first', equals: null },
        },
      },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByRole('textbox', { name: 'Second' })).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'First' }), 'a');
    expect(screen.queryByRole('textbox', { name: 'Second' })).not.toBeInTheDocument();
  });
});

describe('SchemaForm — chips control', () => {
  it('draws a `control: chips` enum as a single-select ChipGroup and emits the value', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: { color: { enum: ['red', 'green', 'blue'], title: 'Color', control: 'chips' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    // A radiogroup of radio chips, not the radio-list or select.
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
    const red = screen.getByRole('radio', { name: 'red' });
    expect(red).toHaveClass('tai-chip');
    expect(red).toHaveAttribute('aria-checked', 'false');

    await user.click(red);
    expect(emitted()).toBe('{"color":"red"}');
    expect(screen.getByRole('radio', { name: 'red' })).toHaveAttribute('aria-checked', 'true');
  });

  it('draws a `control: chips` array as a multi-select ChipGroup and emits the selection', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        tags: {
          type: 'array',
          control: 'chips',
          items: { type: 'string', enum: ['red', 'green', 'blue'] },
          title: 'Tags',
        },
      },
    };
    render(<Harness schema={schema} initial={{ tags: [] }} />);
    // Toggle chips with `aria-pressed`, not the checkbox group.
    const red = screen.getByRole('button', { name: 'red' });
    expect(red).toHaveClass('tai-chip');
    expect(red).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('checkbox', { name: 'red' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'green' }));
    await user.click(screen.getByRole('button', { name: 'red' }));
    // The selection reads in the options' declared order, not press order.
    expect(emitted()).toBe('{"tags":["red","green"]}');
    expect(screen.getByRole('button', { name: 'red' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'red' }));
    expect(emitted()).toBe('{"tags":["green"]}');
  });

  it('switches a repeated choice off with either of its chips', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        tags: {
          type: 'array',
          control: 'chips',
          items: { type: 'string', enum: ['red', 'red', 'green'] },
          title: 'Tags',
        },
      },
    };
    render(<Harness schema={schema} initial={{ tags: ['green'] }} />);
    const reds = screen.getAllByRole('button', { name: 'red' });
    expect(reds).toHaveLength(2);

    for (const red of reds) {
      await user.click(red);
      for (const chip of reds) expect(chip).toHaveAttribute('aria-pressed', 'true');

      await user.click(red);
      expect(emitted()).toBe('{"tags":["green"]}');
      for (const chip of reds) expect(chip).toHaveAttribute('aria-pressed', 'false');
    }
  });
});

describe('SchemaForm — a choice the list repeats', () => {
  it.each([
    ['checkboxes', undefined, 'checkbox'],
    ['chips', 'chips', 'button'],
  ] as const)(
    'is answered once from %s, beside another choice and alone',
    async (_, control, role) => {
      const user = userEvent.setup();
      const schema: JsonSchema = {
        type: 'object',
        properties: {
          tags: {
            type: 'array',
            control,
            items: { type: 'string', enum: ['red', 'red', 'green'] },
            title: 'Tags',
          },
        },
      };
      render(<Harness schema={schema} initial={{ tags: ['red'] }} />);
      const green = screen.getByRole(role, { name: 'green' });
      const [red] = screen.getAllByRole(role, { name: 'red' });
      if (red === undefined) throw new Error('the repeated choice is not drawn');

      await user.click(green);
      expect(emitted()).toBe('{"tags":["red","green"]}');

      await user.click(red);
      expect(emitted()).toBe('{"tags":["green"]}');

      await user.click(green);
      await user.click(red);
      expect(emitted()).toBe('{"tags":["red"]}');
    },
  );
});

describe('SchemaForm — textarea control and drawn length bound', () => {
  it('draws a `control: textarea` string as the DS Textarea with a live counter', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        notes: { type: 'string', control: 'textarea', maxLength: 200, title: 'Notes' },
      },
    };
    render(<Harness schema={schema} initial={{}} />);
    const area = screen.getByRole('textbox', { name: 'Notes' });
    expect(area.tagName).toBe('TEXTAREA');
    expect(area).toHaveClass('tai-textarea');
    expect(area).toHaveAttribute('maxlength', '200');
    expect(screen.getByText('0 / 200')).toBeInTheDocument();

    fireEvent.change(area, { target: { value: 'hello' } });
    expect(screen.getByText('5 / 200')).toBeInTheDocument();
    expect(emitted()).toBe('{"notes":"hello"}');
  });

  it('draws the length bounds and counter on a single-line text input too', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { code: { type: 'string', minLength: 3, maxLength: 10, title: 'Code' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    const input = screen.getByRole('textbox', { name: 'Code' });
    expect(input.tagName).toBe('INPUT');
    expect(input).toHaveAttribute('maxlength', '10');
    expect(input).toHaveAttribute('minlength', '3');
    expect(screen.getByText('0 / 10')).toBeInTheDocument();
  });

  it('shows no counter when no maximum is declared', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { code: { type: 'string', minLength: 3, title: 'Code' } },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByRole('textbox', { name: 'Code' })).toHaveAttribute('minlength', '3');
    expect(screen.queryByText(/\/\s*\d/)).not.toBeInTheDocument();
  });
});

describe('SchemaForm — date range pair', () => {
  it('draws a drawable pair as ONE range control and emits the two date strings', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        from: { type: 'string', format: 'date', title: 'From' },
        to: { type: 'string', format: 'date', title: 'To', rangeStart: 'from' },
      },
    };
    render(<Harness schema={schema} initial={{}} />);
    // ONE control: a group labelled with both ends, holding the two native date inputs.
    const group = screen.getByRole('group', { name: /From.*To/ });
    const from = within(group).getByLabelText('From');
    const to = within(group).getByLabelText('To');
    expect(from).toHaveAttribute('type', 'date');
    expect(to).toHaveAttribute('type', 'date');

    fireEvent.change(from, { target: { value: '2024-05-01' } });
    fireEvent.change(to, { target: { value: '2024-05-03' } });
    expect(emitted()).toBe('{"from":"2024-05-01","to":"2024-05-03"}');
  });

  it('draws TWO date fields when a sibling visibleWhen names an end of the pair', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        from: { type: 'string', format: 'date', title: 'From' },
        to: { type: 'string', format: 'date', title: 'To', rangeStart: 'from' },
        note: { type: 'string', title: 'Note', visibleWhen: { field: 'to', notEmpty: true } },
      },
    };
    render(<Harness schema={schema} initial={{ to: '' }} />);
    // The tightening: the pair is NOT merged, so there is no combined range group;
    // the two ends draw as two ordinary date fields.
    expect(screen.queryByRole('group', { name: /From.*To/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText('From')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('To')).toHaveAttribute('type', 'date');
  });
});

describe('SchemaForm — a date range with a time on each end', () => {
  // The times are declared LAST; each draws inside the range group, under its own date.
  const timed: JsonSchema = {
    type: 'object',
    properties: {
      from: { type: 'string', format: 'date', title: 'From' },
      to: { type: 'string', format: 'date', title: 'To', rangeStart: 'from' },
      note: { type: 'string', title: 'Note' },
      from_time: { type: 'string', format: 'time', title: 'From time', timeOf: 'from' },
      to_time: { type: 'string', format: 'time', title: 'To time', timeOf: 'to' },
    },
  };

  function drawnLabels(container: HTMLElement): string[] {
    return Array.from(container.querySelectorAll('input')).map(
      (input) => input.labels?.[0]?.textContent ?? '',
    );
  }

  it('draws the four controls in the group, each time under its date, and emits four strings', () => {
    render(<Harness schema={timed} initial={{}} />);
    const group = screen.getByRole('group', { name: /From.*To/ });
    expect(drawnLabels(group)).toEqual(['From', 'From time', 'To', 'To time']);
    const fromTime = within(group).getByLabelText('From time');
    expect(fromTime).toHaveAttribute('type', 'time');
    // Each time draws once: inside the group, never again as its own row.
    expect(screen.getAllByLabelText('From time')).toHaveLength(1);
    expect(screen.getAllByLabelText('To time')).toHaveLength(1);

    fireEvent.change(within(group).getByLabelText('From'), { target: { value: '2026-03-01' } });
    fireEvent.change(fromTime, { target: { value: '09:00' } });
    fireEvent.change(within(group).getByLabelText('To'), { target: { value: '2026-03-01' } });
    fireEvent.change(within(group).getByLabelText('To time'), { target: { value: '10:00' } });
    expect(JSON.parse(emitted())).toEqual({
      from: '2026-03-01',
      from_time: '09:00',
      to: '2026-03-01',
      to_time: '10:00',
    });
  });

  it("shows the order error under the end time's own control", () => {
    const value = { from: '2026-03-01', to: '2026-03-01', from_time: '10:00', to_time: '09:00' };
    render(
      <FormReadyHost>
        <SchemaForm
          schema={timed}
          value={value}
          onChange={vi.fn()}
          errors={validateAgainstSchema(timed, value)}
        />
      </FormReadyHost>,
    );
    expect(screen.getByLabelText('To time')).toHaveAccessibleDescription(
      'must be on or after the start time',
    );
    expect(screen.getByLabelText('To')).not.toHaveAccessibleDescription(
      'must be on or after the start time',
    );
  });

  it('draws each time right after its date when the pair does not merge', () => {
    const unmerged: JsonSchema = {
      ...timed,
      properties: {
        ...timed.properties,
        note: { type: 'string', title: 'Note', visibleWhen: { field: 'to', notEmpty: true } },
      },
    };
    const { container } = render(<Harness schema={unmerged} initial={{ to: '2026-03-01' }} />);
    expect(screen.queryByRole('group', { name: /From.*To/ })).not.toBeInTheDocument();
    expect(drawnLabels(container)).toEqual(['From', 'From time', 'To', 'To time', 'Note']);
  });
});

describe("SchemaForm — fieldWording (a list field's words)", () => {
  const schema: JsonSchema = {
    type: 'object',
    properties: { tags: { type: 'array', items: { type: 'string' }, title: 'Tags' } },
  };
  const words = {
    tags: {
      addItem: 'Add a tag',
      removeItem: 'Drop',
      itemLabel: 'Tag {n}',
      noItems: 'No tags yet',
    },
  };

  function ListHarness({ initial }: { readonly initial: unknown }) {
    const [value, setValue] = useState<unknown>(initial);
    return (
      <FormReadyHost>
        <SchemaForm schema={schema} value={value} onChange={setValue} fieldWording={words} />
      </FormReadyHost>
    );
  }

  it("draws the list's add, remove, item and empty words", async () => {
    const user = userEvent.setup();
    render(<ListHarness initial={{}} />);
    expect(screen.getByText('No tags yet')).toHaveClass('tai-field-hint');

    await user.click(screen.getByRole('button', { name: 'Add a tag' }));

    expect(screen.getByRole('textbox', { name: 'Tag 1' })).toBeInTheDocument();
    const remove = screen.getByRole('button', { name: 'Drop Tag 1' });
    expect(remove).toHaveTextContent('Drop');
    expect(screen.queryByText('No tags yet')).not.toBeInTheDocument();
  });

  it('keeps the built-in words for a field with none and for a nested list', () => {
    const nested: JsonSchema = {
      type: 'object',
      properties: {
        group: {
          type: 'object',
          title: 'Group',
          properties: { tags: { type: 'array', items: { type: 'string' }, title: 'Tags' } },
        },
      },
    };
    render(
      <FormReadyHost>
        <SchemaForm
          schema={nested}
          value={{ group: { tags: ['a'] } }}
          onChange={vi.fn()}
          fieldWording={words}
        />
      </FormReadyHost>,
    );
    expect(screen.getByRole('textbox', { name: 'Item 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Item 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add item' })).toBeInTheDocument();
  });
});

describe('SchemaForm — fieldWording (per-field select placeholder)', () => {
  // Six options exceed the radio threshold (5), so the enum draws as a select.
  const laneSchema: JsonSchema = {
    type: 'object',
    properties: { lane: { enum: ['n', 's', 'e', 'w', 'ne', 'nw'], title: 'Lane' } },
  };

  it("draws a top-level enum select's placeholder from fieldWording[name].choiceLabel", () => {
    render(
      <FormReadyHost>
        <SchemaForm
          schema={laneSchema}
          value={{}}
          onChange={vi.fn()}
          fieldWording={{ lane: { choiceLabel: 'Pick a lane' } }}
        />
      </FormReadyHost>,
    );
    // Nothing chosen, so the caller's placeholder shows in place of the default `Select…`.
    expect(screen.getByRole('combobox', { name: 'Lane' })).toHaveTextContent('Pick a lane');
    expect(screen.queryByText('Select…')).not.toBeInTheDocument();
  });

  it("falls back to the select's own default when no fieldWording entry applies", () => {
    render(
      <FormReadyHost>
        <SchemaForm schema={laneSchema} value={{}} onChange={vi.fn()} />
      </FormReadyHost>,
    );
    expect(screen.getByRole('combobox', { name: 'Lane' })).toHaveTextContent('Select…');
  });

  it('applies fieldWording to the root object only, never a same-named nested field', () => {
    const nested: JsonSchema = {
      type: 'object',
      properties: {
        inner: {
          type: 'object',
          title: 'Inner',
          properties: { lane: { enum: ['n', 's', 'e', 'w', 'ne', 'nw'], title: 'Lane' } },
        },
      },
    };
    render(
      <FormReadyHost>
        <SchemaForm
          schema={nested}
          value={{}}
          onChange={vi.fn()}
          fieldWording={{ lane: { choiceLabel: 'Pick a lane' } }}
        />
      </FormReadyHost>,
    );
    // The entry is keyed by a ROOT property name; a same-named property one level down is
    // not the root field, so its select keeps the default `Select…`.
    expect(screen.getByRole('combobox', { name: 'Lane' })).toHaveTextContent('Select…');
    expect(screen.queryByText('Pick a lane')).not.toBeInTheDocument();
  });

  it("takes an entry's invalid sentence beside its choiceLabel, shown through the validator's errors", () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        lane: { enum: ['n', 's', 'e', 'w', 'ne', 'nw'], title: 'Lane' },
        code: { type: 'string', pattern: '^[A-Z]{3}$', title: 'Code' },
      },
    };
    const value = { code: 'abc' };
    const errors = validateAgainstSchema(schema, value, {
      fieldWording: { code: { invalid: 'Use three capital letters' } },
    });
    render(
      <FormReadyHost>
        <SchemaForm
          schema={schema}
          value={value}
          onChange={vi.fn()}
          errors={errors}
          fieldWording={{
            lane: { choiceLabel: 'Pick a lane' },
            code: { invalid: 'Use three capital letters' },
          }}
        />
      </FormReadyHost>,
    );
    expect(screen.getByRole('combobox', { name: 'Lane' })).toHaveTextContent('Pick a lane');
    expect(screen.getByLabelText('Code')).toHaveAccessibleDescription('Use three capital letters');
  });
});

describe('SchemaForm — a property named like a built-in object member', () => {
  const name: JsonSchema = { type: 'string', title: 'Name' };
  const end: JsonSchema = { type: 'string', format: 'date', title: 'To', rangeStart: 'from' };

  it('shows no error on a field named toString when the error bag has none', () => {
    render(
      <FormReadyHost>
        <SchemaForm
          schema={{ type: 'object', properties: { toString: name } }}
          value={{ toString: 'x' }}
          onChange={() => undefined}
          errors={{}}
        />
      </FormReadyHost>,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Name' })).not.toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('shows no error on a date range whose end is named constructor when the error bag has none', () => {
    render(
      <FormReadyHost>
        <SchemaForm
          schema={{
            type: 'object',
            properties: Object.fromEntries<JsonSchema>([
              ['from', { type: 'string', format: 'date', title: 'From' }],
              ['constructor', end],
            ]),
          }}
          value={{}}
          onChange={() => undefined}
          errors={{}}
        />
      </FormReadyHost>,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('draws a blank field named toString empty, with no error', () => {
    render(
      <FormReadyHost>
        <SchemaForm
          schema={{ type: 'object', properties: { toString: name } }}
          value={{}}
          onChange={() => undefined}
          errors={{}}
        />
      </FormReadyHost>,
    );
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hides a field whose visibleWhen reads a blank field named toString', () => {
    render(
      <FormReadyHost>
        <SchemaForm
          schema={{
            type: 'object',
            properties: {
              toString: name,
              extra: {
                type: 'string',
                title: 'Extra',
                visibleWhen: { field: 'toString', notEmpty: true },
              },
            },
          }}
          value={{}}
          onChange={() => undefined}
        />
      </FormReadyHost>,
    );
    expect(screen.queryByRole('textbox', { name: 'Extra' })).not.toBeInTheDocument();
  });

  it('shows no error on a date range whose start is named toString when the error bag has none', () => {
    const start: JsonSchema = { type: 'string', format: 'date', title: 'From' };
    render(
      <FormReadyHost>
        <SchemaForm
          schema={{
            type: 'object',
            properties: {
              toString: start,
              to: { type: 'string', format: 'date', title: 'To', rangeStart: 'toString' },
            },
          }}
          value={{}}
          onChange={() => undefined}
          errors={{}}
        />
      </FormReadyHost>,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('draws the union variant whose required keys the value itself holds', () => {
    const named: JsonSchema = { type: 'string', title: 'Named' };
    render(
      <Harness
        schema={{
          type: 'object',
          properties: {
            pick: {
              anyOf: [
                {
                  type: 'object',
                  title: 'First',
                  properties: { toString: named },
                  required: ['toString'],
                },
                {
                  type: 'object',
                  title: 'Second',
                  properties: { b: { type: 'string', title: 'B' } },
                  required: ['b'],
                },
              ],
            },
          },
        }}
        initial={{ pick: { b: 'xy' } }}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'B *' })).toHaveValue('xy');
  });

  it('keeps a typed record key __proto__ in the emitted map', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        env: { type: 'object', additionalProperties: { type: 'string' }, title: 'Env' },
      },
    };
    render(<Harness schema={schema} initial={{ env: { A: '1' } }} />);
    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    await user.type(screen.getByRole('textbox', { name: 'Key 2' }), '__proto__');
    await user.type(nthByRole('textbox', 'Value', 1), 'v');
    expect(emitted()).toBe('{"env":{"A":"1","__proto__":"v"}}');
  });

  it('carries a held __proto__ value across a union variant switch', async () => {
    const user = userEvent.setup();
    const schema = JSON.parse(
      JSON.stringify({
        anyOf: [
          {
            type: 'object',
            title: 'A',
            properties: { proto_key: { type: 'string', title: 'Shared' }, a: { type: 'string' } },
            required: ['a'],
          },
          {
            type: 'object',
            title: 'B',
            properties: { proto_key: { type: 'string', title: 'Shared' }, b: { type: 'string' } },
            required: ['b'],
          },
        ],
      }).replaceAll('"proto_key"', '"__proto__"'),
    ) as JsonSchema;
    render(
      <Harness schema={schema} initial={JSON.parse('{"__proto__":"keep","a":"x"}') as unknown} />,
    );
    await user.click(screen.getByRole('combobox', { name: 'Variant' }));
    await user.click(await screen.findByRole('option', { name: 'B' }));
    expect(emitted()).toContain('"__proto__":"keep"');
  });

  it('shows the error the bag carries for a field named toString', () => {
    render(
      <FormReadyHost>
        <SchemaForm
          schema={{ type: 'object', properties: { toString: name } }}
          value={{ toString: 'x' }}
          onChange={() => undefined}
          errors={{ toString: 'Too short' }}
        />
      </FormReadyHost>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Too short');
  });
});

describe('SchemaForm — an argument of several kinds', () => {
  const textOrNumber = (required: readonly string[]): JsonSchema => ({
    type: 'object',
    properties: {
      size: { anyOf: [{ type: 'string' }, { type: 'integer' }, { type: 'null' }], title: 'Size' },
    },
    required,
  });

  it('leaves an optional one out once its text is cleared, and types on in the same box', async () => {
    const user = userEvent.setup();
    render(<Harness schema={textOrNumber([])} initial={{ size: 'ab' }} />);
    const box = screen.getByRole('textbox');

    await user.clear(box);
    expect(emitted()).toBe('{}');
    expect(box).toBeInTheDocument();
    expect(box).toHaveFocus();

    await user.keyboard('xy');
    expect(box).toHaveValue('xy');
    expect(emitted()).toBe('{"size":"xy"}');
  });

  it('keeps the empty text of a required one', async () => {
    const user = userEvent.setup();
    render(<Harness schema={textOrNumber(['size'])} initial={{ size: 'ab' }} />);

    await user.clear(screen.getByRole('textbox'));
    expect(emitted()).toBe('{"size":""}');
  });

  it('opens a value another owner sets on the kind that takes it', async () => {
    const user = userEvent.setup();
    const schema = textOrNumber([]);
    const view = render(
      <FormReadyHost>
        <SchemaForm schema={schema} value={{ size: 'ab' }} onChange={vi.fn()} />
      </FormReadyHost>,
    );
    await user.type(screen.getByRole('textbox'), 'c');

    view.rerender(
      <FormReadyHost>
        <SchemaForm schema={schema} value={{ size: 7 }} onChange={vi.fn()} />
      </FormReadyHost>,
    );
    expect(screen.getByRole('spinbutton')).toHaveValue(7);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('opens on the list kind once it is picked, and takes its items', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    };
    render(<Harness schema={schema} initial={undefined} />);

    await user.click(screen.getByRole('combobox', { name: 'Variant' }));
    await user.click(await screen.findByRole('option', { name: 'List of text' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await user.type(screen.getByRole('textbox', { name: 'Item 1' }), 'a');

    expect(emitted()).toBe('["a"]');
    expect(validateAgainstSchema(schema, ['a'])).toEqual({});
  });

  it("holds the new kind's own fixed value after a switch, with no discriminator declared", async () => {
    const user = userEvent.setup();
    const tagged = (title: string, kind: JsonSchema): JsonSchema => ({
      type: 'object',
      title,
      properties: { kind, name: { type: 'string', title: 'name' } },
      required: ['kind', 'name'],
    });
    const schema: JsonSchema = {
      anyOf: [
        tagged('First', { const: 'first' }),
        tagged('Second', { const: 'second' }),
        tagged('Third', { type: 'string', enum: ['third'] }),
      ],
    };
    render(<Harness schema={schema} initial={{ kind: 'first', name: 'n' }} />);

    for (const [title, kind] of [
      ['Second', 'second'],
      ['Third', 'third'],
      ['First', 'first'],
    ] as const) {
      await user.click(screen.getByRole('combobox', { name: 'Variant' }));
      await user.click(await screen.findByRole('option', { name: title }));
      expect(JSON.parse(emitted())).toEqual({ kind, name: 'n' });
      expect(validateAgainstSchema(schema, JSON.parse(emitted()))).toEqual({});
    }
  });

  it('shows a picked kind whose tag allows several values until its tag is given', async () => {
    const user = userEvent.setup();
    const several = (title: string, key: string, tags: string[]): JsonSchema => ({
      type: 'object',
      title,
      properties: {
        format: { type: 'string', enum: tags, title: 'Format' },
        [key]: { type: 'string', title: key },
        note: { type: 'string', title: 'note' },
      },
      required: ['format', key],
    });
    const schema: JsonSchema = {
      discriminator: { propertyName: 'format' },
      oneOf: [
        several('Table', 'delimiter', ['csv', 'tsv']),
        several('Tree', 'indent', ['json', 'yaml']),
      ],
    };
    render(<Harness schema={schema} initial={undefined} />);

    await user.click(screen.getByRole('combobox', { name: 'Format' }));
    await user.click(await screen.findByRole('option', { name: 'Tree' }));
    await user.type(screen.getByRole('textbox', { name: 'note' }), 'n');
    expect(screen.getByRole('textbox', { name: 'indent *' })).toBeInTheDocument();
    expect(validateAgainstSchema(schema, JSON.parse(emitted()))).toEqual({
      format: '"format" is required',
    });

    await user.click(screen.getByRole('radio', { name: 'yaml' }));
    expect(JSON.parse(emitted())).toEqual({ format: 'yaml', indent: '', note: 'n' });
    expect(screen.getByRole('radio', { name: 'yaml' })).toBeChecked();
    expect(validateAgainstSchema(schema, JSON.parse(emitted()))).toEqual({});
  });
});

describe('SchemaForm — an optional group with a fixed value', () => {
  const schema: JsonSchema = {
    type: 'object',
    properties: {
      target: {
        type: 'object',
        title: 'Target',
        properties: {
          kind: { const: 'queue', title: 'Kind' },
          name: { type: 'string', title: 'Name' },
          mode: { const: 'fast', title: 'Mode' },
        },
        required: ['kind', 'name'],
      },
    },
  };

  it('brings the required fixed value with the first edit', async () => {
    const user = userEvent.setup();
    render(<Harness schema={schema} initial={{}} />);
    expect(emitted()).toBe('{}');
    expect(screen.getByRole('textbox', { name: 'Kind' })).toHaveValue('');

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'jobs');

    expect(JSON.parse(emitted())).toEqual({ target: { kind: 'queue', name: 'jobs' } });
    expect(screen.getByRole('textbox', { name: 'Kind' })).toHaveValue('queue');
    expect(validateAgainstSchema(schema, JSON.parse(emitted()))).toEqual({});
  });
});

describe('SchemaForm — a value that may be left unset', () => {
  /** An object of one field, `x`, that takes `shape` or `null`. */
  const orNull = (shape: JsonSchema, required: readonly string[] = []): JsonSchema => ({
    type: 'object',
    properties: { x: { anyOf: [shape, { type: 'null' }], title: 'Field', default: null } },
    required,
  });
  const names = (role: string): (string | null)[] =>
    screen
      .getAllByRole(role)
      .map((control) => control.closest('label')?.textContent ?? control.textContent);
  const BOOLEAN: JsonSchema = { type: 'boolean' };
  const COLOURS: JsonSchema = {
    type: 'array',
    items: { type: 'string', enum: ['red', 'green', 'blue'] },
  };
  const TEXTS: JsonSchema = { type: 'array', items: { type: 'string' } };
  const TEXT_MAP: JsonSchema = { type: 'object', additionalProperties: { type: 'string' } };
  /** A group whose required `kind` is fixed, beside a number. */
  const GROUP: JsonSchema = {
    type: 'object',
    properties: { kind: { const: 'box' }, size: { type: 'integer', title: 'Size' } },
    required: ['kind', 'size'],
  };
  const TEXT_OR_LIST: readonly JsonSchema[] = [{ type: 'string' }, TEXTS];

  it.each([
    ['absent', {}],
    ['null', { x: null }],
  ])('draws a yes/no as Not set, Yes and No, Not set marked while %s', (_state, initial) => {
    render(<Harness schema={orNull(BOOLEAN)} initial={initial} />);

    const group = screen.getByRole('group', { name: 'Field' });
    expect(within(group).getAllByRole('radio')).toHaveLength(3);
    expect(names('radio')).toEqual(['Not set', 'Yes', 'No']);
    expect(screen.getByRole('radio', { name: 'Not set' })).toBeChecked();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('sets a yes/no and unsets it from the keyboard', async () => {
    const user = userEvent.setup();
    render(<Harness schema={orNull(BOOLEAN)} initial={{}} />);

    await user.tab();
    expect(screen.getByRole('radio', { name: 'Not set' })).toHaveFocus();
    // The group checks the option its arrow moves to while the key is still down.
    await user.keyboard('{ArrowUp>}');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'No' })).toBeChecked());
    await user.keyboard('{/ArrowUp}');
    expect(emitted()).toBe('{"x":false}');

    await user.keyboard('{ArrowDown>}');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Not set' })).toBeChecked());
    await user.keyboard('{/ArrowDown}');
    expect(emitted()).toBe('{}');
  });

  it("draws a yes/no's own words after Not set", () => {
    render(
      <FormReadyHost>
        <SchemaForm
          schema={orNull(BOOLEAN)}
          value={{ x: true }}
          onChange={vi.fn()}
          fieldWording={{ x: { trueLabel: 'Keep', falseLabel: 'Drop' } }}
        />
      </FormReadyHost>,
    );
    expect(names('radio')).toEqual(['Not set', 'Keep', 'Drop']);
    expect(screen.getByRole('radio', { name: 'Keep' })).toBeChecked();
  });

  it.each([
    ['a required yes/no', { type: 'object', properties: { x: BOOLEAN }, required: ['x'] }],
    ['a required yes/no that takes null', orNull(BOOLEAN, ['x'])],
    ['an optional yes/no that takes no null', { type: 'object', properties: { x: BOOLEAN } }],
  ] satisfies [string, JsonSchema][])('keeps the checkbox of %s', (_name, schema) => {
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
    expect(screen.queryByText('Not set')).not.toBeInTheDocument();
  });

  it.each([
    ['radios', undefined],
    ['chips', 'chips'],
  ] as const)('returns a choice drawn as %s to Not set', async (_name, control) => {
    const user = userEvent.setup();
    render(<Harness schema={orNull({ enum: ['first', 'last'], control })} initial={{ x: null }} />);
    expect(names('radio')).toEqual(['Not set', 'first', 'last']);
    expect(screen.getByRole('radio', { name: 'Not set' })).toBeChecked();

    await user.click(screen.getByRole('radio', { name: 'last' }));
    expect(emitted()).toBe('{"x":"last"}');
    expect(screen.getByRole('radio', { name: 'Not set' })).not.toBeChecked();

    await user.click(screen.getByRole('radio', { name: 'Not set' }));
    expect(emitted()).toBe('{}');
  });

  it('returns a choice drawn as a select to Not set', async () => {
    const user = userEvent.setup();
    const schema = orNull({ enum: ['a', 'b', 'c', 'd', 'e', 'f'] });
    render(<Harness schema={schema} initial={{ x: 'b' }} />);

    await user.click(screen.getByRole('combobox', { name: 'Field' }));
    expect(names('option')).toEqual(['Not set', 'a', 'b', 'c', 'd', 'e', 'f']);
    await user.click(screen.getByRole('option', { name: 'Not set' }));

    expect(emitted()).toBe('{}');
    expect(screen.getByRole('combobox', { name: 'Field' })).toHaveTextContent('Not set');
  });

  it('marks a null the choice itself lists, and Not set while the choice is absent', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        x: { oneOf: [{ const: 'a' }, { const: null, title: 'Nothing' }], title: 'Field' },
      },
    };
    render(<Harness schema={schema} initial={{}} />);
    expect(screen.getByRole('radio', { name: 'Not set' })).toBeChecked();

    await user.click(screen.getByRole('radio', { name: 'Nothing' }));
    expect(emitted()).toBe('{"x":null}');
    expect(screen.getByRole('radio', { name: 'Nothing' })).toBeChecked();
  });

  it.each([
    ['checkboxes', undefined, 'checkbox', 'aria-checked'],
    ['chips', 'chips', 'button', 'aria-pressed'],
  ] as const)(
    'tells an empty multi-choice drawn as %s from one not set',
    async (_name, control, role, mark) => {
      const user = userEvent.setup();
      render(<Harness schema={orNull({ ...COLOURS, control })} initial={{ x: null }} />);
      const option = (name: string): HTMLElement => screen.getByRole(role, { name });
      expect(names(role)).toEqual(['Not set', 'red', 'green', 'blue']);
      expect(option('Not set')).toHaveAttribute(mark, 'true');

      await user.click(option('green'));
      expect(emitted()).toBe('{"x":["green"]}');
      expect(option('Not set')).toHaveAttribute(mark, 'false');

      await user.click(option('green'));
      expect(emitted()).toBe('{"x":[]}');
      expect(option('Not set')).toHaveAttribute(mark, 'false');

      await user.click(option('Not set'));
      expect(emitted()).toBe('{}');
      expect(option('Not set')).toHaveAttribute(mark, 'true');

      await user.click(option('Not set'));
      expect(emitted()).toBe('{"x":[]}');
    },
  );

  it('tells an empty list from one not set', async () => {
    const user = userEvent.setup();
    render(<Harness schema={orNull(TEXTS)} initial={{}} />);
    const notSet = screen.getByRole('checkbox', { name: 'Not set' });
    expect(notSet).toBeChecked();
    expect(screen.queryByText('No items')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add item' }));
    expect(emitted()).toBe('{"x":[""]}');
    expect(notSet).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Remove Item 1' }));
    expect(emitted()).toBe('{"x":[]}');
    expect(screen.getByText('No items')).toBeInTheDocument();
    expect(notSet).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await user.click(notSet);
    expect(emitted()).toBe('{}');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByText('No items')).not.toBeInTheDocument();
  });

  it('tells an empty map from one not set', async () => {
    const user = userEvent.setup();
    render(<Harness schema={orNull(TEXT_MAP)} initial={{ x: null }} />);
    const notSet = screen.getByRole('checkbox', { name: 'Not set' });
    expect(notSet).toBeChecked();
    expect(screen.queryByText('No entries')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    await user.type(screen.getByRole('textbox', { name: 'Key 1' }), 'a');
    expect(emitted()).toBe('{"x":{"a":""}}');
    expect(notSet).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Remove entry 1' }));
    expect(emitted()).toBe('{"x":{}}');
    expect(screen.getByText('No entries')).toBeInTheDocument();
    expect(notSet).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    await user.click(notSet);
    expect(emitted()).toBe('{}');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByText('No entries')).not.toBeInTheDocument();

    await user.click(notSet);
    expect(emitted()).toBe('{"x":{}}');
    expect(screen.getByText('No entries')).toBeInTheDocument();
  });

  it.each([
    ['absent', {}],
    ['null', { x: null }],
  ])(
    'draws the fields of a group that is %s under Not set, and returns to it',
    async (_state, initial) => {
      const user = userEvent.setup();
      const schema = orNull(GROUP);
      render(<Harness schema={schema} initial={initial} />);
      const group = within(screen.getByRole('group', { name: 'Field' }));
      const notSet = group.getByRole('checkbox', { name: 'Not set' });
      const size = group.getByRole('spinbutton', { name: 'Size' });
      expect(notSet).toBeChecked();

      await user.type(size, '3');
      expect(emitted()).toBe('{"x":{"kind":"box","size":3}}');
      expect(notSet).not.toBeChecked();

      await user.clear(size);
      expect(emitted()).toBe('{"x":{"kind":"box"}}');
      expect(notSet).not.toBeChecked();
      expect(validateAgainstSchema(schema, { x: { kind: 'box' } })).not.toEqual({});

      await user.click(notSet);
      expect(emitted()).toBe('{}');
      expect(notSet).toBeChecked();
      expect(size).toBeInTheDocument();
      expect(validateAgainstSchema(schema, {})).toEqual({});
    },
  );

  it('sets a group with its fixed values once Not set is unticked', async () => {
    const user = userEvent.setup();
    render(<Harness schema={orNull(GROUP)} initial={{}} />);

    await user.click(screen.getByRole('checkbox', { name: 'Not set' }));
    expect(emitted()).toBe('{"x":{"kind":"box"}}');
  });

  it('offers no Not set for a group at the root of the form', () => {
    render(<Harness schema={{ anyOf: [GROUP, { type: 'null' }] }} initial={undefined} />);
    expect(screen.getByRole('spinbutton', { name: 'Size' })).toBeInTheDocument();
    expect(screen.queryByText('Not set')).not.toBeInTheDocument();
  });

  it('returns a value of several kinds to Not set', async () => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: { x: { anyOf: [...TEXT_OR_LIST, { type: 'null' }], title: 'Field' } },
    };
    render(<Harness schema={schema} initial={{ x: null }} />);
    const picker = screen.getByRole('combobox', { name: 'Variant' });
    expect(picker).toHaveTextContent('Not set');

    await user.click(picker);
    expect(names('option')).toEqual(['Not set', 'Text', 'List of text']);
    await user.click(screen.getByRole('option', { name: 'List of text' }));
    expect(emitted()).toBe('{"x":[]}');

    await user.click(picker);
    await user.click(screen.getByRole('option', { name: 'Not set' }));
    expect(emitted()).toBe('{}');
    expect(picker).toHaveTextContent('Not set');
    expect(screen.queryByRole('button', { name: 'Add item' })).not.toBeInTheDocument();
  });

  it.each([
    ['a choice', { enum: ['first', 'last'] }],
    ['a multi-choice', COLOURS],
    ['a list', TEXTS],
    ['a map', TEXT_MAP],
    ['a group', GROUP],
    ['a value of several kinds', { anyOf: TEXT_OR_LIST }],
  ] satisfies [string, JsonSchema][])(
    'offers no Not set for %s that is required',
    (_name, shape) => {
      render(<Harness schema={orNull(shape, ['x'])} initial={{}} />);
      expect(screen.queryByText('Not set')).not.toBeInTheDocument();
    },
  );
});
