import { describe, expect, it } from 'vitest';

import type { JsonSchema } from './types';
import { validateAgainstSchema } from './validate';

describe('validateAgainstSchema', () => {
  it('flags a missing required field', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { name: { type: 'string' }, age: { type: 'integer' } },
      required: ['name'],
    };
    const errors = validateAgainstSchema(schema, {});
    expect(errors.name).toMatch(/required/);
    expect(errors.age).toBeUndefined();
  });

  it('accepts an absent optional null-union field (no value is valid)', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { nickname: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
    };
    expect(validateAgainstSchema(schema, {})).toEqual({});
    expect(validateAgainstSchema(schema, { nickname: null })).toEqual({});
  });

  it('accepts null for a const-null field and rejects everything else', () => {
    // The one shape whose null-acceptance is pinned BY the schema itself; the
    // seeded default (null) must validate, or the field is permanently invalid.
    const schema: JsonSchema = {
      type: 'object',
      properties: { tombstone: { const: null } },
      required: ['tombstone'],
    };
    expect(validateAgainstSchema(schema, { tombstone: null })).toEqual({});
    const errors = validateAgainstSchema(schema, { tombstone: 'x' });
    expect(errors.tombstone).toMatch(/must equal/);
  });

  it('takes an equal copy of an object that is a fixed value or a choice, and no other', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { mode: { const: { a: 1, b: [2] } }, size: { enum: [{ w: 1 }, { w: 2 }] } },
    };
    expect(validateAgainstSchema(schema, { mode: { b: [2], a: 1 }, size: { w: 2 } })).toEqual({});
    expect(validateAgainstSchema(schema, { mode: { a: 1 }, size: { w: 3 } })).toEqual({
      mode: 'must equal {"a":1,"b":[2]}',
      size: 'must be one of the allowed values',
    });
  });

  it('flags a type mismatch on a number field', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { age: { type: 'integer' } },
      required: ['age'],
    };
    const errors = validateAgainstSchema(schema, { age: 'not a number' });
    expect(errors.age).toMatch(/integer/);
  });

  it('flags an out-of-enum value and a bad email format', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        color: { enum: ['red', 'green'] },
        email: { type: 'string', format: 'email' },
      },
      required: ['color', 'email'],
    };
    const errors = validateAgainstSchema(schema, { color: 'purple', email: 'nope' });
    expect(errors.color).toBeDefined();
    expect(errors.email).toMatch(/email/);
  });

  it('accepts any JSON for a free-form (any) field', () => {
    // A property with no declared type is a free-form JSON field: any JSON value
    // passes, so no error is raised for it.
    const schema: JsonSchema = {
      type: 'object',
      properties: { anything: {} },
      required: ['anything'],
    };
    expect(validateAgainstSchema(schema, { anything: 42 }).anything).toBeUndefined();
    expect(validateAgainstSchema(schema, { anything: { a: 1 } }).anything).toBeUndefined();
  });

  it('enforces the container of a free-form json field', () => {
    // A property-less object is a json (object) field; a non-object value is flagged,
    // and a bare-array (json array) field rejects a non-array.
    const objectSchema: JsonSchema = {
      type: 'object',
      properties: { config: { type: 'object' } },
      required: ['config'],
    };
    expect(validateAgainstSchema(objectSchema, { config: 'nope' }).config).toMatch(/object/);
    expect(validateAgainstSchema(objectSchema, { config: { any: true } }).config).toBeUndefined();

    const arraySchema: JsonSchema = {
      type: 'object',
      properties: { items: { type: 'array' } },
      required: ['items'],
    };
    expect(validateAgainstSchema(arraySchema, { items: { not: 'an array' } }).items).toMatch(
      /array/,
    );
    expect(validateAgainstSchema(arraySchema, { items: [1, 2] }).items).toBeUndefined();
  });

  it('validates array items by index', () => {
    const schema: JsonSchema = {
      type: 'array',
      items: { type: 'integer' },
    };
    const errors = validateAgainstSchema(schema, [1, 'two', 3]);
    expect(errors['[1]']).toMatch(/integer/);
    expect(errors['[0]']).toBeUndefined();
  });

  it('routes a discriminated union to the active variant', () => {
    const schema: JsonSchema = {
      $defs: {
        Cat: {
          type: 'object',
          properties: { kind: { const: 'cat' }, lives: { type: 'integer' } },
          required: ['kind', 'lives'],
        },
        Dog: {
          type: 'object',
          properties: { kind: { const: 'dog' }, bark: { type: 'boolean' } },
          required: ['kind', 'bark'],
        },
      },
      discriminator: { propertyName: 'kind' },
      oneOf: [{ $ref: '#/$defs/Cat' }, { $ref: '#/$defs/Dog' }],
    };
    expect(validateAgainstSchema(schema, { kind: 'cat', lives: 9 })).toEqual({});
    const errors = validateAgainstSchema(schema, { kind: 'dog', bark: 'loud' });
    expect(errors.bark).toMatch(/true or false/);
  });
});

describe('validateAgainstSchema — media byte cap', () => {
  // A media-annotated string field, optionally pinning a per-field `contentMaxBytes`.
  const mediaSchema = (contentMaxBytes?: number): JsonSchema => ({
    type: 'object',
    properties: {
      avatar: {
        type: 'string',
        format: 'data-url',
        contentMediaType: 'image/*',
        ...(contentMaxBytes !== undefined ? { contentMaxBytes } : {}),
      },
    },
    required: ['avatar'],
  });

  it('flags a media value whose DECODED size exceeds contentMaxBytes', () => {
    // "aGVsbG8gd29ybGQ=" decodes to 11 bytes, over the 4-byte field cap.
    const errors = validateAgainstSchema(mediaSchema(4), { avatar: 'aGVsbG8gd29ybGQ=' });
    expect(errors.avatar).toMatch(/over the/i);
  });

  it('passes a media value under contentMaxBytes', () => {
    // "aGk=" decodes to 2 bytes, under the 4-byte cap.
    expect(validateAgainstSchema(mediaSchema(4), { avatar: 'aGk=' })).toEqual({});
  });

  it('measures a data-url value by its decoded body, not its character length', () => {
    // The 30-character string carries an 8-character base64 body decoding to 5 bytes.
    const value = { avatar: 'data:image/png;base64,aGVsbG8=' };
    expect(validateAgainstSchema(mediaSchema(5), value)).toEqual({});
    expect(validateAgainstSchema(mediaSchema(4), value).avatar).toMatch(/over the/i);
  });

  it('applies the maxUploadBytes option when the field pins no cap', () => {
    const errors = validateAgainstSchema(
      mediaSchema(),
      { avatar: 'aGVsbG8gd29ybGQ=' },
      { maxUploadBytes: 4 },
    );
    expect(errors.avatar).toMatch(/over the/i);
  });

  it('lets the field contentMaxBytes override a stingier maxUploadBytes option', () => {
    expect(
      validateAgainstSchema(
        mediaSchema(100),
        { avatar: 'aGVsbG8gd29ybGQ=' },
        { maxUploadBytes: 4 },
      ),
    ).toEqual({});
  });
});

describe('validateAgainstSchema — value/length/items bounds (parity with the server)', () => {
  it('enforces minLength and maxLength on a string', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { name: { type: 'string', minLength: 2, maxLength: 4 } },
    };
    expect(validateAgainstSchema(schema, { name: 'a' }).name).toMatch(/at least 2/);
    expect(validateAgainstSchema(schema, { name: 'abcde' }).name).toMatch(/at most 4/);
    expect(validateAgainstSchema(schema, { name: 'abc' })).toEqual({});
  });

  it('enforces a string pattern, and surfaces an uncompilable pattern loudly', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { code: { type: 'string', pattern: '^[A-Z]{3}$' } },
    };
    expect(validateAgainstSchema(schema, { code: 'abc' }).code).toMatch(/pattern/);
    expect(validateAgainstSchema(schema, { code: 'ABC' })).toEqual({});

    const broken: JsonSchema = {
      type: 'object',
      properties: { code: { type: 'string', pattern: '(' } },
    };
    expect(validateAgainstSchema(broken, { code: 'x' }).code).toMatch(/invalid pattern/);
  });

  it('enforces minimum and maximum on a number', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { count: { type: 'integer', minimum: 1, maximum: 3 } },
    };
    expect(validateAgainstSchema(schema, { count: 0 }).count).toMatch(/at least 1/);
    expect(validateAgainstSchema(schema, { count: 4 }).count).toMatch(/at most 3/);
    expect(validateAgainstSchema(schema, { count: 2 })).toEqual({});
  });

  it('refuses a number that is not above exclusiveMinimum', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        count: { anyOf: [{ type: 'integer', exclusiveMinimum: 0 }, { type: 'null' }] },
        rate: { type: 'number', exclusiveMinimum: 0 },
      },
    };
    expect(validateAgainstSchema(schema, { count: 0, rate: 0 })).toEqual({
      count: 'must be greater than 0',
      rate: 'must be greater than 0',
    });
    expect(validateAgainstSchema(schema, { count: 1, rate: 0.5 })).toEqual({});
    expect(validateAgainstSchema(schema, { count: null })).toEqual({});
  });

  it('enforces minItems and maxItems on an array', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { tags: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 2 } },
    };
    expect(validateAgainstSchema(schema, { tags: [] }).tags).toMatch(/at least 1/);
    expect(validateAgainstSchema(schema, { tags: ['a', 'b', 'c'] }).tags).toMatch(/at most 2/);
    expect(validateAgainstSchema(schema, { tags: ['a'] })).toEqual({});
  });

  it('does not stack a bound error on a wrong-typed value', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { count: { type: 'integer', minimum: 1 } },
      required: ['count'],
    };
    expect(validateAgainstSchema(schema, { count: 'nope' }).count).toMatch(/integer/);
  });
});

describe('validateAgainstSchema — date constraints', () => {
  const dateSchema = (extra: Partial<JsonSchema>): JsonSchema => ({
    type: 'object',
    properties: { day: { type: 'string', format: 'date', ...extra } },
  });

  it('enforces inclusive minDate and maxDate bounds', () => {
    const schema = dateSchema({ minDate: '2026-01-10', maxDate: '2026-01-20' });
    expect(validateAgainstSchema(schema, { day: '2026-01-09' }).day).toMatch(/on or after/);
    expect(validateAgainstSchema(schema, { day: '2026-01-21' }).day).toMatch(/on or before/);
    expect(validateAgainstSchema(schema, { day: '2026-01-10' })).toEqual({});
    expect(validateAgainstSchema(schema, { day: '2026-01-20' })).toEqual({});
  });

  it('rejects an unavailable day', () => {
    const schema = dateSchema({ unavailableDates: ['2026-01-15'] });
    expect(validateAgainstSchema(schema, { day: '2026-01-15' }).day).toMatch(/not an available/);
    expect(validateAgainstSchema(schema, { day: '2026-01-16' })).toEqual({});
  });

  it('rejects every date of an unavailable weekday, in any letter case', () => {
    const schema = dateSchema({ unavailableDates: ['saturday', 'Sunday'] });
    expect(validateAgainstSchema(schema, { day: '2026-01-17' }).day).toMatch(/not an available/);
    expect(validateAgainstSchema(schema, { day: '2026-01-18' }).day).toMatch(/not an available/);
    expect(validateAgainstSchema(schema, { day: '2026-01-19' })).toEqual({});
  });

  it('enforces a range as two date fields: ordering and inclusive span on the end field', () => {
    // The range is two ordinary date strings; the end field names its start field and
    // carries the span. Nothing is recombined — the facet reads the two plain values.
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        start: { type: 'string', format: 'date' },
        end: { type: 'string', format: 'date', rangeStart: 'start', minDays: 2, maxDays: 5 },
      },
    };
    // end before start
    expect(validateAgainstSchema(schema, { start: '2026-01-10', end: '2026-01-09' }).end).toMatch(
      /on or after the start/,
    );
    // span too short (same day = 1 day, below minDays 2)
    expect(validateAgainstSchema(schema, { start: '2026-01-10', end: '2026-01-10' }).end).toMatch(
      /at least 2 day/,
    );
    // span too long (10..16 inclusive = 7 days, above maxDays 5)
    expect(validateAgainstSchema(schema, { start: '2026-01-10', end: '2026-01-16' }).end).toMatch(
      /at most 5 day/,
    );
    // in-range (10..13 inclusive = 4 days)
    expect(validateAgainstSchema(schema, { start: '2026-01-10', end: '2026-01-13' })).toEqual({});
  });

  it('judges a range only while its start field is shown', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['one', 'two'] },
        start: { type: 'string', format: 'date', visibleWhen: { field: 'kind', equals: 'one' } },
        end: { type: 'string', format: 'date', rangeStart: 'start' },
      },
    };
    const values = { start: '2026-12-12', end: '2026-12-10' };
    expect(validateAgainstSchema(schema, { ...values, kind: 'two' })).toEqual({});
    expect(validateAgainstSchema(schema, { ...values, kind: 'one' }).end).toMatch(
      /on or after the start date/,
    );
  });

  it('judges no range whose start field is hidden with the field that shows it', () => {
    const day: JsonSchema = { type: 'string', format: 'date' };
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        kind: { type: 'string' },
        by: { type: 'string', visibleWhen: { field: 'kind', equals: 'one' } },
        start: { ...day, visibleWhen: { field: 'by', equals: 'x' } },
        end: { ...day, rangeStart: 'start' },
      },
    };
    const values = { by: 'x', start: '2026-12-12', end: '2026-12-10' };
    expect(validateAgainstSchema(schema, { ...values, kind: 'two' })).toEqual({});
    expect(Object.keys(validateAgainstSchema(schema, { ...values, kind: 'one' }))).toEqual(['end']);
  });
});

describe('validateAgainstSchema — multi-select', () => {
  const multi: JsonSchema = {
    type: 'object',
    properties: {
      tags: { type: 'array', items: { type: 'string', enum: ['a', 'b', 'c'] }, minItems: 1 },
    },
  };

  it('accepts a selection drawn from the option set', () => {
    expect(validateAgainstSchema(multi, { tags: ['a', 'c'] })).toEqual({});
  });

  it('rejects a value outside the option set', () => {
    expect(validateAgainstSchema(multi, { tags: ['a', 'z'] }).tags).toMatch(/allowed values/);
  });

  it('applies minItems to the selection', () => {
    expect(validateAgainstSchema(multi, { tags: [] }).tags).toMatch(/at least 1/);
  });
});

describe('validateAgainstSchema — conditional fields', () => {
  const schema: JsonSchema = {
    type: 'object',
    properties: {
      hasPet: { type: 'boolean' },
      // Required, but only when hasPet is true; hidden otherwise.
      petName: { type: 'string', minLength: 2, visibleWhen: { field: 'hasPet', equals: true } },
    },
    required: ['petName'],
  };

  it('does not require or validate a field hidden by its predicate', () => {
    // hasPet false → petName hidden → not required, and a stale value is not validated.
    expect(validateAgainstSchema(schema, { hasPet: false })).toEqual({});
    expect(validateAgainstSchema(schema, { hasPet: false, petName: 'x' })).toEqual({});
  });

  it('requires and validates the field when its predicate holds', () => {
    expect(validateAgainstSchema(schema, { hasPet: true }).petName).toMatch(/required/);
    expect(validateAgainstSchema(schema, { hasPet: true, petName: 'x' }).petName).toMatch(
      /at least 2/,
    );
    expect(validateAgainstSchema(schema, { hasPet: true, petName: 'Rex' })).toEqual({});
  });

  it('neither requires nor validates a field whose controlling field is hidden', () => {
    const chain: JsonSchema = {
      ...schema,
      properties: {
        ...schema.properties,
        tag: { type: 'string', minLength: 2, visibleWhen: { field: 'petName', equals: 'Rex' } },
      },
      required: ['petName', 'tag'],
    };
    expect(validateAgainstSchema(chain, { hasPet: false, petName: 'Rex' })).toEqual({});
    expect(validateAgainstSchema(chain, { hasPet: false, petName: 'Rex', tag: 'x' })).toEqual({});
    expect(Object.keys(validateAgainstSchema(chain, { hasPet: true, petName: 'Rex' }))).toEqual([
      'tag',
    ]);
  });
});

describe('validateAgainstSchema — per-field invalid wording', () => {
  const schema: JsonSchema = {
    type: 'object',
    properties: {
      email: { type: 'string', format: 'email' },
      code: { type: 'string', pattern: '^[A-Z]{3}$' },
      codeNote: { type: 'string', pattern: '^[a-z]+$' },
      count: { type: 'integer', minimum: 1 },
      tags: { type: 'array', items: { type: 'string', minLength: 2 } },
      address: {
        type: 'object',
        properties: { street: { type: 'string' }, zip: { type: 'string', pattern: '^\\d{5}$' } },
        required: ['street'],
      },
    },
    required: ['email', 'code'],
  };
  const fieldWording = {
    email: { invalid: 'Type your work address' },
    code: { invalid: 'Use three capital letters' },
    count: { invalid: 'Pick one or more' },
    tags: { invalid: 'Each tag needs two letters' },
    address: { invalid: 'Check the address' },
  };

  it("replaces a format, pattern or minimum error with the field's own sentence", () => {
    const errors = validateAgainstSchema(
      schema,
      { email: 'nope', code: 'abc', count: 0 },
      { fieldWording },
    );
    expect(errors.email).toBe('Type your work address');
    expect(errors.code).toBe('Use three capital letters');
    expect(errors.count).toBe('Pick one or more');
  });

  it('keeps the SDK word on a field with no invalid sentence, even one sharing a name prefix', () => {
    const errors = validateAgainstSchema(
      schema,
      { email: 'a@b.co', code: 'ABC', codeNote: 'ABC' },
      { fieldWording },
    );
    expect(errors.codeNote).toBe('must match the required pattern');
  });

  it('never replaces a missing required value, at the top level or inside the field', () => {
    const errors = validateAgainstSchema(schema, { address: { zip: '1' } }, { fieldWording });
    expect(errors.email).toBe('"email" is required');
    expect(errors.code).toBe('"code" is required');
    expect(errors['address.street']).toBe('"street" is required');
    expect(errors['address.zip']).toBe('Check the address');
  });

  it('replaces an error on an array item of the field', () => {
    const errors = validateAgainstSchema(
      schema,
      { email: 'a@b.co', code: 'ABC', tags: ['ok', 'x'] },
      { fieldWording },
    );
    expect(errors['tags[1]']).toBe('Each tag needs two letters');
    expect(errors['tags[0]']).toBeUndefined();
  });

  it('leaves a valid value without an error', () => {
    expect(
      validateAgainstSchema(schema, { email: 'a@b.co', code: 'ABC', count: 2 }, { fieldWording }),
    ).toEqual({});
  });

  it('never replaces the error of a pattern that cannot compile', () => {
    const withBadPattern: JsonSchema = {
      type: 'object',
      properties: { code: { type: 'string', pattern: '(?i)^abc$' } },
    };
    const errors = validateAgainstSchema(
      withBadPattern,
      { code: 'ABC' },
      { fieldWording: { code: { invalid: 'Enter abc' } } },
    );
    expect(errors.code).toBe('has an invalid pattern constraint');
  });

  it('replaces the ordering or span error on a date range end', () => {
    const range: JsonSchema = {
      type: 'object',
      properties: {
        from: { type: 'string', format: 'date' },
        to: { type: 'string', format: 'date', rangeStart: 'from', maxDays: 2 },
      },
    };
    const wording = { fieldWording: { to: { invalid: 'Pick a later end' } } };
    expect(validateAgainstSchema(range, { from: '2026-01-05', to: '2026-01-01' }, wording)).toEqual(
      { to: 'Pick a later end' },
    );
    expect(validateAgainstSchema(range, { from: '2026-01-01', to: '2026-01-05' }, wording)).toEqual(
      { to: 'Pick a later end' },
    );
  });

  describe('a property whose name contains a dot', () => {
    const dotted: JsonSchema = {
      type: 'object',
      properties: {
        a: { type: 'string', pattern: '^x$' },
        'a.b': { type: 'string', minLength: 3 },
      },
    };

    it('does not take the sentence of the field its name starts with', () => {
      const errors = validateAgainstSchema(
        dotted,
        { a: 'y', 'a.b': 'q' },
        { fieldWording: { a: { invalid: 'A sentence' } } },
      );
      expect(errors).toEqual({ a: 'A sentence', 'a.b': 'must be at least 3 character(s)' });
    });

    it('gets its own sentence whatever the order of the wording keys', () => {
      const expected = { a: 'A sentence', 'a.b': 'AB sentence' };
      expect(
        validateAgainstSchema(
          dotted,
          { a: 'y', 'a.b': 'q' },
          { fieldWording: { 'a.b': { invalid: 'AB sentence' }, a: { invalid: 'A sentence' } } },
        ),
      ).toEqual(expected);
      expect(
        validateAgainstSchema(
          dotted,
          { a: 'y', 'a.b': 'q' },
          { fieldWording: { a: { invalid: 'A sentence' }, 'a.b': { invalid: 'AB sentence' } } },
        ),
      ).toEqual(expected);
    });
  });
});

describe('validateAgainstSchema — per-field required wording', () => {
  const schema: JsonSchema = {
    type: 'object',
    properties: {
      email: { type: 'string' },
      code: { type: 'string', pattern: '^[A-Z]{3}$' },
      address: {
        type: 'object',
        properties: { street: { type: 'string' } },
        required: ['street'],
      },
      note: { type: 'string' },
    },
    required: ['email', 'code', 'address', 'note'],
  };

  it("shows the field's required sentence for its missing value, at the field or inside it", () => {
    const errors = validateAgainstSchema(
      schema,
      { address: {} },
      {
        fieldWording: {
          email: { required: 'Your email, please' },
          address: { required: 'Fill in the address' },
        },
      },
    );
    expect(errors.email).toBe('Your email, please');
    expect(errors['address.street']).toBe('Fill in the address');
  });

  it('keeps the SDK message for a field with no required sentence', () => {
    const errors = validateAgainstSchema(
      schema,
      {},
      { fieldWording: { email: { required: 'Your email, please' } } },
    );
    expect(errors.note).toBe('"note" is required');
  });

  it("never covers a missing value with the field's invalid sentence", () => {
    const errors = validateAgainstSchema(
      schema,
      { code: 'abc' },
      { fieldWording: { code: { required: 'Enter a code' }, email: { invalid: 'Not an email' } } },
    );
    expect(errors.email).toBe('"email" is required');
    expect(errors.code).toBe('must match the required pattern');
  });

  it('reads only a root property named exactly like the field', () => {
    const errors = validateAgainstSchema(
      schema,
      { email: 'a@b.co', code: 'ABC', note: 'x', address: {} },
      { fieldWording: { street: { required: 'Not this one' } } },
    );
    expect(errors['address.street']).toBe('"street" is required');
  });
});

describe('validateAgainstSchema — a property named like a built-in object member', () => {
  it('checks the bounds of a field named toString', () => {
    const field: JsonSchema = { type: 'string', minLength: 3 };
    const schema: JsonSchema = { type: 'object', properties: { toString: field } };
    expect(validateAgainstSchema(schema, { toString: 'x' })).toEqual({
      toString: 'must be at least 3 character(s)',
    });
  });

  it('checks the date range on an end field named constructor', () => {
    const end: JsonSchema = { type: 'string', format: 'date', rangeStart: 'from' };
    const schema: JsonSchema = {
      type: 'object',
      properties: Object.fromEntries<JsonSchema>([
        ['from', { type: 'string', format: 'date' }],
        ['constructor', end],
      ]),
    };
    expect(
      validateAgainstSchema(schema, { from: '2026-01-05', constructor: '2026-01-01' }),
    ).toEqual({ constructor: 'must be on or after the start date' });
  });

  it('reports the error of a field named __proto__ as its own key', () => {
    // JSON.parse keeps `__proto__` as an ordinary own key, as a schema and value from
    // the wire carry it.
    const schema = JSON.parse(
      '{"type":"object","properties":{"__proto__":{"type":"string"}}}',
    ) as JsonSchema;
    const errors = validateAgainstSchema(schema, JSON.parse('{"__proto__":5}'));
    expect(Object.keys(errors)).toEqual(['__proto__']);
    expect(Object.getOwnPropertyDescriptor(errors, '__proto__')?.value).toBe('must be a string');
  });

  it("puts the field's invalid sentence on a field named __proto__", () => {
    const schema = JSON.parse(
      '{"type":"object","properties":{"__proto__":{"type":"string","minLength":3}}}',
    ) as JsonSchema;
    const errors = validateAgainstSchema(schema, JSON.parse('{"__proto__":"x"}'), {
      fieldWording: JSON.parse('{"__proto__":{"invalid":"Three letters"}}') as Record<
        string,
        { invalid?: string }
      >,
    });
    expect(Object.getOwnPropertyDescriptor(errors, '__proto__')?.value).toBe('Three letters');
  });

  it('leaves an optional blank field named toString without an error', () => {
    const field: JsonSchema = { type: 'string' };
    expect(validateAgainstSchema({ type: 'object', properties: { toString: field } }, {})).toEqual(
      {},
    );
  });

  it('reports a required blank field named toString as required', () => {
    const field: JsonSchema = { type: 'string' };
    const schema: JsonSchema = {
      type: 'object',
      properties: { toString: field },
      required: ['toString'],
    };
    expect(validateAgainstSchema(schema, {})).toEqual({ toString: '"toString" is required' });
  });

  it("keeps the required message over the field's invalid sentence on a blank toString", () => {
    const field: JsonSchema = { type: 'string', minLength: 3 };
    const schema: JsonSchema = {
      type: 'object',
      properties: { toString: field },
      required: ['toString'],
    };
    expect(
      validateAgainstSchema(
        schema,
        {},
        { fieldWording: { toString: { invalid: 'Three letters' } } },
      ),
    ).toEqual({ toString: '"toString" is required' });
  });

  it('reports a required key named constructor that no property declares', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { a: { type: 'string' } },
      required: ['constructor'],
    };
    expect(validateAgainstSchema(schema, {})).toEqual({
      constructor: '"constructor" is required',
    });
  });

  it('hides a field whose visibleWhen reads a blank field named toString', () => {
    const field: JsonSchema = { type: 'string' };
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        toString: field,
        extra: { type: 'string', visibleWhen: { field: 'toString', notEmpty: true } },
      },
      required: ['extra'],
    };
    expect(validateAgainstSchema(schema, {})).toEqual({});
  });

  it('picks the union variant by the required keys the value itself holds', () => {
    const named: JsonSchema = { type: 'string' };
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        pick: {
          anyOf: [
            { type: 'object', properties: { toString: named }, required: ['toString'] },
            {
              type: 'object',
              properties: { b: { type: 'string', minLength: 2 } },
              required: ['b'],
            },
          ],
        },
      },
    };
    expect(validateAgainstSchema(schema, { pick: { b: 'xy' } })).toEqual({});
  });

  it('returns an ordinary object', () => {
    const errors = validateAgainstSchema(
      { type: 'object', properties: { a: { type: 'string' } } },
      { a: 1 },
    );
    expect(Object.getPrototypeOf(errors)).toBe(Object.prototype);
  });
});

describe('validateAgainstSchema — a range with times and a mixed range', () => {
  const timed: JsonSchema = {
    type: 'object',
    properties: {
      start: { type: 'string', format: 'date' },
      end: { type: 'string', format: 'date', rangeStart: 'start' },
      start_time: { type: 'string', format: 'time', timeOf: 'start' },
      end_time: { type: 'string', format: 'time', timeOf: 'end' },
    },
  };
  const sameDay = { start: '2026-03-01', end: '2026-03-01' };

  it('refuses a same-day earlier end time on the end time', () => {
    expect(
      validateAgainstSchema(timed, { ...sameDay, start_time: '10:00', end_time: '09:00' }),
    ).toEqual({ end_time: 'must be on or after the start time' });
  });

  it('compares the times as times, seconds included', () => {
    expect(
      validateAgainstSchema(timed, { ...sameDay, start_time: '09:00:30', end_time: '09:00:10' }),
    ).toEqual({ end_time: 'must be on or after the start time' });
    expect(
      validateAgainstSchema(timed, { ...sameDay, start_time: '09:00:00', end_time: '09:00' }),
    ).toEqual({});
  });

  it('leaves an earlier end time on a later end date alone', () => {
    expect(
      validateAgainstSchema(timed, {
        start: '2026-03-01',
        end: '2026-03-02',
        start_time: '10:00',
        end_time: '09:00',
      }),
    ).toEqual({});
  });

  it('lets the dates decide when a time is absent', () => {
    expect(validateAgainstSchema(timed, { ...sameDay, start_time: '10:00' })).toEqual({});
  });

  it("replaces the time order error with the end time's own words", () => {
    const wording = { fieldWording: { end_time: { invalid: 'Pick a later end time' } } };
    expect(
      validateAgainstSchema(timed, { ...sameDay, start_time: '10:00', end_time: '09:00' }, wording),
    ).toEqual({ end_time: 'Pick a later end time' });
  });

  it('orders a date start and a date-time end by their written dates', () => {
    const mixed: JsonSchema = {
      type: 'object',
      properties: {
        start: { type: 'string', format: 'date' },
        end: { type: 'string', format: 'date-time', rangeStart: 'start', maxDays: 2 },
      },
    };
    expect(
      validateAgainstSchema(mixed, { start: '2026-03-02', end: '2026-03-01T23:00:00Z' }),
    ).toEqual({ end: 'must be on or after the start date' });
    expect(
      validateAgainstSchema(mixed, { start: '2026-03-01', end: '2026-03-05T08:00:00Z' }),
    ).toEqual({ end: 'must span at most 2 day(s)' });
    expect(
      validateAgainstSchema(mixed, { start: '2026-03-01', end: '2026-03-02T08:00:00Z' }),
    ).toEqual({});
  });

  it('holds a date-time start and a date end on the same written date', () => {
    const mixed: JsonSchema = {
      type: 'object',
      properties: {
        start: { type: 'string', format: 'date-time' },
        end: { type: 'string', format: 'date', rangeStart: 'start' },
      },
    };
    expect(
      validateAgainstSchema(mixed, { start: '2026-03-01T18:00:00+02:00', end: '2026-03-01' }),
    ).toEqual({});
    expect(
      validateAgainstSchema(mixed, { start: '2026-03-02T01:00:00+02:00', end: '2026-03-01' }),
    ).toEqual({ end: 'must be on or after the start date' });
  });

  it('leaves a pair of two date-time ends to the answer door', () => {
    const instants: JsonSchema = {
      type: 'object',
      properties: {
        start: { type: 'string', format: 'date-time' },
        end: { type: 'string', format: 'date-time', rangeStart: 'start' },
      },
    };
    expect(
      validateAgainstSchema(instants, {
        start: '2026-03-02T10:00:00Z',
        end: '2026-03-01T09:00:00Z',
      }),
    ).toEqual({});
  });
});

describe('validateAgainstSchema — an empty text that would be sent', () => {
  it.each<[string, JsonSchema, RegExp]>([
    ['date', { type: 'string', format: 'date' }, /valid date/],
    ['time', { type: 'string', format: 'time' }, /valid time/],
    ['email', { type: 'string', format: 'email' }, /valid email/],
    ['pattern', { type: 'string', pattern: '^[a-z]+$' }, /required pattern/],
  ])('is checked: %s', (_, field, message) => {
    const schema: JsonSchema = { type: 'object', properties: { field }, required: ['field'] };
    expect(validateAgainstSchema(schema, { field: '' }).field).toMatch(message);
  });

  it('is fine where neither a format nor a pattern stands against it', () => {
    expect(validateAgainstSchema({ type: 'string' }, '')).toEqual({});
  });
});

describe('validateAgainstSchema — a time', () => {
  const time: JsonSchema = { type: 'string', format: 'time' };

  it.each(['09:30', '23:59:59', '09:30:15.250', '09:30:00Z', '09:30:00+02:00'])(
    'takes %s',
    (value) => {
      expect(validateAgainstSchema(time, value)).toEqual({});
    },
  );

  it.each(['9:30', '24:00', '09:60', '09:30:60', '09:30 pm', '09:30:00+25:00', '2026-03-01'])(
    'refuses %s',
    (value) => {
      expect(validateAgainstSchema(time, value)).toEqual({ '': 'must be a valid time (HH:MM)' });
    },
  );
});

describe('validateAgainstSchema — a list that several variants could take', () => {
  const list = (type: 'string' | 'integer'): JsonSchema => ({ type: 'array', items: { type } });
  const schema: JsonSchema = { anyOf: [list('string'), list('integer')] };

  it('checks the list by the kind its entries fit', () => {
    expect(validateAgainstSchema(schema, [1, 2])).toEqual({});
    expect(validateAgainstSchema(schema, ['a', 'b'])).toEqual({});
  });

  it('names the entry that breaks the kind most of them fit', () => {
    expect(validateAgainstSchema(schema, [1, 'b', 3])).toEqual({ '[1]': 'must be an integer' });
  });
});

describe('validateAgainstSchema — an integer past the exact range', () => {
  it.each([Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER])('takes %d', (value) => {
    expect(validateAgainstSchema({ type: 'integer' }, value)).toEqual({});
  });

  it.each([Number.MAX_SAFE_INTEGER + 1, Number.MIN_SAFE_INTEGER - 1])('refuses %d', (value) => {
    expect(validateAgainstSchema({ type: 'integer' }, value)['']).toBe(
      'must be between -9007199254740991 and 9007199254740991',
    );
  });

  it('leaves a number field as it is', () => {
    expect(validateAgainstSchema({ type: 'number' }, 1e21)).toEqual({});
  });
});

describe('validateAgainstSchema — how a pattern is read', () => {
  const errorOf = (pattern: string, value: string): string | undefined =>
    validateAgainstSchema({ type: 'string', pattern }, value)[''];

  it('reads the letters of any language', () => {
    for (const name of ['Ada', 'Zoë', 'Łukasz', 'Ольга', '美咲']) {
      expect(errorOf('^\\p{L}+$', name)).toBeUndefined();
    }
    expect(errorOf('^\\p{L}+$', 'Ada1')).toMatch(/required pattern/);
  });

  it('counts a character outside the basic plane once', () => {
    expect(errorOf('^.$', '😀')).toBeUndefined();
  });

  it('still reads a pattern with a needless escape', () => {
    expect(errorOf('^\\d{3}\\-\\d{4}$', '555-1234')).toBeUndefined();
    expect(errorOf('^\\d{3}\\-\\d{4}$', '5551234')).toMatch(/required pattern/);
  });
});

describe('validateAgainstSchema — a list item with no value', () => {
  const schema: JsonSchema = {
    type: 'object',
    properties: { rows: { type: 'array', items: {} } },
  };

  it('is flagged as missing', () => {
    expect(validateAgainstSchema(schema, { rows: [1, undefined] })).toEqual({
      'rows[1]': '"Item 2" is required',
    });
  });

  it("shows the field's required sentence", () => {
    const fieldWording = { rows: { required: 'Fill this in.' } };
    expect(validateAgainstSchema(schema, { rows: [undefined] }, { fieldWording })).toEqual({
      'rows[0]': 'Fill this in.',
    });
  });

  it('leaves a null item to the item type', () => {
    expect(validateAgainstSchema(schema, { rows: [null] })).toEqual({});
  });
});

describe('validateAgainstSchema — a `false` schema', () => {
  it('refuses any value and takes its absence', () => {
    const schema = JSON.parse('{"type":"object","properties":{"none":false}}') as JsonSchema;
    expect(validateAgainstSchema(schema, {})).toEqual({});
    expect(validateAgainstSchema(schema, { none: 1 }).none).toMatch(/allowed values/);
    expect(validateAgainstSchema(schema, { none: null }).none).toMatch(/null/);
  });
});
