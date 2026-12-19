/**
 * Direct tests for the `json` fallback branches of `classifySchema` — the
 * "never silently drop a field" safety net. Each construct here is one a form
 * cannot build a STRUCTURED editor for; classification must land it on the free-
 * form `json` kind (rather than falling through to a wrong, silently-lossy field),
 * carrying the container constraint (`jsonType`) the editor and validator enforce.
 * A regression that drops one of these, or picks the wrong container, fails a test.
 */
import { describe, expect, it } from 'vitest';

import { classifySchema } from './classify';
import type { JsonSchema } from './types';

/** Classify a self-contained schema (it is its own `$ref` resolution root). */
function classify(schema: JsonSchema): ReturnType<typeof classifySchema> {
  return classifySchema(schema, schema);
}

describe('classifySchema — json fallback constructs', () => {
  it('lands an array schema without an items schema on a json (array) field', () => {
    const model = classify({ type: 'array' }).model;
    expect(model).toMatchObject({ kind: 'json', jsonType: 'array' });
  });

  it('lands a free-form object without properties on a json (object) field', () => {
    const model = classify({ type: 'object' }).model;
    expect(model).toMatchObject({ kind: 'json', jsonType: 'object' });
  });

  it('lands an open schema with no declared type on a json (any) field', () => {
    const model = classify({}).model;
    expect(model).toMatchObject({ kind: 'json', jsonType: 'any' });
  });

  it('lands multiple non-null JSON types without a discriminator on a json (any) field', () => {
    const model = classify({ type: ['string', 'number'] }).model;
    expect(model).toMatchObject({ kind: 'json', jsonType: 'any' });
  });

  it('lands an allOf intersection of multiple schemas on a json (any) field', () => {
    const model = classify({
      allOf: [{ type: 'object', properties: {} }, { type: 'string' }],
    }).model;
    expect(model).toMatchObject({ kind: 'json', jsonType: 'any' });
  });

  it('keeps an allOf intersection nullable — its null-acceptance is undecidable', () => {
    // `allOf: [{}, {}]` genuinely permits null; whether any given intersection
    // does is not decidable here, so the escape hatch never rejects null.
    const classified = classify({ allOf: [{}, { description: 'extra' }] });
    expect(classified.model).toMatchObject({ kind: 'json', jsonType: 'any' });
    expect(classified.nullable).toBe(true);
  });

  it('carries nullability onto a nullable free-form object', () => {
    // `type: ['object', 'null']` with no properties: a json (object) field that
    // also accepts `null`, so the editor and validator let `null` through.
    const classified = classify({ type: ['object', 'null'] });
    expect(classified.model).toMatchObject({ kind: 'json', jsonType: 'object' });
    expect(classified.nullable).toBe(true);
  });

  it('lands an object with a boolean additionalProperties on a json (object) field', () => {
    // `additionalProperties: true`/`false` admits values but names no schema to
    // build an entry editor from, so it edits as free-form JSON rather than a record.
    expect(classify({ type: 'object', additionalProperties: true }).model).toMatchObject({
      kind: 'json',
      jsonType: 'object',
    });
    expect(classify({ type: 'object', additionalProperties: false }).model).toMatchObject({
      kind: 'json',
      jsonType: 'object',
    });
  });

  it('does NOT treat a null additionalProperties as a record (no value schema)', () => {
    // `typeof null === 'object'`, so without the null guard this would classify as a
    // record whose value schema is `null` — an entry editor built from nothing.
    const model = classify({
      type: 'object',
      additionalProperties: null as unknown as JsonSchema,
    }).model;
    expect(model).toMatchObject({ kind: 'json', jsonType: 'object' });
  });
});

describe('classifySchema — const', () => {
  it('a const-null field is nullable; any other const is not', () => {
    const pinnedNull = classify({ const: null });
    expect(pinnedNull.model).toMatchObject({ kind: 'const', value: null });
    expect(pinnedNull.nullable).toBe(true);
    expect(classify({ const: 'widget' }).nullable).toBe(false);
  });
});

describe('classifySchema — record (additionalProperties map)', () => {
  it('classifies a string→X map as a record and surfaces the value schema', () => {
    const model = classify({
      type: 'object',
      additionalProperties: { type: 'string' },
    }).model;
    expect(model.kind).toBe('record');
    if (model.kind === 'record') {
      expect(model.values).toEqual({ type: 'string' });
    }
  });

  it('does NOT classify an object WITH fixed properties as a record', () => {
    const model = classify({
      type: 'object',
      properties: { name: { type: 'string' } },
      additionalProperties: { type: 'string' },
    }).model;
    expect(model.kind).toBe('object');
  });

  it('passes the value schema through as written for the entry editor to resolve', () => {
    const model = classify({
      type: 'object',
      additionalProperties: { $ref: '#/$defs/Entry' },
    }).model;
    expect(model.kind).toBe('record');
    if (model.kind === 'record') {
      expect(model.values).toEqual({ $ref: '#/$defs/Entry' });
    }
  });
});

/**
 * The `x-tai42-expression` annotation contract: a WELL-FORMED annotation on a
 * string schema classifies with an `expression` payload (the jq editor door);
 * an absent or malformed one classifies as the plain string it always was —
 * never a throw, never a degraded half-field. The malformed variants pin the
 * "renders exactly as today" guarantee at the classification root.
 */
describe('classifySchema — x-tai42-expression annotation', () => {
  /** The `expression` payload of a classified string model, if any. */
  function expressionOf(schema: JsonSchema) {
    const model = classify(schema).model;
    expect(model.kind).toBe('string');
    return model.kind === 'string' ? model.expression : undefined;
  }

  const annotated = (annotation: unknown): JsonSchema => ({
    type: 'string',
    'x-tai42-expression': annotation,
  });

  it('recognizes a fully described annotation and carries every descriptor field', () => {
    const expression = expressionOf(
      annotated({
        language: 'jq',
        label: 'signal envelope',
        blurb: 'The signal document the route condition inspects.',
        keys: [
          { name: 'payload', gloss: 'the emitted body' },
          { name: 'meta', gloss: 'routing metadata' },
        ],
        returns: 'true or false',
        caveats: ['.meta is absent on replayed signals'],
        sample: { payload: {}, meta: { origin: 'relay' } },
      }),
    );
    expect(expression).toEqual({
      language: 'jq',
      label: 'signal envelope',
      blurb: 'The signal document the route condition inspects.',
      keys: [
        { name: 'payload', gloss: 'the emitted body' },
        { name: 'meta', gloss: 'routing metadata' },
      ],
      returns: 'true or false',
      caveats: ['.meta is absent on replayed signals'],
      hasSample: true,
      sample: { payload: {}, meta: { origin: 'relay' } },
    });
  });

  it('recognizes a bare { language: "jq" } annotation with no descriptor fields', () => {
    expect(expressionOf(annotated({ language: 'jq' }))).toEqual({
      language: 'jq',
      label: undefined,
      blurb: undefined,
      keys: undefined,
      returns: undefined,
      caveats: undefined,
      hasSample: false,
      sample: undefined,
    });
  });

  it('tracks a null sample as PRESENT — null is a legitimate sample document', () => {
    const expression = expressionOf(annotated({ language: 'jq', sample: null }));
    expect(expression?.hasSample).toBe(true);
    expect(expression?.sample).toBeNull();
  });

  it('classifies an unannotated string as a plain string', () => {
    expect(expressionOf({ type: 'string' })).toBeUndefined();
  });

  it('classifies an unknown language as a plain string (forward compatibility)', () => {
    expect(expressionOf(annotated({ language: 'lorem' }))).toBeUndefined();
    expect(expressionOf(annotated({}))).toBeUndefined();
  });

  it('classifies a non-object annotation as a plain string', () => {
    expect(expressionOf(annotated('jq'))).toBeUndefined();
    expect(expressionOf(annotated(['jq']))).toBeUndefined();
    expect(expressionOf(annotated(null))).toBeUndefined();
    expect(expressionOf(annotated(7))).toBeUndefined();
  });

  it('classifies wrongly typed descriptor members as a plain string, never throwing', () => {
    expect(expressionOf(annotated({ language: 'jq', label: 7 }))).toBeUndefined();
    expect(expressionOf(annotated({ language: 'jq', blurb: null }))).toBeUndefined();
    expect(expressionOf(annotated({ language: 'jq', returns: ['x'] }))).toBeUndefined();
    expect(expressionOf(annotated({ language: 'jq', keys: 'payload' }))).toBeUndefined();
    expect(
      expressionOf(annotated({ language: 'jq', keys: [{ name: 'payload' }] })),
    ).toBeUndefined();
    expect(
      expressionOf(annotated({ language: 'jq', keys: [{ name: 7, gloss: 'x' }] })),
    ).toBeUndefined();
    expect(expressionOf(annotated({ language: 'jq', caveats: 'careful' }))).toBeUndefined();
    expect(expressionOf(annotated({ language: 'jq', caveats: ['ok', 7] }))).toBeUndefined();
  });

  it('keeps the door on an OPTIONAL field annotated on the null-union wrapper', () => {
    // Pydantic emits `str | None` as an anyOf wrapper; an annotation landing on
    // the wrapper must survive the delegation to the inner string member,
    // exactly as media annotations do.
    const classified = classify({
      anyOf: [{ type: 'string' }, { type: 'null' }],
      'x-tai42-expression': { language: 'jq', label: 'signal envelope' },
    });
    expect(classified.nullable).toBe(true);
    expect(classified.model.kind).toBe('string');
    if (classified.model.kind === 'string') {
      expect(classified.model.expression?.label).toBe('signal envelope');
    }
  });

  it('keeps the door on an optional field annotated on the inner member', () => {
    const classified = classify({
      anyOf: [annotated({ language: 'jq', returns: 'an object' }), { type: 'null' }],
    });
    expect(classified.model.kind).toBe('string');
    if (classified.model.kind === 'string') {
      expect(classified.model.expression?.returns).toBe('an object');
    }
  });
});

/**
 * The expression annotation is a property-site key: on a `$ref` site, or on a union
 * wrapper whose string member is a `$ref`, it survives the `$ref` resolution. A
 * referenced definition that carries its own annotation keeps it.
 */
describe('classifySchema — x-tai42-expression beside a $ref', () => {
  const siteMark = { language: 'jq', label: 'site words' };
  const ownMark = { language: 'jq', label: 'definition words' };
  const root: JsonSchema = {
    $defs: { Jq: { type: 'string' }, MarkedJq: { type: 'string', 'x-tai42-expression': ownMark } },
  };

  function expressionLabel(schema: JsonSchema): string | undefined {
    const model = classifySchema(schema, root).model;
    expect(model.kind).toBe('string');
    return model.kind === 'string' ? model.expression?.label : undefined;
  }

  it('keeps the door on a REQUIRED field annotated beside its $ref', () => {
    expect(expressionLabel({ $ref: '#/$defs/Jq', 'x-tai42-expression': siteMark })).toBe(
      'site words',
    );
  });

  it('keeps the door on an OPTIONAL field whose string member is a $ref', () => {
    const schema: JsonSchema = {
      anyOf: [{ $ref: '#/$defs/Jq' }, { type: 'null' }],
      'x-tai42-expression': siteMark,
    };
    expect(classifySchema(schema, root).nullable).toBe(true);
    expect(expressionLabel(schema)).toBe('site words');
  });

  it("keeps a referenced definition's own annotation over the site's", () => {
    expect(expressionLabel({ $ref: '#/$defs/MarkedJq', 'x-tai42-expression': siteMark })).toBe(
      'definition words',
    );
    expect(
      expressionLabel({
        anyOf: [{ $ref: '#/$defs/MarkedJq' }, { type: 'null' }],
        'x-tai42-expression': siteMark,
      }),
    ).toBe('definition words');
  });
});

describe('classifySchema — x-tai42-attachment items', () => {
  const marked: JsonSchema = {
    'x-tai42-attachment': true,
    anyOf: [{ type: 'string' }, { type: 'object', properties: { file: { type: 'string' } } }],
  };

  it('marks an array whose referenced item definition carries the mark', () => {
    const root: JsonSchema = {
      type: 'array',
      items: { $ref: '#/$defs/Attachment' },
      $defs: { Attachment: marked },
    };
    expect(classify(root).model).toEqual({
      kind: 'array',
      items: { $ref: '#/$defs/Attachment' },
      attachments: true,
    });
  });

  it('marks an array whose inline items carry the mark', () => {
    expect(classify({ type: 'array', items: marked }).model).toMatchObject({
      kind: 'array',
      attachments: true,
    });
  });

  it('leaves an array of unmarked items, and a mark that is not `true`, a plain list', () => {
    expect(classify({ type: 'array', items: { type: 'string' } }).model).toMatchObject({
      kind: 'array',
      attachments: false,
    });
    expect(
      classify({ type: 'array', items: { ...marked, 'x-tai42-attachment': 'yes' } }).model,
    ).toMatchObject({ kind: 'array', attachments: false });
  });
});
