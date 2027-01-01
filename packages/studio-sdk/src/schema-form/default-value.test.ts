import { describe, expect, it } from 'vitest';

import {
  defaultValueForSchema,
  newRowValueForSchema,
  skeletonValueForSchema,
} from './default-value';
import type { JsonSchema } from './types';

describe('defaultValueForSchema', () => {
  it('seeds an optional property that carries a default and omits one that does not', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        count: { type: 'integer', default: 5 },
        note: { type: 'string' },
      },
    };
    expect(defaultValueForSchema(schema)).toEqual({ count: 5 });
  });

  it('omits a required scalar with no default so validation can flag it', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
    };
    expect(defaultValueForSchema(schema)).toEqual({});
  });

  it('seeds a const value', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { kind: { const: 'widget' } },
      required: ['kind'],
    };
    expect(defaultValueForSchema(schema)).toEqual({ kind: 'widget' });
  });

  it('leaves a required choice of one to be made', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { terms: { enum: ['agreed'] } },
      required: ['terms'],
    };
    expect(defaultValueForSchema(schema)).toEqual({});
  });

  it('seeds a required nested object structure', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        inner: {
          type: 'object',
          properties: { flag: { type: 'boolean', default: false } },
        },
      },
      required: ['inner'],
    };
    expect(defaultValueForSchema(schema)).toEqual({ inner: { flag: false } });
  });

  it('returns an explicit array default and undefined for a bare scalar', () => {
    expect(
      defaultValueForSchema({ type: 'array', items: { type: 'string' }, default: ['a'] }),
    ).toEqual(['a']);
    expect(defaultValueForSchema({ type: 'string' })).toBeUndefined();
  });

  it('does not seed an optional null-union field', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        nickname: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      },
    };
    expect(defaultValueForSchema(schema)).toEqual({});
  });
});

describe('skeletonValueForSchema', () => {
  it("mints every required field's empty value, consistently across types", () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        count: { type: 'integer' },
        flag: { type: 'boolean' },
        tags: { type: 'array', items: { type: 'string' } },
        extra: { type: 'string' },
      },
      required: ['name', 'count', 'flag', 'tags'],
    };
    // The default seed would leave name/count/flag absent while minting tags —
    // an inconsistent value that fails its own schema. The skeleton is whole.
    expect(skeletonValueForSchema(schema)).toEqual({ name: '', count: 0, flag: false, tags: [] });
  });

  it('still honors explicit defaults and consts over the minted empty', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        kind: { const: 'widget' },
        label: { type: 'string', default: 'untitled' },
      },
      required: ['kind', 'label'],
    };
    expect(skeletonValueForSchema(schema)).toEqual({ kind: 'widget', label: 'untitled' });
  });

  it('recurses through required nested objects and leaves optional fields absent', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        inner: {
          type: 'object',
          properties: { id: { type: 'string' }, note: { type: 'string' } },
          required: ['id'],
        },
        outerNote: { type: 'string' },
      },
      required: ['inner'],
    };
    expect(skeletonValueForSchema(schema)).toEqual({ inner: { id: '' } });
  });

  it('never invents a choice: required enums and unions stay absent', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        level: { enum: ['low', 'high'] },
        either: {
          anyOf: [
            { type: 'object', title: 'A', properties: { a: { type: 'string' } }, required: ['a'] },
            { type: 'object', title: 'B', properties: { b: { type: 'string' } }, required: ['b'] },
          ],
        },
      },
      required: ['level', 'either'],
    };
    expect(skeletonValueForSchema(schema)).toEqual({});
  });
});

describe('a property named __proto__', () => {
  // JSON.parse keeps `__proto__` as an ordinary own key, as a schema from the wire carries it.
  const optionalWithDefault = JSON.parse(
    '{"type":"object","properties":{"__proto__":{"type":"string","default":"abc"}}}',
  ) as JsonSchema;
  const required = JSON.parse(
    '{"type":"object","properties":{"__proto__":{"type":"string"}},"required":["__proto__"]}',
  ) as JsonSchema;

  it('seeds its default as an own entry of an ordinary object', () => {
    for (const seeded of [
      defaultValueForSchema(optionalWithDefault),
      skeletonValueForSchema(optionalWithDefault),
    ]) {
      expect(Object.getPrototypeOf(seeded)).toBe(Object.prototype);
      expect(Object.getOwnPropertyDescriptor(seeded, '__proto__')?.value).toBe('abc');
    }
  });

  it('seeds a required one as an own entry in the skeleton', () => {
    const seeded = skeletonValueForSchema(required);
    expect(Object.getPrototypeOf(seeded)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(seeded, '__proto__')?.value).toBe('');
  });
});

describe('a null default', () => {
  const schema = (required: readonly string[]): JsonSchema => ({
    type: 'object',
    properties: {
      note: { type: 'string', default: null },
      shared: { $ref: '#/$defs/Text' },
      maybe: { type: ['string', 'null'], default: null },
      open: { default: null },
    },
    required,
    $defs: { Text: { type: 'string', default: null } },
  });

  it('is left out where the field takes no null, and kept where it does', () => {
    expect(defaultValueForSchema(schema([]))).toEqual({ maybe: null, open: null });
    expect(defaultValueForSchema(schema(['note', 'shared', 'maybe', 'open']))).toEqual({
      maybe: null,
      open: null,
    });
  });

  it("gives way to the type's empty value in a skeleton", () => {
    expect(skeletonValueForSchema(schema(['note']))).toEqual({ note: '', maybe: null, open: null });
  });
});

describe('a `true` and a `false` schema', () => {
  it('seeds neither, as a property or behind a reference', () => {
    const properties =
      '{"any":true,"none":false,"anyRef":{"$ref":"#/$defs/Any"},"noneRef":{"$ref":"#/$defs/None"}}';
    for (const required of ['[]', '["any","none","anyRef","noneRef"]']) {
      const schema = JSON.parse(
        `{"type":"object","$defs":{"Any":true,"None":false},"properties":${properties},"required":${required}}`,
      ) as JsonSchema;
      expect(defaultValueForSchema(schema)).toEqual({});
      expect(skeletonValueForSchema(schema)).toEqual({});
    }
  });
});

describe('newRowValueForSchema', () => {
  it.each<[string, JsonSchema, unknown]>([
    ['the default a schema carries', { type: 'string', default: 'draft' }, 'draft'],
    ['an empty text for a string', { type: 'string' }, ''],
    ['false for a boolean', { type: 'boolean' }, false],
    ['nothing for a number', { type: 'number' }, undefined],
  ])('starts a row with %s', (_case, schema, started) => {
    expect(newRowValueForSchema(schema, schema)).toBe(started);
  });
});
