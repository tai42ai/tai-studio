/**
 * FieldNode's memo invariant: editing one field re-renders only that field's
 * own subtree, never a sibling's — so the render work of a keystroke is bounded
 * and does not scale with the number of sibling fields on the form.
 *
 * Each field is rendered through an injected expression door (SchemaForm's real
 * host-injection seam, the same one `jq-door.test.tsx` drives). A door only
 * renders when its FieldNode subtree renders, so counting door renders per field
 * is the observable proxy for FieldNode renders: a sibling the `memo` skips never
 * re-renders its door. The test types into one field and asserts every sibling's
 * door stays at its mount count (0 further renders) while the edited field's grows
 * one render per character.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, StrictMode, useState } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import { FormReadyHost } from '../testing';
import type { ExpressionFieldProps } from './context';
import { defaultValueForSchema } from './default-value';
import { FormReadyScope, useFormReadiness } from './form-readiness';
import { type CompletionProvider, SchemaForm } from './SchemaForm';
import type { JsonSchema } from './types';
import { validateAgainstSchema } from './validate';

/** Every door render, in order, tagged by the field label it rendered for. */
const renders: string[] = [];

beforeEach(() => {
  renders.length = 0;
});

/** The injected door double: records each render and edits through `onChange`. */
function DoorDouble(props: ExpressionFieldProps): ReactNode {
  renders.push(props.label);
  return (
    <textarea
      data-testid="expression-door"
      aria-label={props.label}
      value={props.value}
      onChange={(event) => {
        props.onChange(event.target.value);
      }}
    />
  );
}

function renderCount(label: string): number {
  return renders.filter((entry) => entry === label).length;
}

/** Eight sibling string fields, each an expression door, named phonetically. */
const FIELD_NAMES = [
  'alpha',
  'bravo',
  'charlie',
  'delta',
  'echo',
  'foxtrot',
  'golf',
  'kilo',
] as const;

const EIGHT_FIELDS: JsonSchema = {
  type: 'object',
  properties: Object.fromEntries(
    FIELD_NAMES.map((name) => [
      name,
      { type: 'string', title: name, 'x-tai42-expression': { language: 'jq' } },
    ]),
  ),
  required: [...FIELD_NAMES],
};

/** A controlled form owning the emitted value, as a real caller does. */
function Harness(): ReactNode {
  const [value, setValue] = useState<unknown>({});
  return (
    <FormReadyHost>
      <SchemaForm
        schema={EIGHT_FIELDS}
        value={value}
        onChange={setValue}
        expressionField={DoorDouble}
      />
    </FormReadyHost>
  );
}

/** Characters typed into the one edited field. */
const TYPED = 'abcd';

/**
 * Type `TYPED` into the `alpha` field and assert the render bound: `alpha`'s door
 * renders once per character (twice under StrictMode's double-invoke) and every
 * other field's door does not render again at all. `strictFactor` is React's
 * per-render invoke count for the wrapping mode.
 */
async function assertOnlyEditedFieldRerenders(strictFactor: number): Promise<void> {
  const user = userEvent.setup({ delay: null });
  expect(await screen.findAllByTestId('expression-door')).toHaveLength(FIELD_NAMES.length);

  const baseline = new Map(FIELD_NAMES.map((name) => [name, renderCount(name)]));
  await user.type(screen.getByRole('textbox', { name: 'alpha' }), TYPED);

  for (const name of FIELD_NAMES) {
    const added = renderCount(name) - (baseline.get(name) ?? 0);
    if (name === 'alpha') {
      expect(added).toBe(TYPED.length * strictFactor);
    } else {
      expect(added).toBe(0);
    }
  }
}

describe('FieldNode — sibling render isolation', () => {
  it('re-renders only the edited field, leaving its siblings untouched', async () => {
    render(<Harness />);
    await assertOnlyEditedFieldRerenders(1);
  });

  it('re-renders only the edited field under StrictMode double-invoke', async () => {
    render(
      <StrictMode>
        <Harness />
      </StrictMode>,
    );
    await assertOnlyEditedFieldRerenders(2);
  });
});

/** A controlled form that shows the value it holds. */
function ValueHarness({
  schema,
  initial,
  completionProvider,
}: {
  readonly schema: JsonSchema;
  readonly initial: unknown;
  readonly completionProvider?: CompletionProvider;
}): ReactNode {
  const [value, setValue] = useState<unknown>(initial);
  return (
    <>
      <FormReadyHost>
        <SchemaForm
          schema={schema}
          value={value}
          onChange={setValue}
          completionProvider={completionProvider}
        />
      </FormReadyHost>
      <output>{JSON.stringify(value)}</output>
    </>
  );
}

const held = (): unknown => JSON.parse(screen.getByRole('status').textContent);

describe('FieldNode — a text that holds line breaks', () => {
  const schema: JsonSchema = {
    type: 'object',
    properties: { body: { type: 'string', title: 'Body', maxLength: 40 } },
  };

  it.each([
    ['a plain form', undefined],
    ['a form with suggestions', () => Promise.resolve([])],
  ])('keeps them through an edit in %s', async (_, completionProvider) => {
    const user = userEvent.setup();
    render(
      <ValueHarness
        schema={schema}
        initial={{ body: 'one\ntwo' }}
        completionProvider={completionProvider}
      />,
    );
    await user.type(screen.getByLabelText('Body'), '!');
    expect(held()).toEqual({ body: 'one\ntwo!' });
    expect(screen.getByText('8 / 40')).toBeInTheDocument();
  });

  it('stays in the same box when an edit joins the last two lines', async () => {
    const user = userEvent.setup();
    render(<ValueHarness schema={schema} initial={{ body: 'one\ntwo' }} />);
    const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Body' });
    await user.click(box);
    box.setSelectionRange(4, 4);
    await user.keyboard('{Backspace}');
    expect(held()).toEqual({ body: 'onetwo' });
    expect(box).toBeInTheDocument();
    expect(box).toHaveFocus();
  });

  it('draws a text with no line break in the one-line box', () => {
    render(<ValueHarness schema={schema} initial={{ body: 'one' }} />);
    expect(screen.getByRole('textbox', { name: 'Body' }).tagName).toBe('INPUT');
  });
});

describe('FieldNode — a fixed value', () => {
  const schema = (required: readonly string[]): JsonSchema => ({
    type: 'object',
    properties: { mode: { const: 'fast', title: 'Mode' } },
    required,
  });

  it('is unset, set and cleared when it is optional', async () => {
    const user = userEvent.setup();
    render(<ValueHarness schema={schema([])} initial={{}} />);
    const box = screen.getByRole('checkbox', { name: /Mode/ });
    expect(screen.getByText('fast')).toBeInTheDocument();
    expect(box).not.toBeChecked();

    await user.click(box);
    expect(held()).toEqual({ mode: 'fast' });
    expect(box).toBeChecked();

    await user.click(box);
    expect(held()).toEqual({});
    expect(box).not.toBeChecked();
  });

  it.each([
    ['an object', { a: 1, b: [2] }, '{"b":[2],"a":1}'],
    ['a list', [1, { a: 2 }], '[1,{"a":2}]'],
  ])('is set while the form holds an equal copy of %s', (_kind, fixed, stored) => {
    const objectValued: JsonSchema = {
      type: 'object',
      properties: { mode: { const: fixed, title: 'Mode' } },
    };
    render(
      <ValueHarness schema={objectValued} initial={{ mode: JSON.parse(stored) as unknown }} />,
    );
    expect(screen.getByRole('checkbox', { name: /Mode/ })).toBeChecked();
  });

  it('shows the choice that equals the held object', () => {
    const choice: JsonSchema = {
      type: 'object',
      properties: { size: { enum: [{ w: 1 }, { w: 2 }], title: 'Size' } },
    };
    render(<ValueHarness schema={choice} initial={{ size: { w: 2 } }} />);
    expect(screen.getByRole('radio', { name: '{"w":2}' })).toBeChecked();
  });

  it('reads as unset while the form holds null', () => {
    const nullable: JsonSchema = {
      type: 'object',
      properties: { mode: { anyOf: [{ const: 'fast' }, { type: 'null' }], title: 'Mode' } },
    };
    render(<ValueHarness schema={nullable} initial={{ mode: null }} />);
    expect(screen.getByRole('checkbox', { name: /Mode/ })).not.toBeChecked();
  });

  it('shows what the form holds, read-only, when it is required', () => {
    const view = render(
      <FormReadyHost>
        <SchemaForm schema={schema(['mode'])} value={{ mode: 'fast' }} onChange={() => undefined} />
      </FormReadyHost>,
    );
    const box = screen.getByRole('textbox', { name: 'Mode' });
    expect(box).toHaveValue('fast');
    expect(box).toBeDisabled();
    view.rerender(
      <FormReadyHost>
        <SchemaForm schema={schema(['mode'])} value={{}} onChange={() => undefined} />
      </FormReadyHost>,
    );
    expect(box).toHaveValue('');
  });
});

describe('FieldNode — the first edit in an absent optional group', () => {
  const group = (required: Readonly<Record<string, JsonSchema>>): JsonSchema => ({
    type: 'object',
    properties: {
      target: {
        type: 'object',
        properties: { ...required, name: { type: 'string', title: 'Name' } },
        required: Object.keys(required),
      },
    },
  });

  // What the form fills in there is what it fills in where the group is required.
  it.each<[string, JsonSchema, Record<string, unknown>]>([
    ['a fixed value', { const: 'queue' }, { key: 'queue' }],
    ['a fixed value that may be null', { anyOf: [{ const: 'q' }, { type: 'null' }] }, { key: 'q' }],
    ['a choice of one, which stays to be made', { enum: ['queue'] }, {}],
  ])('fills in as a required group does: %s', async (_case, key, filled) => {
    const user = userEvent.setup();
    const optional = group({ key });
    expect(defaultValueForSchema({ ...optional, required: ['target'] })).toEqual({
      target: filled,
    });
    render(<ValueHarness schema={optional} initial={{}} />);
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'n');
    expect(held()).toEqual({ target: { ...filled, name: 'n' } });
  });
});

describe('FieldNode — a switch between kinds that share a limited field', () => {
  const NULL: JsonSchema = { type: 'null' };
  const kind = (title: string, own: string, level: JsonSchema): JsonSchema => ({
    type: 'object',
    title,
    properties: { level, [own]: { type: 'string' } },
    required: [own],
  });

  it.each<[string, JsonSchema, JsonSchema, unknown, unknown]>([
    ['a choice', { enum: ['a'] }, { enum: ['b', 'c'] }, 'a', { y: '' }],
    [
      'an optional choice',
      { anyOf: [{ enum: ['a', 'c'] }, NULL] },
      { anyOf: [{ enum: ['b', 'c'] }, NULL] },
      'a',
      { y: '' },
    ],
    [
      'an optional choice both allow',
      { anyOf: [{ enum: ['a', 'c'] }, NULL] },
      { anyOf: [{ enum: ['b', 'c'] }, NULL] },
      'c',
      { level: 'c', y: '' },
    ],
    ['a fixed value', { const: 'a' }, { const: 'b' }, 'a', { level: 'b', y: '' }],
    [
      'an optional fixed value',
      { anyOf: [{ const: 'a' }, NULL] },
      { anyOf: [{ const: 'b' }, NULL] },
      'a',
      { level: 'b', y: '' },
    ],
    [
      'an optional fixed value left empty',
      { anyOf: [{ const: 'a' }, NULL] },
      { anyOf: [{ const: 'b' }, NULL] },
      null,
      { level: null, y: '' },
    ],
    [
      'a choice with a default',
      { enum: ['a'] },
      { enum: ['b', 'c'], default: 'c' },
      'a',
      { level: 'c', y: '' },
    ],
  ])('holds a value the new kind allows: %s', async (_shape, first, second, held0, after) => {
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: { target: { anyOf: [kind('First', 'x', first), kind('Second', 'y', second)] } },
    };
    render(<ValueHarness schema={schema} initial={{ target: { level: held0, x: '1' } }} />);

    await user.click(screen.getByRole('combobox', { name: 'Variant' }));
    await user.click(await screen.findByRole('option', { name: 'Second' }));

    expect(held()).toEqual({ target: after });
  });

  it.each<[string, JsonSchema]>([
    ['declares the tag too', { kind: { type: 'string' }, name: { type: 'string', title: 'Name' } }],
    ['knows no tag', { name: { type: 'string', title: 'Name' } }],
  ])(
    'gives the tag of a kind that extends another schema, which %s',
    async (_words, properties) => {
      const user = userEvent.setup();
      const extending = (tag: string): JsonSchema => ({
        type: 'object',
        allOf: [{ $ref: '#/$defs/Pet' }],
        properties: { kind: { const: tag } },
        required: ['kind'],
      });
      const schema: JsonSchema = {
        $defs: { Pet: { type: 'object', properties: properties as Record<string, JsonSchema> } },
        type: 'object',
        properties: {
          target: {
            oneOf: [extending('cat'), extending('dog')],
            discriminator: { propertyName: 'kind' },
          },
        },
      };
      render(<ValueHarness schema={schema} initial={{ target: { kind: 'cat', name: 'n' } }} />);

      await user.click(screen.getByRole('combobox', { name: 'Kind' }));
      await user.click(await screen.findByRole('option', { name: 'dog' }));
      await user.type(screen.getByRole('textbox', { name: 'Name' }), 'x');

      expect(held()).toEqual({ target: { kind: 'dog', name: 'nx' } });
      expect(validateAgainstSchema(schema, held() as Record<string, unknown>)).toEqual({});
    },
  );
});

describe('FieldNode — a number under a text that is no number', () => {
  const schema: JsonSchema = {
    type: 'object',
    properties: { days: { type: 'integer', title: 'Days' } },
  };

  function NumberHost(): ReactNode {
    const [value, setValue] = useState<unknown>({ days: 30 });
    const readiness = useFormReadiness();
    return (
      <>
        <FormReadyScope value={readiness.hold}>
          <SchemaForm schema={schema} value={value} onChange={setValue} />
        </FormReadyScope>
        {[{}, { days: 7 }].map((next) => (
          <button
            key={JSON.stringify(next)}
            onClick={() => {
              setValue(next);
            }}
          >
            {`Set to ${JSON.stringify(next)}`}
          </button>
        ))}
        <output>{`${JSON.stringify(value)} ${readiness.ready ? 'ready' : 'held'}`}</output>
      </>
    );
  }

  /** The box as a browser has it: a text that is no number reads as empty, and is told so. */
  function read(box: HTMLElement, badInput: boolean): void {
    Object.defineProperty(box, 'validity', { configurable: true, value: { badInput } });
    fireEvent.input(box, { target: { value: '' } });
  }

  it('keeps its value and holds the form, says so once left, and is unset once emptied', () => {
    render(<NumberHost />);
    const box = screen.getByRole('spinbutton', { name: 'Days' });
    read(box, true);
    expect(screen.getByRole('status')).toHaveTextContent('{"days":30} held');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.blur(box);
    expect(box).toHaveAccessibleDescription('Enter a number');
    expect(screen.getByRole('status')).toHaveTextContent('{"days":30} held');
    read(box, false);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('{} ready');
  });

  it.each([
    ['{}', null],
    ['{"days":7}', 7],
  ])('shows %s set from outside in its place', (next, shown) => {
    render(<NumberHost />);
    const box = screen.getByRole('spinbutton', { name: 'Days' });
    read(box, true);
    fireEvent.blur(box);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a number');
    fireEvent.click(screen.getByRole('button', { name: `Set to ${next}` }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(`${next} ready`);
    expect(box).toHaveValue(shown);
  });
});
