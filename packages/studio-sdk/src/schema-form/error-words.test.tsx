/** The host's own table of error sentences, at every door a form tells a person what is wrong. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { checkFormAnswer } from './form-answer-check';
import { FormReadyScope, useFormReadiness } from './form-readiness';
import { FORM_ERROR_WORDS, type FormErrorKind, type FormErrorWords } from './index';
import { SchemaForm, type SchemaFormProps } from './SchemaForm';
import { png, refuseTypedEntry, renderAttachmentForm } from './test-attachment-form';
import type { JsonSchema } from './types';
import { validateAgainstSchema } from './validate';

/** A table whose every sentence is its kind and the values it was given. */
const TOLD = Object.fromEntries(
  Object.keys(FORM_ERROR_WORDS).map((kind) => [
    kind,
    (values: object) => `${kind} ${JSON.stringify(values)}`,
  ]),
) as unknown as FormErrorWords;

const told = (kind: FormErrorKind, values: object = {}): string =>
  `${kind} ${JSON.stringify(values)}`;

const field = (schema: JsonSchema, ...required: string[]): JsonSchema => ({
  type: 'object',
  properties: { a: schema },
  required,
});

const TEMPLATED = field({ type: 'object', 'x-tai42-templated-text': { language: 'jinja' } });

describe('errorWords in the check of a form', () => {
  it.each<[string, JsonSchema, unknown, string, string]>([
    ['a missing field', field({ type: 'string' }, 'a'), {}, 'a', told('required', { name: 'a' })],
    [
      'a missing item',
      field({ type: 'array', items: { type: 'string' } }),
      { a: [undefined] },
      'a[0]',
      told('required', { name: 1 }),
    ],
    [
      'another type',
      field({ type: 'integer' }),
      { a: 'x' },
      'a',
      told('type', { type: 'integer', json: false }),
    ],
    [
      'another type in a free-form field',
      field({ type: 'object' }),
      { a: 1 },
      'a',
      told('type', { type: 'object', json: true }),
    ],
    ['a null', field({ type: 'string' }), { a: null }, 'a', told('null')],
    ['a pinned value', field({ const: 'x' }), { a: 'y' }, 'a', told('const', { value: 'x' })],
    ['a choice', field({ enum: ['x'] }), { a: 'y' }, 'a', told('enum')],
    [
      'a format',
      field({ type: 'string', format: 'email' }),
      { a: 'y' },
      'a',
      told('format', { format: 'email' }),
    ],
    ['a pattern', field({ type: 'string', pattern: '^x$' }), { a: 'y' }, 'a', told('pattern')],
    [
      'a pattern that cannot be read',
      field({ type: 'string', pattern: '(' }),
      { a: 'y' },
      'a',
      told('invalid_pattern'),
    ],
    [
      'a short text',
      field({ type: 'string', minLength: 3 }),
      { a: 'y' },
      'a',
      told('min_length', { min: 3 }),
    ],
    [
      'a long text',
      field({ type: 'string', maxLength: 1 }),
      { a: 'yy' },
      'a',
      told('max_length', { max: 1 }),
    ],
    [
      'a low number',
      field({ type: 'number', minimum: 5 }),
      { a: 1 },
      'a',
      told('minimum', { min: 5 }),
    ],
    [
      'a number at its excluded bound',
      field({ type: 'number', exclusiveMinimum: 0 }),
      { a: 0 },
      'a',
      told('exclusive_minimum', { min: 0 }),
    ],
    [
      'a high number',
      field({ type: 'number', maximum: 5 }),
      { a: 9 },
      'a',
      told('maximum', { max: 5 }),
    ],
    [
      'an integer past the exact ones',
      field({ type: 'integer' }),
      { a: 2 ** 60 },
      'a',
      told('integer_range', { min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER }),
    ],
    [
      'a short list',
      field({ type: 'array', items: { type: 'string' }, minItems: 2 }),
      { a: ['x'] },
      'a',
      told('min_items', { min: 2 }),
    ],
    [
      'a long list',
      field({ type: 'array', items: { type: 'string' }, maxItems: 1 }),
      { a: ['x', 'y'] },
      'a',
      told('max_items', { max: 1 }),
    ],
    [
      'an early date',
      field({ type: 'string', format: 'date', minDate: '2026-02-01' }),
      { a: '2026-01-01' },
      'a',
      told('min_date', { min: '2026-02-01' }),
    ],
    [
      'a late date',
      field({ type: 'string', format: 'date', maxDate: '2026-02-01' }),
      { a: '2026-03-01' },
      'a',
      told('max_date', { max: '2026-02-01' }),
    ],
    [
      'an excluded date',
      field({ type: 'string', format: 'date', unavailableDates: ['2026-02-01'] }),
      { a: '2026-02-01' },
      'a',
      told('date_unavailable'),
    ],
    [
      'a value over its cap',
      field({ type: 'string', contentEncoding: 'base64', contentMediaType: 'image/*' }),
      { a: 'AAAAAAAA' },
      'a',
      told('max_bytes', { source: { from: 'value' }, size: 6, max: 4 }),
    ],
    [
      'a value of no member',
      field({
        oneOf: [
          { type: 'object', properties: { k: { const: 'x' } }, required: ['k'] },
          { type: 'object', properties: { k: { const: 'y' } }, required: ['k'] },
        ],
        discriminator: { propertyName: 'k' },
      }),
      { a: { k: 'z' } },
      'a',
      told('variant'),
    ],
    [
      'a templated text of two sources',
      TEMPLATED,
      { a: { content: 'x', id: 'y' } },
      'a',
      told('templated_text', { problem: 'not_one_source' }),
    ],
    [
      'a templated text of an empty source',
      TEMPLATED,
      { a: { content: '' } },
      'a',
      told('templated_text', { problem: 'empty_source' }),
    ],
    [
      "a templated text's parameters",
      TEMPLATED,
      { a: { content: 'x', kwargs: 1 } },
      'a',
      told('templated_text', { problem: 'parameters' }),
    ],
  ])('tells %s by its kind and its values', (_case, schema, value, path, sentence) => {
    expect(validateAgainstSchema(schema, value, { errorWords: TOLD, maxUploadBytes: 4 })).toEqual({
      [path]: sentence,
    });
  });

  const RANGE: JsonSchema = {
    type: 'object',
    properties: {
      from: { type: 'string', format: 'date' },
      to: { type: 'string', format: 'date', rangeStart: 'from', minDays: 2, maxDays: 3 },
      fromTime: { type: 'string', format: 'time', timeOf: 'from' },
      toTime: { type: 'string', format: 'time', timeOf: 'to' },
    },
  };

  it.each<[string, Record<string, string>, string, string]>([
    [
      'its dates',
      { from: '2026-01-05', to: '2026-01-01' },
      'to',
      told('range_order', { by: 'date' }),
    ],
    [
      'its times',
      { from: '2026-01-05', to: '2026-01-05', fromTime: '10:00', toTime: '09:00' },
      'toTime',
      told('range_order', { by: 'time' }),
    ],
    [
      'its span',
      { from: '2026-01-01', to: '2026-01-09' },
      'to',
      told('range_span', { broken: 'max', days: 9, min: 2, max: 3 }),
    ],
    [
      'its short span',
      { from: '2026-01-01', to: '2026-01-01' },
      'to',
      told('range_span', { broken: 'min', days: 1, min: 2, max: 3 }),
    ],
  ])('tells a range broken by %s', (_case, value, path, sentence) => {
    expect(validateAgainstSchema(RANGE, value, { errorWords: TOLD })).toEqual({ [path]: sentence });
  });

  it("leaves a kind the host has no words for to the package's own sentence", () => {
    const errorWords: FormErrorWords = { ...FORM_ERROR_WORDS, pattern: () => 'Not a code.' };
    const schema: JsonSchema = {
      type: 'object',
      properties: { a: { type: 'string', pattern: '^x$' }, b: { type: 'string', format: 'uuid' } },
    };
    expect(validateAgainstSchema(schema, { a: 'y', b: 'y' }, { errorWords })).toEqual({
      a: 'Not a code.',
      b: 'must be a valid UUID',
    });
  });

  it("puts a field's own sentence first, then the host's", () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        own: { type: 'string', minLength: 3 },
        hosts: { type: 'string', minLength: 3 },
        gone: { type: 'string' },
        missing: { type: 'string' },
      },
      required: ['gone', 'missing'],
    };
    const options = {
      errorWords: TOLD,
      fieldWording: { own: { invalid: 'Longer, please.' }, gone: { required: 'Say it.' } },
    };
    expect(checkFormAnswer(schema, { own: 'x', hosts: 'x' }, options).errors).toEqual({
      own: 'Longer, please.',
      hosts: told('min_length', { min: 3 }),
      gone: 'Say it.',
      missing: told('required', { name: 'missing' }),
    });
  });
});

function Host({
  schema,
  start,
  ...props
}: { readonly schema: JsonSchema; readonly start: unknown } & Partial<SchemaFormProps>): ReactNode {
  const [value, setValue] = useState(start);
  const { hold } = useFormReadiness();
  return (
    <FormReadyScope value={hold}>
      <SchemaForm {...props} schema={schema} value={value} onChange={setValue} errorWords={TOLD} />
    </FormReadyScope>
  );
}

const alerts = (): (string | null)[] =>
  screen.getAllByRole('alert').map((alert) => alert.textContent);

describe('errorWords in the form itself', () => {
  it('tells a blank key, a repeated one and how many are not saved', async () => {
    const user = userEvent.setup();
    const map = field({ type: 'object', additionalProperties: { type: 'string' } });
    render(<Host schema={map} start={{ a: { x: '1' } }} />);
    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    expect(alerts()).toEqual([told('unsaved_keys', { blank: 1, duplicate: 0 }), told('blank_key')]);
    await user.type(screen.getByLabelText('Key 2'), 'x');
    expect(alerts()).toEqual([
      told('unsaved_keys', { blank: 0, duplicate: 1 }),
      told('duplicate_key'),
    ]);
  });

  it("tells a key's faults with what the field's words call a key", async () => {
    const user = userEvent.setup();
    const map = field({ type: 'object', additionalProperties: { type: 'string' } });
    const key = 'Language';
    render(<Host schema={map} start={{ a: { x: '1' } }} fieldWording={{ a: { keyLabel: key } }} />);
    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    expect(alerts()).toEqual([
      told('unsaved_keys', { key, blank: 1, duplicate: 0 }),
      told('blank_key', { key }),
    ]);
    for (const added of screen.getAllByLabelText(key).slice(1)) await user.type(added, 'x');
    expect(alerts()).toEqual([
      told('unsaved_keys', { key, blank: 0, duplicate: 1 }),
      told('duplicate_key', { key }),
    ]);
  });

  it.each([
    ['[1', 'json_syntax', undefined],
    ['[1]', 'json_type', { expected: 'object' }],
    ['null', 'json_type', { expected: 'not_null' }],
    ['{"n": 12345678901234567890}', 'json_number', { number: '12345678901234567890' }],
  ] as const)('tells why the JSON text %s is not taken', (text, kind, values) => {
    render(<Host schema={field({ type: 'object' })} start={{}} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
    const [sentence] = alerts();
    if (values === undefined) expect(sentence).toContain(`${kind} {"reason":`);
    else expect(sentence).toBe(told(kind, values));
  });

  it('tells a value typed in part, after the own sentence of the field', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { a: { type: 'number' }, b: { type: 'string', format: 'date' } },
    };
    render(<Host schema={schema} start={{}} fieldWording={{ b: { invalid: 'Pick a day.' } }} />);
    for (const label of ['a', 'b']) {
      const input = screen.getByLabelText(label);
      Object.defineProperty(input, 'validity', { value: { badInput: true } });
      fireEvent.blur(input);
    }
    expect(alerts()).toEqual([told('unfinished', { input: 'number' }), 'Pick a day.']);
  });

  const MEDIA = field({ type: 'string', contentEncoding: 'base64', contentMediaType: 'image/*' });
  const chosen = (name: string, type: string, body = 'x'): File => new File([body], name, { type });

  it('tells why a chosen, a pasted or a dropped file is not taken', async () => {
    const { container } = render(<Host schema={MEDIA} start={{}} maxUploadBytes={4} />);
    const input = container.querySelector('input[type="file"]');
    if (input === null) throw new Error('no file input');
    const choose = (...files: File[]): void => {
      fireEvent.change(input, { target: { files } });
    };
    choose(chosen('a.png', 'image/png', 'longer'));
    const source = { from: 'file', name: 'a.png' };
    await waitFor(() => {
      expect(alerts()).toEqual([told('max_bytes', { source, size: 6, max: 4 })]);
    });
    choose(chosen('a.png', 'text/plain'));
    await waitFor(() => {
      expect(alerts()).toEqual([
        told('media_type', { source, type: 'text/plain', accepted: 'image/*' }),
      ]);
    });
    fireEvent.change(screen.getByLabelText('Or paste a value'), { target: { value: 'AAAAAAAA' } });
    expect(alerts()).toEqual([told('max_bytes', { source: { from: 'paste' }, size: 6, max: 4 })]);
    choose(chosen('a.png', 'image/png'), chosen('b.png', 'image/png'));
    expect(alerts()).toEqual([told('one_file', { count: 2 })]);
  });

  it('tells a file the browser could not read, with its reason', async () => {
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(() => {
      throw new Error('gone');
    });
    const { container } = render(<Host schema={MEDIA} start={{}} />);
    const input = container.querySelector('input[type="file"]');
    if (input === null) throw new Error('no file input');
    fireEvent.change(input, { target: { files: [chosen('a.png', 'image/png')] } });
    await waitFor(() => {
      expect(alerts()).toEqual([told('file_unreadable', { name: 'a.png', reason: 'gone' })]);
    });
    vi.restoreAllMocks();
  });

  it('tells a file that gives no encoded value', async () => {
    vi.spyOn(FileReader.prototype, 'result', 'get').mockReturnValue('data:');
    const { container } = render(<Host schema={MEDIA} start={{}} />);
    const input = container.querySelector('input[type="file"]');
    if (input === null) throw new Error('no file input');
    fireEvent.change(input, { target: { files: [chosen('a.png', 'image/png')] } });
    await waitFor(() => {
      expect(alerts()).toEqual([told('file_not_encoded', { name: 'a.png' })]);
    });
    vi.restoreAllMocks();
  });

  it('tells a value that can never be whole', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    const schema: JsonSchema = {
      type: 'object',
      properties: { a: { type: 'array', items: { $ref: '#/$defs/Loop' } } },
      $defs: {
        Loop: {
          type: 'object',
          properties: { next: { $ref: '#/$defs/Loop' } },
          required: ['next'],
        },
      },
    };
    render(<Host schema={schema} start={{ a: [] }} />);
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    expect(alerts()).toEqual([told('no_finite_value')]);
    vi.restoreAllMocks();
  });

  it('tells that the suggestions could not be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    render(
      <Host
        schema={field({ type: 'string' })}
        start={{}}
        completionProvider={() => Promise.reject(new Error('down'))}
      />,
    );
    await user.type(screen.getByLabelText('a'), 'x');
    expect(await screen.findByText(told('suggestions_failed', { reason: 'down' }))).toBeVisible();
    vi.restoreAllMocks();
  });

  it('tells a failed upload and a typed attachment that is none', async () => {
    const user = userEvent.setup();
    const { at, fileInput } = renderAttachmentForm(undefined, undefined, TOLD);
    await user.upload(fileInput, png('a.png'));
    await at(0).refuse(new Error('too big'));
    expect(alerts()).toEqual([told('upload_failed', { name: 'a.png', reason: 'too big' })]);
    await refuseTypedEntry(user);
    expect(alerts()).toContain(told('attachment'));
  });

  it('tells the parameters a templated text leaves out, and a template that is not offered', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Host schema={TEMPLATED} start={{}} />);
    await user.click(screen.getByRole('button', { name: 'Add render parameters' }));
    await user.type(screen.getByLabelText('a render parameters value 1'), 'x');
    expect(alerts()).toEqual([told('parameter_unused', { position: 1 })]);
    await user.type(screen.getByLabelText('a render parameters key 1'), 'k');
    expect(alerts()).toEqual([told('parameters_unused', { source: 'inline' })]);
    unmount();

    render(<Host schema={TEMPLATED} start={{ a: { id: 'gone' } }} />);
    expect(alerts()).toEqual([told('template_unavailable', { id: 'gone' })]);
  });
});
