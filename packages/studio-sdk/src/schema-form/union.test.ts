import { describe, expect, it } from 'vitest';

import type { UnionVariant } from './field-model';
import { checkFormAnswer } from './form-answer-check';
import type { JsonSchema } from './types';
import { activeVariantIndex, keepDrawnVariant, shownVariantIndex } from './union';

const ROOT: JsonSchema = {
  $defs: {
    Text: {
      type: 'object',
      properties: { content: { type: 'string' }, id: { type: 'string' } },
      'x-tai42-templated-text': { language: 'jinja' },
    },
  },
};

function variants(...schemas: JsonSchema[]): UnionVariant[] {
  return schemas.map((schema, index) => ({
    label: `Option ${String(index + 1)}`,
    tag: undefined,
    schema,
  }));
}

describe('activeVariantIndex', () => {
  it('places an object value on an object variant listed after a scalar one', () => {
    const union = variants({ type: 'string' }, { $ref: '#/$defs/Text' });

    expect(activeVariantIndex({ content: '.a' }, union, undefined, ROOT)).toBe(1);
  });

  it('finds no variant for an object value when no variant takes an object', () => {
    const union = variants({ type: 'string' }, { type: 'integer' });

    expect(activeVariantIndex({ content: '.a' }, union, undefined, ROOT)).toBe(-1);
  });

  it('places a list on the list variant', () => {
    const union = variants({ type: 'string' }, { type: 'array', items: { type: 'string' } });

    expect(activeVariantIndex(['a'], union, undefined, ROOT)).toBe(1);
    expect(activeVariantIndex([], union, undefined, ROOT)).toBe(1);
  });

  describe('with several list variants', () => {
    const listOf = (items: JsonSchema): JsonSchema => ({ type: 'array', items });
    const named = (key: string): JsonSchema => ({
      type: 'object',
      properties: { [key]: { type: 'string' } },
      required: [key],
    });

    it.each<[string, JsonSchema, JsonSchema, unknown[]]>([
      ['whole numbers', { type: 'string' }, { type: 'integer' }, [1, 2]],
      ['numbers with a fraction', { type: 'integer' }, { type: 'number' }, [1, 2.5]],
      ['allowed values', { enum: ['a'] }, { enum: ['b'] }, ['b']],
      ['objects', named('url'), named('id'), [{ id: 'x' }]],
      ['an object of a referenced type', { type: 'string' }, { $ref: '#/$defs/Text' }, [{}]],
      ['lists', listOf({ type: 'string' }), listOf({ type: 'integer' }), [[1], [2]]],
      [
        'a choice of types',
        { type: 'string' },
        { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        [1, null],
      ],
      ['a wrapped type', { allOf: [{ type: 'string' }] }, { type: 'integer' }, [1, 2]],
      [
        'a wrapped referenced type',
        { allOf: [{ $ref: '#/$defs/Text' }] },
        { type: 'integer' },
        [1],
      ],
      ['any value', { type: 'string' }, {}, [1, 'a']],
    ])('places a list on the variant its entries fit: %s', (_, first, second, value) => {
      const union = variants(listOf(first), listOf(second));

      expect(activeVariantIndex(value, union, undefined, ROOT)).toBe(1);
    });

    it('places a list on the variant most of its entries fit, the first of equals', () => {
      const union = variants(listOf({ type: 'string' }), listOf({ type: 'integer' }));

      expect(activeVariantIndex([1, 'a', 2], union, undefined, ROOT)).toBe(1);
      expect(activeVariantIndex([1, 'a'], union, undefined, ROOT)).toBe(0);
      expect(activeVariantIndex([true], union, undefined, ROOT)).toBe(0);
      expect(activeVariantIndex([], union, undefined, ROOT)).toBe(0);
    });

    it('takes a row with no value yet as fitting any kind', () => {
      const union = variants(listOf({ type: 'string' }), listOf({ type: 'integer' }));

      expect(activeVariantIndex([undefined, 1], union, undefined, ROOT)).toBe(1);
    });
  });

  it('places a tagged object on the variant whose fixed values it holds', () => {
    const tagged = (kind: string): JsonSchema => ({
      type: 'object',
      properties: { kind: { const: kind }, name: { type: 'string' } },
      required: ['kind', 'name'],
    });
    const union = variants(tagged('first'), tagged('second'));

    expect(activeVariantIndex({ kind: 'first', name: 'n' }, union, undefined, ROOT)).toBe(0);
    expect(activeVariantIndex({ kind: 'second', name: 'n' }, union, undefined, ROOT)).toBe(1);
  });

  it('places an object by an equal copy of the object its variant fixes', () => {
    const fixing = (value: unknown): JsonSchema => ({
      type: 'object',
      properties: { key: { const: value } },
      required: ['key'],
    });
    const union = variants(fixing({ a: 1 }), fixing({ a: 2 }));

    expect(activeVariantIndex({ key: { a: 2 } }, union, undefined, ROOT)).toBe(1);
  });

  describe.each<[string, (schema: JsonSchema) => JsonSchema]>([
    ['in place', (schema) => schema],
    ['in a single-member allOf', (schema) => ({ allOf: [schema] })],
    ['beside null', (schema) => ({ anyOf: [schema, { type: 'null' }] })],
    ['in both', (schema) => ({ anyOf: [{ allOf: [schema] }, { type: 'null' }] })],
  ])('with the schema %s', (_place, wrap) => {
    const kind = (level: JsonSchema): JsonSchema => ({
      type: 'object',
      properties: { level: wrap(level), note: { type: 'string' } },
      required: ['note'],
    });

    it.each<[string, JsonSchema, JsonSchema]>([
      ['a choice', { enum: ['low', 'mid'] }, { enum: ['hot', 'cold'] }],
      ['a fixed value', { const: 'low' }, { const: 'hot' }],
      [
        'a union of fixed values',
        { anyOf: [{ const: 'low' }] },
        { oneOf: [{ const: 'hot' }, { const: 'cold' }] },
      ],
    ])('places an object by %s of its kind', (_limit, first, second) => {
      const union = variants(kind(first), kind(second));

      expect(activeVariantIndex({ level: 'low', note: 'n' }, union, undefined, ROOT)).toBe(0);
      expect(activeVariantIndex({ level: 'hot', note: 'n' }, union, undefined, ROOT)).toBe(1);
    });

    it('reads the fields, the tag and the items of the kind itself', () => {
      const first = wrap(kind({ const: 'low' }));
      const second = wrap(kind({ const: 'hot' }));
      const objects = variants(first, second);
      const lists = variants(
        wrap({ type: 'array', items: { type: 'string' } }),
        wrap({ type: 'array', items: { type: 'integer' } }),
      );

      expect(activeVariantIndex({ level: 'hot', note: 'n' }, objects, undefined, ROOT)).toBe(1);
      expect(activeVariantIndex({ level: 'hot', note: 'n' }, objects, 'level', ROOT)).toBe(1);
      expect(activeVariantIndex([1], lists, undefined, ROOT)).toBe(1);
      expect(
        activeVariantIndex(
          'b',
          variants(wrap({ const: 'a' }), wrap({ const: 'b' })),
          undefined,
          ROOT,
        ),
      ).toBe(1);
    });
  });

  describe('refuses a variant only on what its schema says', () => {
    const TEXT: JsonSchema = { type: 'string' };
    const WHOLE: JsonSchema = { type: 'integer' };
    const PET: JsonSchema = {
      type: 'object',
      properties: { name: TEXT, kind: TEXT },
      required: ['name', 'kind'],
    };
    const pet = (kind: string, own: string): JsonSchema => ({
      type: 'object',
      allOf: [PET],
      properties: { kind: { const: kind }, [own]: TEXT },
      required: ['kind', own],
    });
    const holding = (a: JsonSchema, more: JsonSchema = {}): JsonSchema => ({
      type: 'object',
      properties: { a },
      required: ['a'],
      ...more,
    });
    const scalar: JsonSchema = { anyOf: [TEXT, WHOLE] };

    it.each<[string, readonly JsonSchema[], unknown, number]>([
      ['a text beside a pattern', [{ ...TEXT, allOf: [{ pattern: '^a' }] }, WHOLE], 'abc', 0],
      ['a number beside a bound', [{ ...WHOLE, allOf: [{ minimum: 1 }] }, TEXT], 3, 0],
      [
        'a list beside a bound',
        [TEXT, { type: 'array', items: TEXT, allOf: [{ minItems: 1 }] }],
        ['a'],
        1,
      ],
      ['a text of a union', [{ type: 'array', items: scalar }, scalar], 'x', 1],
      ['a number of a union', [{ type: 'array', items: scalar }, scalar], 5, 1],
      ['a text where the variant is open', [{ type: 'array', items: TEXT }, {}], 'free', 1],
      ['a list where the variant is open', [{ type: 'array', items: TEXT }, {}], [1], 1],
      ['an object of a union', [TEXT, { anyOf: [holding(WHOLE), holding(TEXT)] }], { a: 'x' }, 1],
      ['a field of another type', [holding(WHOLE), holding(TEXT)], { a: 'x' }, 1],
      ['a field that is a list', [holding(TEXT), holding({ type: 'array' })], { a: [] }, 1],
      ['a missing field', [holding(TEXT, { required: ['a', 'b'] }), holding(TEXT)], { a: 'x' }, 1],
      [
        'a field the variant does not name',
        [holding(TEXT, { additionalProperties: false }), holding(TEXT)],
        { a: 'x', b: 'y' },
        1,
      ],
      [
        'nothing by a written `null` for the fields it does not name',
        [JSON.parse('{"type":"object","properties":{"a":{}},"additionalProperties":null}'), TEXT],
        { b: 1 },
        0,
      ],
      ['the values of a map', [{ additionalProperties: WHOLE }, {}], { a: 'x' }, 1],
      ['the entries of a tuple', [{ prefixItems: [TEXT, TEXT] }, {}], ['x', 5], 1],
      ['every part of an intersection', [{ allOf: [TEXT, { enum: ['a'] }] }, TEXT], 'b', 1],
    ])('%s', (_words, schemas, value, index) => {
      expect(activeVariantIndex(value, variants(...schemas), undefined, ROOT)).toBe(index);
    });

    it.each<[string, (schema: JsonSchema) => JsonSchema, string | undefined]>([
      ['in an allOf', (schema) => schema, undefined],
      ['in an allOf, by its discriminator', (schema) => schema, 'kind'],
      ['by a $ref', ({ allOf: _, ...own }) => ({ $ref: '#/$defs/Pet', ...own }), undefined],
      [
        'by a $ref, by its discriminator',
        ({ allOf: _, ...own }) => ({ $ref: '#/$defs/Pet', ...own }),
        'kind',
      ],
    ])('its own tag beside the schema it extends %s', (_words, extending, tag) => {
      const root: JsonSchema = {
        $defs: { Pet: PET, Dog: extending(pet('dog', 'bark')) },
      };
      const union = variants(extending(pet('cat', 'meow')), { $ref: '#/$defs/Dog' });

      const dog = { kind: 'dog', name: 'a', bark: 'b' };
      expect(activeVariantIndex(dog, union, tag, root)).toBe(1);
    });

    it('a tag of a union inside the union', () => {
      const pets = { oneOf: [pet('cat', 'meow'), pet('dog', 'bark')] };
      const union = variants(pets, holding(TEXT, { properties: { kind: { const: 'car' } } }));

      expect(activeVariantIndex({ kind: 'dog' }, union, 'kind', ROOT)).toBe(0);
      expect(activeVariantIndex({ kind: 'car' }, union, 'kind', ROOT)).toBe(1);
      expect(activeVariantIndex({ kind: 'bus' }, union, 'kind', ROOT)).toBe(-1);
    });

    it('prefers a variant that says what it takes to an open one', () => {
      expect(activeVariantIndex('x', variants({}, TEXT), undefined, ROOT)).toBe(1);
      expect(activeVariantIndex({ a: 'x' }, variants({}, holding(TEXT)), undefined, ROOT)).toBe(1);
    });

    it('opens a value no variant takes whole on the one it fits best', () => {
      const union = variants(holding(WHOLE), holding(TEXT, { required: ['a', 'b'] }));

      expect(activeVariantIndex({ a: 'x' }, union, undefined, ROOT)).toBe(1);
    });
  });

  describe('with a required field not given yet', () => {
    const TEXT: JsonSchema = { type: 'string' };
    const object = (
      properties: Record<string, JsonSchema>,
      required: string[] = Object.keys(properties),
    ): JsonSchema => ({ type: 'object', properties, required });
    const note = object({ kind: { const: 'note' }, text: TEXT });
    const link = object({ kind: { const: 'link' }, url: TEXT });
    const anything = object({ kind: { enum: ['note', 'link'] }, text: TEXT, url: TEXT }, []);
    const listOf = (items: JsonSchema): JsonSchema => ({ type: 'array', items });

    it.each<[string, readonly JsonSchema[], unknown, number]>([
      ['the fixed value it holds, before an open one', [note, link, anything], { kind: 'link' }, 1],
      ['the fixed value it holds, after an open one', [anything, note, link], { kind: 'link' }, 2],
      [
        'the fixed value it holds, beside one that all variants fix',
        [
          object({ version: { const: 1 }, kind: { enum: ['note', 'link'] } }),
          object({ version: { const: 1 }, kind: { const: 'note' }, text: TEXT }),
        ],
        { version: 1, kind: 'note' },
        1,
      ],
      [
        'the closest choice it is one of',
        [
          object({ format: { enum: ['csv', 'tsv', 'json'] } }),
          object({ format: { enum: ['csv', 'tsv'] }, delimiter: TEXT }),
        ],
        { format: 'csv' },
        1,
      ],
      ['a choice, before a variant open to all', [{}, note], { kind: 'note' }, 1],
      [
        'the fixed value it holds, with a part of it not filled',
        [
          object({ kind: { enum: ['pin', 'note'] }, at: { type: 'object' } }, []),
          object({ kind: { const: 'pin' }, at: object({ x: TEXT }) }),
        ],
        { kind: 'pin', at: {} },
        1,
      ],
      ['the fixed value its entries hold', [listOf(anything), listOf(note)], [{ kind: 'note' }], 1],
      [
        'the fixed value of a union inside a variant',
        [anything, { oneOf: [note, link] }],
        { kind: 'link' },
        1,
      ],
      [
        'the most fields it names',
        [object({ a: TEXT }), object({ a: TEXT, b: TEXT, c: TEXT })],
        { a: 'x', b: 'y' },
        1,
      ],
      [
        'the field it holds, not a choice beside it',
        [object({ url: TEXT, size: { enum: ['s', 'm'] } }), object({ id: TEXT, size: TEXT })],
        { id: 'x', size: 's' },
        1,
      ],
      [
        'nothing missing, of variants alike',
        [object({ a: TEXT, b: TEXT }), object({ a: TEXT })],
        { a: 'x' },
        1,
      ],
      [
        'nothing missing, of variants of one fixed value',
        [note, object({ kind: { const: 'note' } })],
        { kind: 'note' },
        1,
      ],
      [
        'the least missing in its entries',
        [listOf(object({ url: TEXT })), listOf(object({ id: TEXT }))],
        [{ id: 'x' }, { url: 'y' }, { id: 'z' }],
        1,
      ],
      [
        'its fixed value, once it is complete',
        [note, link, anything],
        { kind: 'note', text: 'x' },
        0,
      ],
      [
        'no refused field, whatever it holds',
        [note, object({ kind: TEXT }, [])],
        { kind: 'note', text: 5 },
        1,
      ],
    ])('opens a value by %s', (_words, schemas, value, index) => {
      expect(activeVariantIndex(value, variants(...schemas), undefined, ROOT)).toBe(index);
    });

    it('opens a tagged value on the variant its tag names, not on the open one', () => {
      const [first, second, open] = variants(note, link, anything) as [
        UnionVariant,
        UnionVariant,
        UnionVariant,
      ];
      const union = [{ ...first, tag: 'note' }, { ...second, tag: 'link' }, open];

      expect(activeVariantIndex({ kind: 'note' }, union, 'kind', ROOT)).toBe(0);
      expect(activeVariantIndex({ kind: 'link' }, union, 'kind', ROOT)).toBe(1);
      expect(activeVariantIndex({ text: 'x' }, union, 'kind', ROOT)).toBe(2);
    });

    it('reads a deep value of variants alike without asking the same of it again', () => {
      const group = (): JsonSchema => object({ in: listOf({ $ref: '#/$defs/Node' }), name: TEXT });
      const root: JsonSchema = { $defs: { Node: { anyOf: [group(), group(), group()] } } };
      let value: unknown = { in: [] };
      for (let depth = 0; depth < 30; depth += 1) value = { in: [value] };

      expect(activeVariantIndex(value, variants(group(), group()), undefined, root)).toBe(0);
    });
  });

  describe('with a required field that is hidden', () => {
    const TEXT: JsonSchema = { type: 'string' };
    const object = (
      properties: Record<string, JsonSchema>,
      required: string[],
      visibleWhen?: JsonSchema['visibleWhen'],
    ): JsonSchema => ({
      type: 'object',
      properties,
      required,
      ...(visibleWhen === undefined ? {} : { visibleWhen }),
    });
    const shownFor = (how: string): JsonSchema => ({
      ...TEXT,
      visibleWhen: { field: 'how', equals: how },
    });
    const call = object({ how: TEXT, number: TEXT }, ['number']);
    const mail = object({ how: TEXT, address: shownFor('mail') }, ['address']);
    const other = object({ how: TEXT, size: TEXT }, ['size']);

    /** The variant of `schemas` a value is in, as the schema itself. */
    const picked = (value: unknown, schemas: readonly JsonSchema[]): JsonSchema | undefined =>
      schemas[activeVariantIndex(value, variants(...schemas), undefined, ROOT)];

    describe.each(['anyOf', 'oneOf'] as const)('in %s', (union) => {
      describe.each<[string, readonly JsonSchema[]]>([
        ['last', [call, mail]],
        ['first', [mail, call]],
      ])('of the variant listed %s', (_order, shapes) => {
        it('does not count it as missing', () => {
          expect(picked({ how: 'visit' }, shapes)).toBe(mail);
          expect(picked({ how: 'mail', address: 'a' }, shapes)).toBe(mail);
          expect(picked({ how: 'call', number: '1' }, shapes)).toBe(call);
        });

        it('does not count it as missing in a union inside a variant', () => {
          const inner: JsonSchema = { [union]: shapes };

          expect(picked({ how: 'visit' }, [inner, other])).toBe(inner);
          expect(picked({ how: 'visit' }, [other, inner])).toBe(inner);
        });

        it.each<[string, (way: JsonSchema) => JsonSchema, (values: unknown) => unknown, string]>([
          ['the form', (way) => way, (values) => values, 'address'],
          [
            'a group',
            (way) => object({ home: way }, []),
            (values) => ({ home: values }),
            'home.address',
          ],
          [
            'a row',
            (way) => object({ home: { type: 'array', items: way } }, []),
            (values) => ({ home: [values] }),
            'home[0].address',
          ],
          [
            'a shape inside a shape',
            (way) => object({ home: { [union]: [other, way] } }, []),
            (values) => ({ home: values }),
            'home.address',
          ],
        ])('asks for it only where it is shown: %s', (_place, form, answer, path) => {
          const schema = form({ [union]: shapes });
          const errorsOf = (values: unknown): unknown =>
            checkFormAnswer(schema, answer(values)).errors;

          expect(errorsOf({ how: 'visit' })).toEqual({});
          expect(errorsOf({ how: 'mail', address: 'a' })).toEqual({});
          expect(errorsOf({ how: 'mail', address: '' })).toEqual({
            [path]: '"address" is required',
          });
          expect(errorsOf({ how: 'mail' })).not.toEqual({});
        });
      });
    });

    it('keeps a value in the variant that names its fields', () => {
      const phone = object({ how: TEXT, number: shownFor('phone'), note: TEXT }, ['number']);

      expect(picked({ how: 'phone', note: 'x' }, [phone, mail])).toBe(phone);
      expect(picked({ how: 'phone', note: 'x' }, [mail, phone])).toBe(phone);
    });

    it('does not count what is missing in a hidden group', () => {
      const box = object({ address: TEXT }, ['address'], { field: 'how', equals: 'mail' });
      const boxed = object({ how: TEXT, box }, []);
      const plain = object({ how: TEXT, box: { type: 'object' }, number: TEXT }, ['number']);

      expect(picked({ how: 'visit', box: {} }, [boxed, plain])).toBe(boxed);
      expect(picked({ how: 'visit', box: {} }, [plain, boxed])).toBe(boxed);
      expect(picked({ how: 'mail', box: {} }, [plain, boxed])).toBe(plain);
    });

    it('does not count as missing a field hidden with the field that shows it', () => {
      const by = (field: string, equals: string): JsonSchema => ({
        ...TEXT,
        visibleWhen: { field, equals },
      });
      const deep = object({ how: TEXT, via: by('how', 'mail'), box: by('via', 'x') }, ['box']);
      const flat = object({ how: TEXT, via: TEXT, number: TEXT }, ['number']);

      expect(picked({ how: 'visit', via: 'x' }, [flat, deep])).toBe(deep);
      expect(picked({ how: 'mail', via: 'x' }, [flat, deep])).toBe(flat);
    });

    it('counts a required field no property declares', () => {
      const undeclared = object({ how: TEXT }, ['number']);
      const complete = object({ how: TEXT }, []);

      expect(picked({ how: 'visit' }, [undeclared, complete])).toBe(complete);
    });
  });

  it('prefers the variant that knows a tag to one that does not', () => {
    const name: JsonSchema = { type: 'string' };
    const union = variants(
      { type: 'object', properties: { name }, required: ['name'] },
      { type: 'object', properties: { name, kind: { const: 'tagged' } }, required: ['name'] },
    );

    expect(activeVariantIndex({ kind: 'tagged', name: 'n' }, union, undefined, ROOT)).toBe(1);
    expect(activeVariantIndex({ name: 'n' }, union, undefined, ROOT)).toBe(0);
  });

  describe('with a discriminator whose tag allows several values', () => {
    const several = (key: string, ...tags: string[]): UnionVariant => ({
      label: key,
      tag: undefined,
      schema: {
        type: 'object',
        properties: { format: { enum: tags }, [key]: { type: 'string' } },
        required: ['format', key],
      },
    });
    const union: UnionVariant[] = [
      {
        label: 'fixed',
        tag: 'raw',
        schema: { type: 'object', properties: { format: { const: 'raw' } } },
      },
      several('delimiter', 'csv', 'tsv'),
      several('indent', 'json', 'yaml'),
    ];

    it.each([
      ['raw', 0],
      ['csv', 1],
      ['tsv', 1],
      ['json', 2],
      ['yaml', 2],
      ['other', -1],
    ])('recognises a variant by its value %s', (format, index) => {
      expect(activeVariantIndex({ format }, union, 'format', ROOT)).toBe(index);
    });

    it('reads a value with no tag yet as the variant whose fields it holds', () => {
      expect(activeVariantIndex({ indent: '2' }, union, 'format', ROOT)).toBe(2);
    });
  });
});

describe('shownVariantIndex', () => {
  const text = { type: 'object', properties: { text: { type: 'string' } } } as const;
  const note = { ...text, title: 'Note' };
  const unionOf = (...members: JsonSchema[]): Parameters<typeof shownVariantIndex>[1] => ({
    kind: 'union',
    variants: variants(...members),
    discriminator: undefined,
    members,
  });

  it('is the variant an object was drawn in, else the one it is in', () => {
    const union = unionOf(text, note);
    const value = { text: 'x' };
    expect(shownVariantIndex(value, union, ROOT)).toBe(0);

    keepDrawnVariant(value, union.members, 1);

    expect(shownVariantIndex(value, union, ROOT)).toBe(1);
    expect(shownVariantIndex({ ...value }, union, ROOT)).toBe(0);
  });

  it('is told apart by union where one value is in two', () => {
    const outer = unionOf(text, note);
    const inner = unionOf(note, text);
    const value = { text: 'x' };

    keepDrawnVariant(value, outer.members, 1);

    expect(shownVariantIndex(value, inner, ROOT)).toBe(0);
  });

  it.each(['x', 1, null, undefined])('is the one a value that is no object is in: %j', (value) => {
    const union = unionOf({ type: 'string' }, { type: 'integer' });
    const before = shownVariantIndex(value, union, ROOT);

    keepDrawnVariant(value, union.members, 1 - before);

    expect(shownVariantIndex(value, union, ROOT)).toBe(before);
  });
});
