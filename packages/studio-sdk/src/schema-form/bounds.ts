/**
 * The check of a value against the JSON-Schema bounds the client mirrors from the server:
 * `minLength`/`maxLength`/`pattern` on a string, `minimum`/`exclusiveMinimum`/`maximum` on a
 * number, `minItems`/`maxItems` on an array.
 */
import type { FormError } from './error-words';
import type { JsonSchema } from './types';

/**
 * The first bound of `schema` that `value` breaks, or `undefined` when it holds. A `pattern`
 * that cannot compile is an error of its own, never a silent skip — the server validates every
 * send's schema, so a well-formed form never hits it.
 */
export function brokenBound(schema: JsonSchema, value: unknown): FormError | undefined {
  if (typeof value === 'string') return brokenStringBound(schema, value);
  if (typeof value === 'number') return brokenNumberBound(schema, value);
  return Array.isArray(value) ? brokenArrayBound(schema, value) : undefined;
}

/** `source` as a regular expression under `flags`, or `undefined` when they cannot read it. */
function compiledPattern(source: string, flags: string): RegExp | undefined {
  try {
    return new RegExp(source, flags);
  } catch {
    return undefined;
  }
}

/**
 * A schema's `pattern` as a regular expression: read by code points, as JSON Schema says,
 * or, where that reading refuses it (a needless escape such as `\-`), by the looser one.
 * `undefined` when neither reads it.
 */
function patternOf(source: string): RegExp | undefined {
  return compiledPattern(source, 'u') ?? compiledPattern(source, '');
}

function brokenStringBound(schema: JsonSchema, value: string): FormError | undefined {
  const length = Array.from(value).length;
  if (typeof schema.minLength === 'number' && length < schema.minLength) {
    return { kind: 'min_length', values: { min: schema.minLength } };
  }
  if (typeof schema.maxLength === 'number' && length > schema.maxLength) {
    return { kind: 'max_length', values: { max: schema.maxLength } };
  }
  if (typeof schema.pattern !== 'string' || schema.pattern === '') return undefined;
  const pattern = patternOf(schema.pattern);
  if (pattern === undefined) return { kind: 'invalid_pattern', values: {} };
  return pattern.test(value) ? undefined : { kind: 'pattern', values: {} };
}

function brokenNumberBound(schema: JsonSchema, value: number): FormError | undefined {
  if (typeof schema.minimum === 'number' && value < schema.minimum) {
    return { kind: 'minimum', values: { min: schema.minimum } };
  }
  if (typeof schema.exclusiveMinimum === 'number' && value <= schema.exclusiveMinimum) {
    return { kind: 'exclusive_minimum', values: { min: schema.exclusiveMinimum } };
  }
  if (typeof schema.maximum === 'number' && value > schema.maximum) {
    return { kind: 'maximum', values: { max: schema.maximum } };
  }
  return undefined;
}

function brokenArrayBound(schema: JsonSchema, value: readonly unknown[]): FormError | undefined {
  if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
    return { kind: 'min_items', values: { min: schema.minItems } };
  }
  if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
    return { kind: 'max_items', values: { max: schema.maxItems } };
  }
  return undefined;
}
