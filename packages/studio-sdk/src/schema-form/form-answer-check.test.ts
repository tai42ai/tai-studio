import { describe, expect, it } from 'vitest';

import { checkFormAnswer } from './form-answer-check';
import type { JsonSchema } from './types';

const choice = { type: 'string', enum: ['a', 'b'] } as const;
const line = { type: 'string' } as const;

function form(properties: Record<string, JsonSchema>, required: string[] = []): JsonSchema {
  return { type: 'object', properties, required };
}

describe('checkFormAnswer', () => {
  const fields = form({
    mail: { type: 'string', format: 'email' },
    day: { type: 'string', format: 'date' },
    size: choice,
    tags: { type: 'array', items: choice, minItems: 2 },
    names: { type: 'array', items: { ...line, minLength: 2 }, minItems: 1 },
    agree: { type: 'boolean' },
    count: { type: 'integer' },
  });
  const emptied = {
    mail: '',
    day: '',
    size: '',
    tags: [],
    names: ['', '  '],
    agree: false,
    count: 0,
  };

  it('neither judges nor answers an optional field left empty', () => {
    expect(checkFormAnswer(fields, emptied)).toEqual({
      answer: { agree: false, count: 0 },
      errors: {},
    });
  });

  it('reads a required field left empty as missing, a no and a zero as answers', () => {
    const required = { ...fields, required: Object.keys(emptied) };
    expect(checkFormAnswer(required, emptied).errors).toEqual({
      mail: '"mail" is required',
      day: '"day" is required',
      size: '"size" is required',
      tags: '"tags" is required',
      names: '"names" is required',
    });
  });

  it("shows the field's required sentence, never its invalid one", () => {
    const fieldWording = { mail: { required: 'Enter an address first', invalid: 'Not one' } };
    const { errors } = checkFormAnswer({ ...fields, required: ['mail'] }, emptied, {
      fieldWording,
    });
    expect(errors).toEqual({ mail: 'Enter an address first' });
  });

  it('answers a typed list with its filled lines alone, and counts those', () => {
    const typed = form({ names: { type: 'array', items: line, minItems: 2 } });
    expect(checkFormAnswer(typed, { names: ['', 'Ann ', ' ', 'Bo'] })).toEqual({
      answer: { names: ['Ann ', 'Bo'] },
      errors: {},
    });
    expect(checkFormAnswer(typed, { names: ['Ann', ''] }).errors).toEqual({
      names: 'must have at least 2 item(s)',
    });
  });

  it("puts a line's error on the row it is typed in, blank rows before it or not", () => {
    const typed = form({
      mails: { type: 'array', items: { type: 'string', format: 'email' } },
      'mails[0]': { type: 'array', items: { type: 'string', format: 'email' } },
    });
    const { errors } = checkFormAnswer(typed, {
      mails: ['', 'a@b.co', '', 'bad'],
      'mails[0]': ['', 'bad'],
    });
    expect(Object.keys(errors).sort()).toEqual(['mails[0][1]', 'mails[3]']);
  });

  it('keeps a blank pick of a choice list and a list that is not of texts', () => {
    const lists = form({
      picks: { type: 'array', items: { type: 'string', enum: [' ', 'a'] } },
      counts: { type: 'array', items: { type: 'integer' } },
    });
    expect(checkFormAnswer(lists, { picks: [' '], counts: [0] })).toEqual({
      answer: { picks: [' '], counts: [0] },
      errors: {},
    });
  });

  const lines: JsonSchema = { type: 'array', items: line };

  it.each<[string, JsonSchema]>([
    ['a reference', { $ref: '#/$defs/lines' }],
    ['a reference to a reference', { $ref: '#/$defs/again' }],
    ['items by reference', { type: 'array', items: { $ref: '#/$defs/line' } }],
    ['type lists', { type: ['array', 'null'], items: { type: ['string', 'null'] } }],
    ['a union with null', { anyOf: [{ $ref: '#/$defs/lines' }, { type: 'null' }] }],
    ['a union of kinds', { anyOf: [{ $ref: '#/$defs/lines' }, { type: 'integer' }] }],
    ['a wrapper', { allOf: [{ $ref: '#/$defs/lines' }] }],
  ])('reads a typed list written with %s', (_, written) => {
    const schema: JsonSchema = {
      ...form({ v: written }, ['v']),
      $defs: { line, lines, again: { $ref: '#/$defs/lines' } },
    };
    expect(checkFormAnswer(schema, { v: ['', ' '] })).toEqual({
      answer: {},
      errors: { v: '"v" is required' },
    });
    expect(checkFormAnswer(schema, { v: ['', 'a'] })).toEqual({ answer: { v: ['a'] }, errors: {} });
  });

  const address = form(
    {
      mail: { type: 'string', format: 'email' },
      mails: { type: 'array', items: { type: 'string', format: 'email' } },
      street: line,
    },
    ['street'],
  );

  it.each<[string, JsonSchema]>([
    ['itself', address],
    ['a reference', { $ref: '#/$defs/address' }],
    ['a union', { anyOf: [{ $ref: '#/$defs/address' }, { type: 'integer' }] }],
  ])('holds an empty field inside an object written as %s for not answered', (_, home) => {
    const schema: JsonSchema = { ...form({ home }), $defs: { address } };
    expect(
      checkFormAnswer(schema, { home: { street: 'Elm', mail: '', mails: ['', 'a@b.co'] } }),
    ).toEqual({ answer: { home: { street: 'Elm', mails: ['a@b.co'] } }, errors: {} });
    expect(checkFormAnswer(schema, { home: { street: '', mails: [''] } })).toEqual({
      answer: {},
      errors: {},
    });
    expect(
      Object.keys(checkFormAnswer(schema, { home: { street: '', mails: ['', 'bad'] } }).errors),
    ).toEqual(['home.mails[1]', 'home.street']);
  });

  it('leaves a required object to its own fields', () => {
    const inside = form({ note: line });
    expect(checkFormAnswer(form({ home: inside }, ['home']), { home: { note: '' } })).toEqual({
      answer: { home: {} },
      errors: {},
    });
  });

  it('holds an empty field inside a list of objects for not answered, on its own row', () => {
    const homes = form({ homes: { type: 'array', items: { ...address, required: [] } } });
    const filled = { homes: [{ mail: '' }, { street: 'Elm', mails: ['', 'bad'] }] };
    const { answer, errors } = checkFormAnswer(homes, filled);
    expect(answer).toEqual({ homes: [{}, { street: 'Elm', mails: ['bad'] }] });
    expect(Object.keys(errors)).toEqual(['homes[1].mails[1]']);
  });

  it('leaves an object of no declared fields as written', () => {
    const open = form({
      any: { type: 'object' },
      map: { type: 'object', additionalProperties: line },
    });
    const filled = { any: { a: '' }, map: { b: '' } };
    expect(checkFormAnswer(open, filled)).toEqual({ answer: filled, errors: {} });
  });

  const named: JsonSchema = {
    oneOf: [
      { const: '', title: 'No preference' },
      { const: 'red', title: 'Red' },
    ],
  };
  const listed: JsonSchema = { type: 'string', enum: ['', 'red'] };

  it.each<[string, JsonSchema]>([
    ['named values', named],
    ['listed values', listed],
    ['a reference', { $ref: '#/$defs/choice' }],
    ['a union with null', { anyOf: [{ $ref: '#/$defs/choice' }, { type: 'null' }] }],
  ])('takes a blank the field offers as a choice for an answer, written as %s', (_, v) => {
    const $defs = { choice: listed };
    for (const required of [[], ['v']]) {
      const fieldsOf = form({ v }, required);
      const inside = form({ home: fieldsOf });
      expect(checkFormAnswer({ ...fieldsOf, $defs }, { v: '' })).toEqual({
        answer: { v: '' },
        errors: {},
      });
      expect(checkFormAnswer({ ...inside, $defs }, { home: { v: '' } })).toEqual({
        answer: { home: { v: '' } },
        errors: {},
      });
    }
  });

  const lineList: JsonSchema = { type: 'array', items: line };
  const home = form({ street: line, mails: lineList });

  // What is filled in, and what is sent, or `null` where the shown `why` is missing. An empty
  // text a rule compares is sent, so the answer door shows the same fields.
  it.each<
    [JsonSchema, Record<string, unknown>, Record<string, unknown>, Record<string, unknown> | null]
  >([
    [line, { equals: '' }, { by: '' }, null],
    [line, { equals: '' }, { by: '', why: 'x' }, { by: '', why: 'x' }],
    [line, { equals: '' }, { by: '1', why: 'x' }, { by: '1', why: 'x' }],
    [line, { equals: '' }, {}, {}],
    [line, { in: ['', '0'] }, { by: '' }, null],
    [line, { in: ['', '0'] }, { by: '', why: 'x' }, { by: '', why: 'x' }],
    [named, { equals: '' }, { by: '', why: 'x' }, { by: '', why: 'x' }],
    [line, { notEmpty: true }, { by: '' }, { by: '' }],
    [line, { notEmpty: true }, { by: ' ' }, null],
    [lineList, { notEmpty: true }, { by: ['', ' '] }, {}],
    [lineList, { notEmpty: true }, { by: ['', 'a'] }, null],
    [home, { notEmpty: true }, { by: {} }, { by: {} }],
    [home, { notEmpty: true }, { by: { street: '', mails: [''] } }, {}],
    [home, { notEmpty: true }, { by: { street: 'Elm' } }, null],
  ])('judges the fields shown by the values as filled: %j %j %j', (by, rule, filled, sent) => {
    const why: JsonSchema = { type: 'string', visibleWhen: { field: 'by', ...rule } };
    const { answer, errors } = checkFormAnswer(form({ by, why }, ['why']), filled);
    expect(errors).toEqual(sent === null ? { why: '"why" is required' } : {});
    if (sent !== null) expect(answer).toEqual(sent);
  });

  it('judges the fields shown inside an object by its values as filled', () => {
    const why: JsonSchema = { type: 'string', visibleWhen: { field: 'by', equals: '' } };
    const inside = form({ home: form({ by: line, why, end: line }, ['why']) });
    expect(checkFormAnswer(inside, { home: { by: '', end: 'x' } }).errors).toEqual({
      'home.why': '"why" is required',
    });
  });

  it('reads a range from a start shown by an empty field', () => {
    const day: JsonSchema = { type: 'string', format: 'date' };
    const range = form({
      by: line,
      start: { ...day, visibleWhen: { field: 'by', equals: '' } },
      end: { ...day, rangeStart: 'start' },
    });
    const filled = { by: '', start: '2026-07-10', end: '2026-07-01' };
    expect(checkFormAnswer(range, filled).errors).toEqual({
      end: 'must be on or after the start date',
    });
  });

  it('judges a value that is no object as it is', () => {
    expect(checkFormAnswer(line, '')).toEqual({ answer: '', errors: {} });
  });
});
