/**
 * Whether nothing is filled in a value of a form: no value, a blank text the field does not
 * list as a choice, a list or an object in which nothing is filled in. A yes/no and a number
 * are always filled in, and so is a null: whether it may stand is the schema's to say. So is a
 * list of no item, and an object, of a field that offers "Not set": it was chosen beside it. A field
 * its object hides was not asked for, so it fills in nothing. A value whose schema is neither
 * its field's own, nor its map's, nor the one its list gives every item counts as filled in.
 */
import { isRecord, ownValue } from '../guards';
import { classifySchema, offersNotSet } from './classify';
import { statedUnions, statedValues, wholeNode } from './resolve';
import type { JsonSchema } from './types';
import { isFieldVisible } from './visibility';

/** What one reading of a value shares. */
interface Reading {
  /** The document root, for `$ref` resolution. */
  readonly root: JsonSchema;
  /** Whether a key typed into a map fills it in, its value blank or not. */
  readonly keyFills: boolean;
}

/**
 * Every node that says something of a value `schemas` describe: each schema itself, what it
 * refers to, and the members it is joined of or chosen among.
 */
function partsOf(schemas: readonly unknown[], root: JsonSchema): readonly JsonSchema[] {
  const parts = new Set<JsonSchema>();
  const add = (schema: unknown): void => {
    if (!isRecord(schema)) return;
    const node = wholeNode(schema, root);
    if (parts.has(node)) return;
    parts.add(node);
    for (const members of [node.allOf ?? [], ...statedUnions(node)]) members.forEach(add);
  };
  schemas.forEach(add);
  return [...parts];
}

/** Whether `value` is a list of no item, or an object, that `field` holds in place of "Not set". */
function isChosen(value: unknown, field: JsonSchema, required: boolean, root: JsonSchema): boolean {
  const choice = Array.isArray(value) ? value.length === 0 : isRecord(value);
  return choice && offersNotSet(classifySchema(field, root), required);
}

function isListUnfilled(
  value: readonly unknown[],
  parts: readonly JsonSchema[],
  reading: Reading,
): boolean {
  const items = parts.filter((part) => !('prefixItems' in part)).map((part) => part.items);
  return value.every((item) => isUnfilledBy(item, items, reading));
}

function isObjectUnfilled(
  value: Record<string, unknown>,
  parts: readonly JsonSchema[],
  reading: Reading,
): boolean {
  const shapes = parts.map((part) => part.properties);
  const byPattern = parts.some((part) => Object.keys(part.patternProperties ?? {}).length > 0);
  const entries = byPattern ? [] : parts.map((part) => part.additionalProperties);
  return Object.entries(value).every(([name, held]) => {
    const fields = shapes
      .map((shape) => ownValue(shape, name))
      .filter((field) => field !== undefined);
    if (shapes.some((shape) => !isFieldVisible(name, shape ?? {}, value))) return true;
    if (fields.length > 0) {
      const chosen = parts.some((part) => {
        const field = ownValue(part.properties, name);
        const required = part.required?.includes(name) === true;
        return field !== undefined && isChosen(held, field, required, reading.root);
      });
      return !chosen && isUnfilledBy(held, fields, reading);
    }
    return !reading.keyFills && isUnfilledBy(held, entries, reading);
  });
}

/** Whether nothing is filled in a `value` that `schemas` describe. */
function isUnfilledBy(value: unknown, schemas: readonly unknown[], reading: Reading): boolean {
  if (value === undefined) return true;
  const parts = partsOf(schemas, reading.root);
  if (parts.length === 0) return false;
  if (typeof value === 'string') {
    return value.trim() === '' && !parts.some((part) => statedValues(part)?.includes(value));
  }
  if (Array.isArray(value)) return isListUnfilled(value, parts, reading);
  return isRecord(value) && isObjectUnfilled(value, parts, reading);
}

export function isUnfilled(
  value: unknown,
  schema: JsonSchema | undefined,
  required: boolean,
  root: JsonSchema,
): boolean {
  if (schema !== undefined && isChosen(value, schema, required, root)) return false;
  return isUnfilledBy(value, [schema], { root, keyFills: false });
}

/**
 * Whether the `value` of an optional field can be left out unnoticed: nothing is filled in it,
 * and no key is typed.
 */
export function isLeftEmpty(value: unknown, schema: JsonSchema, root: JsonSchema): boolean {
  if (isChosen(value, schema, false, root)) return false;
  return isUnfilledBy(value, [schema], { root, keyFills: true });
}
