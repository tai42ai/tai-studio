/**
 * Which variant of a union a given value currently inhabits. A schema refuses a value only
 * on what it says: what a node states itself, each part of its `allOf` and a member of each
 * of its unions must all hold, and a node that says nothing takes any value. Bounds,
 * patterns and formats are not read here: a value outside them stays in its variant, whose
 * field shows the error. A required field not given yet refuses nothing: a form is filled in
 * step by step.
 *
 * Of the variants that take the value, else of them all by the least they refuse, the active
 * one names the most of its fields; of equals, the one whose fixed value or closest choice it
 * holds, then the one that misses the fewest shown required fields, then the first. A
 * discriminated union reads the tag property first.
 */
import { isRecord, ownValue } from '../guards';
import type { FieldModel, UnionVariant } from './field-model';
import {
  allowedValues,
  isAllowed,
  propertyValues,
  statedUnions,
  statedValues,
  typeList,
  wholeNode,
} from './resolve';
import type { JsonSchema, JsonSchemaType } from './types';
import { isFieldVisible } from './visibility';

function isOfType(value: unknown, type: JsonSchemaType): boolean {
  switch (type) {
    case 'string':
    case 'number':
    case 'boolean':
      return typeof value === type;
    case 'integer':
      return Number.isInteger(value);
    case 'null':
      return value === null;
    case 'array':
      return Array.isArray(value);
    case 'object':
      return isRecord(value);
  }
}

/** The schema a resolved node gives the entry at `index` of a list, if any. */
function entrySchema(node: JsonSchema, index: number): JsonSchema | undefined {
  const leading = Array.isArray(node.prefixItems) ? (node.prefixItems as JsonSchema[]) : [];
  return leading[index] ?? node.items;
}

/** The schema a resolved node gives an object's field `name`, declared or not, if any. */
function fieldSchema(node: JsonSchema, name: string): JsonSchema | undefined {
  const declared = ownValue(node.properties, name);
  if (declared !== undefined || node.patternProperties !== undefined) return declared;
  // Read as `unknown`: the schema is parsed JSON, where a written `null` says nothing of the field.
  const additional: unknown = node.additionalProperties;
  return (additional ?? undefined) as JsonSchema | undefined;
}

/** What was found of a value and a schema, by the value: kinds alike ask it again. */
type Answers<T> = Map<unknown, Map<JsonSchema, T>>;

/** One choice of a variant: the schema's document, and what was found on the way. */
interface Choice {
  readonly root: JsonSchema;
  /** Whether a schema takes the whole of a value. */
  readonly taken: Answers<boolean>;
  readonly fits: Answers<Fit>;
}

function answered<T>(answers: Answers<T>, value: unknown, schema: JsonSchema, read: () => T): T {
  if (typeof value !== 'object') return read();
  const ofValue = answers.get(value) ?? new Map<JsonSchema, T>();
  answers.set(value, ofValue);
  const answer = ofValue.get(schema) ?? read();
  ofValue.set(schema, answer);
  return answer;
}

/** Whether every field and entry of `value` is one a resolved node takes. */
function takesChildren(node: JsonSchema, value: unknown, choice: Choice): boolean {
  if (Array.isArray(value)) {
    return value.every((entry, index) => takesChild(entrySchema(node, index), entry, choice));
  }
  if (!isRecord(value)) return true;
  return Object.keys(value).every((name) =>
    takesChild(fieldSchema(node, name), value[name], choice),
  );
}

/** Whether a field or an entry fits the schema given to it, if any. One not given yet fits. */
function takesChild(schema: JsonSchema | undefined, child: unknown, choice: Choice): boolean {
  return schema === undefined || child === undefined || takesWhole(schema, child, choice);
}

/** Whether nothing a schema says of `value` refuses it, `inside` answering for each node's own. */
function takes(
  schema: JsonSchema,
  value: unknown,
  root: JsonSchema,
  inside: (node: JsonSchema) => boolean,
): boolean {
  const node = wholeNode(schema, root);
  const values = statedValues(node);
  const types = typeList(node);
  const partTakes = (part: JsonSchema): boolean => takes(part, value, root, inside);
  return (
    (values === undefined || isAllowed(values, value)) &&
    (types.length === 0 || types.some((type) => isOfType(value, type))) &&
    inside(node) &&
    (node.allOf ?? []).every(partTakes) &&
    statedUnions(node).every((members) => members.some(partTakes))
  );
}

function takesWhole(schema: JsonSchema, value: unknown, choice: Choice): boolean {
  return answered(choice.taken, value, schema, () =>
    takes(schema, value, choice.root, (node) => takesChildren(node, value, choice)),
  );
}

/** How a value and a schema go together. */
interface Fit {
  /** How many of the value's fields and entries the schema refuses. */
  readonly refused: number;
  /** How many of the others it names. */
  readonly named: number;
  /** How many values it allows each field it limits, at any depth, the fewest first. */
  readonly choices: readonly number[];
  /** How many required fields that are shown the value does not hold, at any depth. */
  readonly missing: number;
}

const NOTHING_SAID: Fit = { refused: 0, named: 0, choices: [], missing: 0 };

/** What a resolved node says of one field or entry. */
function childFit(schema: JsonSchema | undefined, child: unknown, choice: Choice): Fit {
  if (schema === undefined) return NOTHING_SAID;
  if (!takesChild(schema, child, choice)) return { ...NOTHING_SAID, refused: 1 };
  if (child === undefined) return { ...NOTHING_SAID, named: 1 };
  const { choices, missing } = fitOf(child, schema, choice);
  const allowed = allowedValues(schema, choice.root);
  return {
    refused: 0,
    named: 1,
    choices: allowed === undefined ? choices : [allowed.length, ...choices],
    missing,
  };
}

function readFit(value: unknown, schema: JsonSchema, choice: Choice): Fit {
  const node = wholeNode(schema, choice.root);
  const typed = node.type !== undefined || statedValues(node) !== undefined;
  const fits: Fit[] = [{ ...NOTHING_SAID, named: typed ? 1 : 0 }];
  if (Array.isArray(value)) {
    value.forEach((entry, at) => fits.push(childFit(entrySchema(node, at), entry, choice)));
  } else if (isRecord(value)) {
    const isShown = (name: string): boolean => isFieldVisible(name, node.properties ?? {}, value);
    const missing = (node.required ?? []).filter(
      (name) => !Object.hasOwn(value, name) && isShown(name),
    ).length;
    fits.push({ ...NOTHING_SAID, missing });
    for (const name of Object.keys(value)) {
      const fit = childFit(fieldSchema(node, name), value[name], choice);
      fits.push(isShown(name) ? fit : { ...fit, missing: 0 });
    }
  }
  for (const part of node.allOf ?? []) fits.push(fitOf(value, part, choice));
  for (const members of statedUnions(node)) {
    const member = bestOf(value, members, choice);
    if (member !== undefined) fits.push(fitOf(value, member, choice));
  }
  const total = (count: (fit: Fit) => number): number =>
    fits.reduce((sum, fit) => sum + count(fit), 0);
  return {
    refused: total((fit) => fit.refused),
    named: total((fit) => fit.named),
    choices: fits.flatMap((fit) => fit.choices).sort((one, other) => one - other),
    missing: total((fit) => fit.missing),
  };
}

function fitOf(value: unknown, schema: JsonSchema, choice: Choice): Fit {
  return answered(choice.fits, value, schema, () => readFit(value, schema, choice));
}

/** Whether the first choices that differ are closer in `one`: fewer values, or a choice at all. */
function choosesCloser(one: readonly number[], other: readonly number[]): boolean {
  const at = one.findIndex((count, index) => count !== other[index]);
  return at !== -1 && (one[at] ?? Infinity) < (other[at] ?? Infinity);
}

function fitsBetter(fit: Fit, than: Fit): boolean {
  if (fit.refused !== than.refused) return fit.refused < than.refused;
  if (fit.named !== than.named) return fit.named > than.named;
  if (choosesCloser(fit.choices, than.choices)) return true;
  return !choosesCloser(than.choices, fit.choices) && fit.missing < than.missing;
}

/**
 * The schema `value` is in, among those that take a value of its kind: of the ones that take
 * the whole of it, else of them all, the one it fits best, the first of equals.
 */
function bestOf(
  value: unknown,
  schemas: readonly JsonSchema[],
  choice: Choice,
): JsonSchema | undefined {
  const ofKind = schemas.filter((schema) => takes(schema, value, choice.root, () => true));
  const whole = ofKind.filter((schema) => takesWhole(schema, value, choice));
  const [first, ...others] = whole.length > 0 ? whole : ofKind;
  if (first === undefined) return undefined;
  return others.reduce(
    (best, schema) =>
      fitsBetter(fitOf(value, schema, choice), fitOf(value, best, choice)) ? schema : best,
    first,
  );
}

export function activeVariantIndex(
  value: unknown,
  variants: readonly UnionVariant[],
  discriminator: string | undefined,
  root: JsonSchema,
): number {
  if (value === undefined || value === null) return -1;
  const choice: Choice = { root, taken: new Map(), fits: new Map() };
  const activeAmong = (candidates: readonly UnionVariant[]): number => {
    const schemas = candidates.map((variant) => variant.schema);
    const best = bestOf(value, schemas, choice);
    return best === undefined ? -1 : variants.findIndex((variant) => variant.schema === best);
  };
  if (discriminator === undefined || !isRecord(value)) return activeAmong(variants);

  const tag = ownValue(value, discriminator);
  // With no tag yet, the value can only be in a variant that leaves the tag to be given.
  if (tag === undefined) {
    return activeAmong(variants.filter((variant) => variant.tag === undefined));
  }
  return activeAmong(
    variants.filter((variant) => {
      const tags = propertyValues(variant.schema, discriminator, root);
      return tags === undefined || isAllowed(tags, tag);
    }),
  );
}

/**
 * The variant a value was drawn in, kept with the value itself and by its union's own
 * `members`: a value another owner sets is another object, so none is kept for it.
 */
const drawnVariants = new WeakMap<object, WeakMap<object, number>>();

/** Keep that `value` is drawn in the variant at `index`; only an object or a list can be kept. */
export function keepDrawnVariant(
  value: unknown,
  members: readonly JsonSchema[],
  index: number,
): void {
  if (typeof value !== 'object' || value === null) return;
  const kept = drawnVariants.get(value) ?? new WeakMap<object, number>();
  drawnVariants.set(value, kept.set(members, index));
}

/** The variant to draw and to check `value` by: the one it was drawn in, else the one it is in. */
export function shownVariantIndex(
  value: unknown,
  { variants, discriminator, members }: Extract<FieldModel, { kind: 'union' }>,
  root: JsonSchema,
): number {
  const drawn =
    typeof value === 'object' && value !== null
      ? drawnVariants.get(value)?.get(members)
      : undefined;
  return drawn ?? activeVariantIndex(value, variants, discriminator, root);
}
