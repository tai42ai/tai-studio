import { describe, expect, it } from 'vitest';

import { allowedValues, resolveRef, variantTag } from './resolve';
import type { JsonSchema } from './types';

describe('resolveRef', () => {
  const root: JsonSchema = {
    type: 'object',
    $defs: {
      Address: { type: 'object', properties: { street: { type: 'string' } } },
      Alias: { $ref: '#/$defs/Address' },
    },
  };

  it('returns a schema without a $ref unchanged', () => {
    const schema: JsonSchema = { type: 'string' };
    expect(resolveRef(schema, root)).toBe(schema);
  });

  it('resolves an internal #/$defs pointer', () => {
    const resolved = resolveRef({ $ref: '#/$defs/Address' }, root);
    expect(resolved.type).toBe('object');
    expect(resolved.properties?.street).toEqual({ type: 'string' });
  });

  it('follows a chained $ref to the final target', () => {
    const resolved = resolveRef({ $ref: '#/$defs/Alias' }, root);
    expect(resolved.properties?.street).toEqual({ type: 'string' });
  });

  it('throws loudly on an unresolvable pointer', () => {
    expect(() => resolveRef({ $ref: '#/$defs/Missing' }, root)).toThrow(/unresolvable/);
  });

  it('throws loudly on an external ref', () => {
    expect(() => resolveRef({ $ref: 'https://example.com/schema' }, root)).toThrow(/same-document/);
  });

  it('gives the schema an anchor names, wherever it stands', () => {
    const anchored: JsonSchema = {
      type: 'object',
      properties: { home: { $ref: '#Addr' }, list: { items: { $anchor: 'Row', type: 'integer' } } },
      $defs: { Address: { $anchor: 'Addr', type: 'string' } },
    };
    expect(resolveRef({ $ref: '#Addr' }, anchored)).toBe(anchored.$defs?.Address);
    expect(resolveRef({ $ref: '#Row' }, anchored)).toBe(anchored.properties?.list?.items);
  });

  it('throws loudly on an anchor that names nothing', () => {
    expect(() => resolveRef({ $ref: '#Addr' }, root)).toThrow('unresolvable $ref "#Addr"');
  });

  it('reads the root behind "#"', () => {
    expect(resolveRef({ $ref: '#' }, root)).toBe(root);
  });

  it('reads a `true` schema as any value and a `false` one as none, in place and behind a $ref', () => {
    const plain = JSON.parse('{"$defs":{"Any":true,"None":false}}') as JsonSchema;
    expect(resolveRef(JSON.parse('true') as JsonSchema, plain)).toEqual({});
    expect(resolveRef(JSON.parse('false') as JsonSchema, plain)).toEqual({ enum: [] });
    expect(resolveRef({ $ref: '#/$defs/Any' }, plain)).toEqual({});
    expect(resolveRef({ $ref: '#/$defs/None' }, plain)).toEqual({ enum: [] });
  });

  it.each([
    ['#/$defs/', ''],
    ['#/$defs/a%20b', 'a b'],
    ['#/$defs%2F%C3%A9', 'é'],
    ['#/$defs/100%', '100%'],
    ['#/$defs/50%25', '50%'],
    ['#/$defs/a~1b', 'a/b'],
    ['#/$defs/a~0b', 'a~b'],
    ['#/$defs/~01', '~1'],
    ['#/$defs/a%7E1b', 'a/b'],
  ])('reads the pointer "%s" as the definition "%s"', ($ref, name) => {
    const definition: JsonSchema = { type: 'integer' };
    expect(resolveRef({ $ref }, { $defs: { [name]: definition } })).toBe(definition);
  });

  it('throws loudly on a circular ref chain', () => {
    const cyclic: JsonSchema = { $defs: { A: { $ref: '#/$defs/B' }, B: { $ref: '#/$defs/A' } } };
    expect(() => resolveRef({ $ref: '#/$defs/A' }, cyclic)).toThrow(/circular/);
  });
});

describe('allowedValues', () => {
  const root: JsonSchema = { $defs: { Level: { type: 'string', enum: ['low', 'mid'] } } };
  const level: JsonSchema = { $ref: '#/$defs/Level' };

  it.each<[string, JsonSchema, readonly unknown[] | undefined]>([
    ['a constant', { const: 'a' }, ['a']],
    ['a reference', level, ['low', 'mid']],
    ['a single-member allOf', { allOf: [level] }, ['low', 'mid']],
    ['a choice beside null', { anyOf: [level, { type: 'null' }] }, ['low', 'mid', null]],
    ['a union of choices', { oneOf: [level, { const: 'hot' }] }, ['low', 'mid', 'hot']],
    ['a union with an open member', { anyOf: [level, { type: 'string' }] }, undefined],
    ['its own words beside an allOf', { enum: ['low'], allOf: [{ type: 'string' }] }, ['low']],
    ['an intersection', { allOf: [level, { enum: ['mid', 'hot'] }] }, ['mid']],
    ['a text', { type: 'string' }, undefined],
  ])('reads %s', (_shape, schema, allowed) => {
    expect(allowedValues(schema, root)).toEqual(allowed);
  });
});

describe('variantTag', () => {
  const variant = (kind: JsonSchema): JsonSchema => ({ type: 'object', properties: { kind } });

  it('is the one value the variant leaves its tag, through the wrappers of both', () => {
    const wrapped: JsonSchema = { allOf: [variant({ allOf: [{ enum: ['a'] }] })] };
    expect(variantTag(wrapped, 'kind', {})).toBe('a');
  });

  it("is the variant's own beside the schema it extends", () => {
    const extending: JsonSchema = {
      ...variant({ const: 'a' }),
      allOf: [variant({ type: 'string' })],
    };
    expect(variantTag(extending, 'kind', {})).toBe('a');
  });

  it('is none for a tag that may be null too', () => {
    const optional = variant({ anyOf: [{ const: 'a' }, { type: 'null' }] });
    expect(variantTag(optional, 'kind', {})).toBeUndefined();
  });
});
