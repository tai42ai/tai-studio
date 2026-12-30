import { describe, expect, it } from 'vitest';

import { checkFormAnswer } from './form-answer-check';
import type { JsonSchema } from './types';
import { validateAgainstSchema } from './validate';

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

  it('leaves an optional field nothing is filled in out of the answer, a no and a zero in it', () => {
    expect(checkFormAnswer(fields, emptied)).toEqual({
      answer: { agree: false, count: 0 },
      errors: {},
    });
  });

  it('leaves it out of an object, of the rows of a list and of the entries of a map', () => {
    const rows: JsonSchema = { type: 'array', items: fields };
    const map: JsonSchema = { type: 'object', additionalProperties: fields };
    const schema = form({ home: fields, rows, map });
    const filled = { home: emptied, rows: [emptied, { mail: '' }], map: { x: emptied } };
    const left = { agree: false, count: 0 };
    expect(checkFormAnswer(schema, filled)).toEqual({
      answer: { home: left, rows: [left, {}], map: { x: left } },
      errors: {},
    });
  });

  it('takes what a field that may be left unset holds for given, at any depth', () => {
    const orNull = (schema: JsonSchema): JsonSchema => ({ anyOf: [schema, { type: 'null' }] });
    const list: JsonSchema = { type: 'array', items: line };
    const map: JsonSchema = { type: 'object', additionalProperties: line };
    const none = { list: [], map: {}, group: {}, either: [] };
    const fieldsOf = form({
      list: orNull(list),
      map: orNull(map),
      group: orNull(form({ n: line })),
      either: { anyOf: [list, map, { type: 'null' }] },
    });
    for (const [schema, value] of [
      [fieldsOf, none],
      [form({ home: fieldsOf }), { home: none }],
      [form({ home: fieldsOf }, ['home']), { home: none }],
    ] as const) {
      expect(checkFormAnswer(schema, value)).toEqual({ answer: value, errors: {} });
    }
    const required = form({ list: orNull(list) }, ['list']);
    expect(checkFormAnswer(required, { list: [] }).errors).toEqual({
      list: '"list" is required',
    });
    const typed = form({ text: orNull(line), any: orNull({ type: 'object' }) });
    expect(checkFormAnswer(typed, { text: '', any: {} })).toEqual({ answer: {}, errors: {} });
  });

  it('takes a list of no item as given where it may be left unset, a list of blank items not', () => {
    const list: JsonSchema = { type: ['array', 'null'], items: line };
    const lists = form({ none: list, blank: list, some: list, unset: list });
    const value = { none: [], blank: ['', ' '], some: ['', 'a'] };
    const left = { none: [], some: ['', 'a'] };
    for (const required of [[], ['lists']]) {
      expect(checkFormAnswer(form({ lists }, required), { lists: value })).toEqual({
        answer: { lists: left },
        errors: {},
      });
    }
    expect(checkFormAnswer(form({ lists }), { lists: { blank: [''] } })).toEqual({
      answer: {},
      errors: {},
    });
    const group = { type: ['object', 'null'], properties: { blank: list } } as const;
    const map = { type: ['object', 'null'], additionalProperties: line } as const;
    const set = { group: { blank: [''] }, map: { b: '' } };
    expect(checkFormAnswer(form({ group, map }), set)).toEqual({
      answer: { group: {}, map: { b: '' } },
      errors: {},
    });
  });

  it('demands what a group that is set demands', () => {
    const home: JsonSchema = { anyOf: [form({ street: line }, ['street']), { type: 'null' }] };
    expect(checkFormAnswer(form({ home }), { home: {} }).errors).toEqual({
      'home.street': '"street" is required',
    });
    expect(checkFormAnswer(form({ home }), { home: { street: '' } }).errors).toEqual({
      'home.street': '"street" is required',
    });
    expect(checkFormAnswer(form({ home }), {})).toEqual({ answer: {}, errors: {} });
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
    const { errors } = checkFormAnswer(
      form({ mail: { type: 'string', format: 'email' } }, ['mail']),
      { mail: '' },
      { fieldWording },
    );
    expect(errors).toEqual({ mail: 'Enter an address first' });
  });

  it('answers a required typed list as it stands, each line judged on its own row', () => {
    const mails: JsonSchema = { type: 'array', items: { type: 'string', format: 'email' } };
    const typed = form({ names: { type: 'array', items: line, minItems: 2 }, mails }, [
      'names',
      'mails',
    ]);
    const filled = { names: ['', 'Ann ', ' '], mails: ['a@b.co', 'bad'] };
    const { answer, errors } = checkFormAnswer(typed, filled);
    expect(answer).toEqual(filled);
    expect(Object.keys(errors)).toEqual(['mails[1]']);
  });

  it.each<[string, JsonSchema, unknown]>([
    ['a text of spaces', line, '  '],
    ['an object', form({ n: line }), { n: ' ' }],
    ['a list of blank rows', { type: 'array', items: form({ n: line }) }, [{ n: '' }]],
    ['a map without entries', { type: 'object', additionalProperties: line }, {}],
    ['an object of no declared fields and no entries', { type: 'object' }, {}],
    ['a list of any items without one', { type: 'array' }, []],
  ])('reads %s nothing is filled in as not given', (_, v, value) => {
    expect(checkFormAnswer(form({ v }, ['v']), { v: value }).errors).toEqual({
      v: '"v" is required',
    });
    expect(checkFormAnswer(form({ v }), { v: value })).toEqual({ answer: {}, errors: {} });
    expect(validateAgainstSchema(form({ v }, ['v']), { v: value })).toEqual({});
  });

  it('takes a null for an answer where the schema does, and for a wrong value elsewhere', () => {
    const nullable: JsonSchema[] = [
      { type: ['string', 'null'] },
      { anyOf: [{ type: 'array', items: line }, { type: 'null' }] },
      { anyOf: [form({ n: line }), { type: 'null' }] },
    ];
    for (const v of nullable) {
      const group = form({ v, w: { type: ['string', 'null'] } }, ['v', 'w']);
      const filled = { v: null, w: null };
      expect(checkFormAnswer(group, filled)).toEqual({ answer: filled, errors: {} });
      expect(checkFormAnswer(form({ home: group }, ['home']), { home: filled }).errors).toEqual({});
    }
    expect(checkFormAnswer(form({ v: line }, ['v']), { v: null }).errors).toEqual({
      v: 'must not be null',
    });
  });

  it('names the fields a required object misses, itself where it demands none', () => {
    const v = form({ n: line, m: line }, ['n']);
    for (const value of [{}, { n: '' }, { n: '', m: ' ' }]) {
      expect(checkFormAnswer(form({ v }, ['v']), { v: value }).errors).toEqual({
        'v.n': '"n" is required',
      });
    }
  });

  it('demands what the member of a union the answer takes demands', () => {
    const member = (kind: string, required: string[]): JsonSchema =>
      form({ kind: { const: kind }, x: line }, ['kind', ...required]);
    const schema = form({ p: { anyOf: [member('a', ['x']), member('b', [])] } });
    expect(checkFormAnswer(schema, { p: { kind: 'a', x: '' } }).errors).toEqual({
      'p.x': '"x" is required',
    });
    expect(checkFormAnswer(schema, { p: { kind: 'b', x: '' } })).toEqual({
      answer: { p: { kind: 'b' } },
      errors: {},
    });
  });

  it('keeps an empty field that says which member of a union the answer is', () => {
    const names = {
      ...form({ n: { ...line, minLength: 3 }, a: line }),
      additionalProperties: false,
    };
    const codes = { ...form({ n: line, b: line }), additionalProperties: false };
    const filled = { p: { n: 'x', b: '' } };
    expect(checkFormAnswer(form({ p: { anyOf: [names, codes] } }), filled)).toEqual({
      answer: filled,
      errors: {},
    });
  });

  it('demands a required field that the form does not declare, and takes a blank one', () => {
    expect(checkFormAnswer(form({}, ['v']), {}).errors).toEqual({ v: '"v" is required' });
    expect(checkFormAnswer(form({}, ['v']), { v: '' })).toEqual({ answer: { v: '' }, errors: {} });
  });

  it('keeps a blank pick of a choice list and a list that is not of texts', () => {
    const lists = form(
      {
        picks: { type: 'array', items: { type: 'string', enum: [' ', 'a'] } },
        counts: { type: 'array', items: { type: 'integer' } },
      },
      ['picks', 'counts'],
    );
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
    expect(checkFormAnswer(schema, { v: ['', ' '] }).errors).toEqual({ v: '"v" is required' });
    expect(checkFormAnswer(schema, { v: ['', 'a'] }).errors).toEqual({});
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
  ])('demands a required field left empty in a filled object written as %s', (_, home) => {
    const schema: JsonSchema = { ...form({ home }), $defs: { address } };
    const filled = { home: { street: 'Elm', mails: ['a@b.co', 'bad'] } };
    expect(Object.keys(checkFormAnswer(schema, filled).errors)).toEqual(['home.mails[1]']);
    const missing = { home: { street: '', mails: ['a@b.co'] } };
    expect(checkFormAnswer(schema, missing).errors).toEqual({
      'home.street': '"street" is required',
    });
    const left = { home: { street: '', mails: [] } };
    expect(checkFormAnswer(schema, left)).toEqual({ answer: {}, errors: {} });
  });

  it('demands a required field left empty in the rows of a list something is filled in', () => {
    const homes = form({ homes: { type: 'array', items: address } });
    const { errors } = checkFormAnswer(homes, {
      homes: [{ street: 'Elm' }, { street: '', mails: ['a@b.co'] }, { street: '' }],
    });
    expect(errors).toEqual({
      'homes[1].street': '"street" is required',
      'homes[2].street': '"street" is required',
    });
    const blank = { homes: [{ street: '' }, { street: '', mails: [''] }] };
    expect(checkFormAnswer(homes, blank)).toEqual({ answer: {}, errors: {} });
  });

  it('demands a required field left empty in the entries of a map, never a blank pick', () => {
    const map = (entry: JsonSchema): JsonSchema =>
      form({ v: { type: 'object', additionalProperties: entry } }, ['v']);
    const row = form({ name: line, note: line }, ['name']);
    expect(checkFormAnswer(map(row), { v: { x: { name: '', note: 'a' } } }).errors).toEqual({
      'v.x.name': '"name" is required',
    });
    const picked = { v: { x: '' } };
    expect(checkFormAnswer(map({ type: 'string', enum: ['', 'a'] }), picked)).toEqual({
      answer: picked,
      errors: {},
    });
  });

  const map: JsonSchema = { type: 'object', additionalProperties: line };

  it('leaves an object of no declared fields as written', () => {
    const open = form({ any: { type: 'object' }, map });
    const filled = { any: { a: '' }, map: { b: '' } };
    expect(checkFormAnswer(open, filled)).toEqual({ answer: filled, errors: {} });
  });

  it.each<[string, JsonSchema, unknown]>([
    ['a free object', { type: 'object' }, { note: '', tags: [] }],
    ['a field that takes anything', true as unknown as JsonSchema, { note: '' }],
    ['a list without items', { type: 'array' }, ['', []]],
    ['a list of fixed positions', { type: 'array', prefixItems: [line], items: line }, ['', '']],
    ['keys by pattern', { type: 'object', patternProperties: { '^x': line } }, { x: '' }],
    ['an undeclared field', form({ n: line }), { zz: '' }],
  ])('takes a blank in %s, which no schema describes, for something filled in', (_, v, value) => {
    for (const required of [[], ['v']]) {
      const filled = { v: value };
      expect(checkFormAnswer(form({ v }, required), filled)).toEqual({
        answer: filled,
        errors: {},
      });
      const inside = form({ home: form({ v }, required) });
      expect(checkFormAnswer(inside, { home: filled })).toEqual({
        answer: { home: filled },
        errors: {},
      });
    }
  });

  it('keeps an optional map with a key, at any depth, and reads a required one of blanks as missing', () => {
    const v = { DEBUG: '' };
    const deep = form({ home: form({ v: map }), rows: { type: 'array', items: map } });
    const filled = { home: { v }, rows: [v] };
    expect(checkFormAnswer(deep, filled)).toEqual({ answer: filled, errors: {} });
    expect(checkFormAnswer(form({ v: map }, ['v']), { v }).errors).toEqual({
      v: '"v" is required',
    });
  });

  it('reads the parts of an object joined of several', () => {
    const v: JsonSchema = { allOf: [form({ a: line }), form({ b: line })] };
    expect(checkFormAnswer(form({ v }), { v: { a: '', b: '' } })).toEqual({
      answer: {},
      errors: {},
    });
    expect(checkFormAnswer(form({ v }, ['v']), { v: { a: '', b: '' } }).errors).toEqual({
      v: '"v" is required',
    });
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

  it('neither demands nor empties a hidden field, nor one it would show', () => {
    const shown = (field: string, equals: string): JsonSchema => ({
      type: 'string',
      visibleWhen: { field, equals },
    });
    const schema = form({ by: shown('top', 'x'), why: shown('by', ''), end: shown('why', '') }, [
      'by',
      'why',
      'end',
    ]);
    const filled = { by: '', why: '', end: '' };
    expect(checkFormAnswer(schema, filled)).toEqual({ answer: filled, errors: {} });
    expect(Object.keys(checkFormAnswer(schema, { ...filled, top: 'x' }).errors)).toEqual([
      'by',
      'why',
      'end',
    ]);
  });

  it('keeps an empty field whose being there shows another, judged as it stands', () => {
    const after = (rule: Record<string, unknown>): JsonSchema => ({
      ...line,
      visibleWhen: { field: 'by', ...rule },
    });
    const mail: JsonSchema = { type: 'string', format: 'email' };
    const lead = form({ by: { type: 'array', items: line }, more: after({ notEmpty: true }) });
    const filled = { by: [''], more: 'x' };
    expect(checkFormAnswer(lead, filled)).toEqual({ answer: filled, errors: {} });
    expect(checkFormAnswer(lead, { by: [] })).toEqual({ answer: {}, errors: {} });
    const why = form({ by: mail, why: after({ equals: '' }) });
    expect(Object.keys(checkFormAnswer(why, { by: '', why: 'x' }).errors)).toEqual(['by']);
  });

  it('neither demands a field its object hides nor takes it for one filled in', () => {
    const why: JsonSchema = { type: 'string', visibleWhen: { field: 'by', equals: 'o' } };
    const home = form({ by: line, why }, ['by', 'why']);
    const hidden = { home: { by: 'x', why: '' } };
    expect(checkFormAnswer(form({ home }), hidden).errors).toEqual({});
    const leftOver = { home: { by: '', why: 'x' } };
    expect(checkFormAnswer(form({ home }), leftOver).errors).toEqual({});
  });

  it('judges the fields shown inside an object by its values', () => {
    const why: JsonSchema = { type: 'string', visibleWhen: { field: 'by', equals: '' } };
    const inside = form({ home: form({ by: line, why, end: line }, ['why']) });
    expect(checkFormAnswer(inside, { home: { by: '', end: 'x' } }).errors).toEqual({
      'home.why': '"why" is required',
    });
  });

  it('demands a required field that an unanswered one shows', () => {
    const second: JsonSchema = { ...line, visibleWhen: { field: 'first', equals: null } };
    const pair = form({ first: line, second }, ['second']);
    expect(checkFormAnswer(pair, {}).errors).toEqual({ second: '"second" is required' });
    expect(checkFormAnswer(pair, { first: 'a' }).errors).toEqual({});
  });

  it('demands a required field that the picks of a list show', () => {
    const picks: JsonSchema = { type: 'array', items: { type: 'string', enum: ['a', 'b'] } };
    const why: JsonSchema = { ...line, visibleWhen: { field: 'picks', equals: ['a'] } };
    const listed = form({ picks, why }, ['why']);
    expect(checkFormAnswer(listed, { picks: ['a'] }).errors).toEqual({ why: '"why" is required' });
    expect(checkFormAnswer(listed, { picks: ['b'] }).errors).toEqual({});
  });

  it.each<[string, string[], object, object]>([
    ['would show another', ['why'], { equals: { x: 'q' } }, { x: 'q', y: '' }],
    ['would hide another', ['home'], { notEmpty: true }, { y: '' }],
  ])('keeps an empty field inside an object where leaving it out %s', (_, required, rule, home) => {
    const why: JsonSchema = { ...line, visibleWhen: { field: 'home', ...rule } };
    const grouped = form({ home: form({ x: line, y: line }), why }, required);
    expect(checkFormAnswer(grouped, { home }).answer).toEqual({ home });
    expect(checkFormAnswer(grouped, { home }).errors).not.toHaveProperty('why');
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

  it.each<[string, (row: JsonSchema) => JsonSchema]>([
    ['rows', (items) => ({ type: 'array', items })],
    ['rows or null', (items) => ({ anyOf: [{ type: 'array', items }, { type: 'null' }] })],
    ['rows of a union', (row) => ({ type: 'array', items: { anyOf: [row, form({ z: line })] } })],
  ])('reads each of the %s a fixed number of times, however long the list', (_, listOf) => {
    const reads = (count: number): number => {
      let read = 0;
      const row = (): object =>
        Object.defineProperty({ mail: '', tags: [] }, 'names', {
          enumerable: true,
          get: () => {
            read += 1;
            return ['a', ''];
          },
        });
      const v = Array.from({ length: count }, row);
      checkFormAnswer(form({ v: listOf({ ...fields, required: ['names'] }) }), { v });
      return read;
    };
    const perHundred = reads(200) - reads(100);
    expect(perHundred % 100).toBe(0);
    expect(reads(400) - reads(300)).toBe(perHundred);
  });

  it('judges a value that is no object as it is', () => {
    expect(checkFormAnswer(line, '')).toEqual({ answer: '', errors: {} });
  });
});
