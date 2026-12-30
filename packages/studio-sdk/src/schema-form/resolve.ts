/**
 * Pure helpers over the JSON-Schema subset: `$ref`/`$defs` resolution and the
 * small predicates the renderer, defaulting, and validation all share. Kept
 * side-effect-free so they can be unit-tested and reused across the module.
 */
import { ownValue } from '../guards';
import { jsonEqual } from '../json-equal';
import { jsonPointerPath } from '../json-pointer';
import type { JsonSchema, JsonSchemaType } from './types';

/**
 * The reference tokens of a JSON pointer written as a URI `fragment` (`''`, or text that starts
 * with `/`): percent-decoded, a `%` without two hex digits after it kept, each token un-escaped
 * (`~1`→`/`, `~0`→`~`).
 */
export function pointerTokens(fragment: string): string[] {
  return jsonPointerPath(decodeURIComponent(fragment.replace(/%(?![0-9a-f]{2})/gi, '%25')));
}

/**
 * A schema as a node: JSON Schema's short `true` takes any value, as an open schema does,
 * and `false` takes none, as a choice of nothing does. Any other schema is returned as it is.
 */
export function schemaNode(schema: JsonSchema): JsonSchema {
  const written: unknown = schema;
  if (written === true) return {};
  if (written === false) return { enum: [] };
  return schema;
}

/** The first schema at or below `node` whose `$anchor` is `name`, or `undefined`. */
function anchoredNode(node: unknown, name: string): unknown {
  if (node === null || typeof node !== 'object') return undefined;
  if ((node as JsonSchema).$anchor === name) return node;
  for (const child of Object.values(node)) {
    const found = anchoredNode(child, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** What a JSON pointer's reference `tokens` lead to from `root`, or `undefined`. */
function pointedNode(root: JsonSchema, tokens: readonly string[]): unknown {
  let node: unknown = root;
  for (const token of tokens) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[token];
  }
  return node;
}

/**
 * The node a same-document `ref` names: `#`, a pointer (`#/…`), or an anchor (`#Name`).
 * `undefined` for an external one and for one that names no schema.
 */
export function referencedNode(ref: string, root: JsonSchema): JsonSchema | undefined {
  if (!ref.startsWith('#')) return undefined;
  const fragment = ref.slice(1);
  const node =
    fragment === '' || fragment.startsWith('/')
      ? pointedNode(root, pointerTokens(fragment))
      : anchoredNode(root, fragment);
  if (node === null || (typeof node !== 'object' && typeof node !== 'boolean')) return undefined;
  return schemaNode(node as JsonSchema);
}

/** The node a `$ref` of this document names; an external or unresolvable one throws. */
function referenced(ref: string, root: JsonSchema): JsonSchema {
  const node = referencedNode(ref, root);
  if (node !== undefined) return node;
  throw new Error(
    ref.startsWith('#')
      ? `SchemaForm: unresolvable $ref "${ref}"`
      : `SchemaForm: only same-document $ref is supported, got "${ref}"`,
  );
}

/**
 * Resolve an internal `$ref` against the document root, following chained refs
 * (a `$ref` whose target is itself a `$ref`). Only same-document references are
 * supported (`#/$defs/Name`, `#/definitions/Name`, `#`, and `#Name` for the schema whose
 * `$anchor` is `Name`); an external or unresolvable ref throws LOUDLY rather than
 * yielding a silent empty schema. A schema with no `$ref` is returned unchanged, a `true`
 * or `false` one as the node it stands for: an open schema, or a choice of nothing. A
 * reference cycle throws.
 */
export function resolveRef(schema: JsonSchema, root: JsonSchema): JsonSchema {
  let current = schemaNode(schema);
  const seen = new Set<string>();
  while (typeof current.$ref === 'string') {
    if (seen.has(current.$ref)) {
      throw new Error(`SchemaForm: circular $ref chain at "${current.$ref}"`);
    }
    seen.add(current.$ref);
    current = referenced(current.$ref, root);
  }
  return current;
}

/**
 * All a schema says of a value, as one node: what a `$ref` names holds beside the words that
 * stand next to it, as one more part of the node's `allOf`.
 */
export function wholeNode(schema: JsonSchema, root: JsonSchema): JsonSchema {
  const node = schemaNode(schema);
  if (node.$ref === undefined) return node;
  const { $ref: ref, ...beside } = node;
  const target = wholeNode(referenced(ref, root), root);
  if (Object.keys(beside).length === 0) return target;
  return { ...beside, allOf: [...(beside.allOf ?? []), target] };
}

/** Does this schema describe the JSON `null` type (and nothing else)? */
export function isNullSchema(schema: JsonSchema): boolean {
  return schema.type === 'null';
}

/**
 * The list of type tokens a schema declares, normalized to an array. `type` names a set
 * of types, so a token listed twice is read once.
 */
export function typeList(schema: JsonSchema): readonly JsonSchemaType[] {
  const type = schema.type;
  if (type === undefined) return [];
  if (typeof type === 'string') return [type];
  return [...new Set(type)];
}

/**
 * The union member list from a schema, if it is a union. Pydantic emits
 * discriminated unions under `oneOf` and plain/null unions under `anyOf`; both
 * are treated as a union here. `allOf` is NOT a union (it is an intersection)
 * and is not returned.
 */
export function unionMembers(schema: JsonSchema): readonly JsonSchema[] | undefined {
  if (schema.anyOf !== undefined) return schema.anyOf;
  if (schema.oneOf !== undefined) return schema.oneOf;
  return undefined;
}

/** One choice of a fixed list: the value picked, its name, and the line that explains it. */
export interface EnumOption {
  readonly value: unknown;
  readonly label: string;
  readonly description?: string;
}

/** A choice as one line of text: its name, then its explaining line after an em dash. */
export function choiceText({ label, description }: EnumOption): string {
  return description === undefined ? label : `${label} — ${description}`;
}

/** Render-facing label for an arbitrary JSON scalar used as an enum/const value. */
export function scalarLabel(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value === null) return 'null';
  return JSON.stringify(value);
}

const NAMED_CHOICE_KEYS: ReadonlySet<string> = new Set(['const', 'title', 'description']);

/** The string when it holds more than blanks, else `undefined`. */
export function filledText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/**
 * The choices a schema names, or `undefined` when it names none: a `oneOf` whose every member
 * only pins a value (`const`) and says how it reads (`title`, `description`). An unnamed value
 * reads as itself.
 */
export function namedChoices(schema: JsonSchema): readonly EnumOption[] | undefined {
  const members = schema.oneOf?.map(schemaNode) ?? [];
  const named = members.every(
    (member) => 'const' in member && Object.keys(member).every((key) => NAMED_CHOICE_KEYS.has(key)),
  );
  if (members.length === 0 || !named) return undefined;
  return members.map((member) => {
    const description = filledText(member.description);
    return {
      value: member.const,
      label: filledText(member.title) ?? scalarLabel(member.const),
      ...(description === undefined ? {} : { description }),
    };
  });
}

/** The fixed list of choices a schema offers, by its `enum` or by name, or `undefined` for none. */
export function choicesOf(schema: JsonSchema): readonly EnumOption[] | undefined {
  return (
    schema.enum?.map((value) => ({ value, label: scalarLabel(value) })) ?? namedChoices(schema)
  );
}

/** The values a schema node states itself, by `const` or `enum`, or `undefined` for neither. */
export function statedValues(node: JsonSchema): readonly unknown[] | undefined {
  return 'const' in node ? [node.const] : node.enum;
}

/**
 * The one schema a resolved node only wraps, drawn in the node's place: the member of a
 * single-member `allOf` (Pydantic wraps a `$ref` this way), or the only member of a union
 * beside `null`. `undefined` for a node that is drawn itself.
 */
export function wrappedSchema(node: JsonSchema, root: JsonSchema): JsonSchema | undefined {
  if (statedValues(node) !== undefined) return undefined;
  const members =
    unionMembers(node)?.filter((member) => !isNullSchema(resolveRef(member, root))) ?? node.allOf;
  return members?.length === 1 ? members[0] : undefined;
}

/** The unions a resolved node states: a value takes a member of each. */
export function statedUnions(node: JsonSchema): readonly (readonly JsonSchema[])[] {
  return [node.anyOf, node.oneOf].filter((members) => members !== undefined);
}

/** The values the members of a union allow between them, or `undefined` when one is not limited. */
function unitedValues(
  members: readonly JsonSchema[],
  root: JsonSchema,
): readonly unknown[] | undefined {
  const values: unknown[] = [];
  for (const member of members) {
    const allowed = allowedValues(member, root);
    if (allowed === undefined) return undefined;
    values.push(...allowed);
  }
  return values;
}

/**
 * The values a schema allows, or `undefined` when nothing limits it. What a node states, each
 * part of its `allOf` and each of its unions all hold, so a value is allowed that every one
 * of them that sets a limit allows.
 */
export function allowedValues(
  schema: JsonSchema,
  root: JsonSchema,
): readonly unknown[] | undefined {
  const node = wholeNode(schema, root);
  const [first, ...others] = [
    statedValues(node),
    isNullSchema(node) ? [null] : undefined,
    ...(node.allOf ?? []).map((part) => allowedValues(part, root)),
    ...statedUnions(node).map((members) => unitedValues(members, root)),
  ].filter((limit) => limit !== undefined);
  return first?.filter((value) => others.every((limit) => isAllowed(limit, value)));
}

/** Whether `value` is one of the `allowed` ones, an equal copy of an object or a list too. */
export function isAllowed(allowed: readonly unknown[], value: unknown): boolean {
  return allowed.some((one) => jsonEqual(one, value));
}

/** The only one of the `allowed` values, or `undefined` when there are more or none. */
function soleValue(allowed: readonly unknown[]): unknown {
  return allowed.length === 1 ? allowed[0] : undefined;
}

/** The one value a field is fixed to, `null` aside where it may also be `null`. */
export function fixedValue(allowed: readonly unknown[]): unknown {
  const given = allowed.filter((value) => value !== null);
  return soleValue(given.length === 0 ? allowed : given);
}

/**
 * The schema of an object schema's property `name`, or `undefined` when nothing declares it:
 * its own, those of each part of its `allOf`, and in a union those of its members.
 */
function propertySchema(
  schema: JsonSchema,
  name: string,
  root: JsonSchema,
): JsonSchema | undefined {
  const node = wholeNode(schema, root);
  const inUnion = (members: readonly JsonSchema[]): JsonSchema | undefined => {
    const held = members
      .filter((member) => !isNullSchema(resolveRef(member, root)))
      .map((member) => propertySchema(member, name, root));
    if (held.every((property) => property === undefined)) return undefined;
    return { anyOf: held.map((property) => property ?? {}) };
  };
  const declared = [
    ownValue(node.properties, name),
    ...(node.allOf ?? []).map((part) => propertySchema(part, name, root)),
    ...statedUnions(node).map(inUnion),
  ].filter((property) => property !== undefined);
  return declared.length > 1 ? { allOf: declared } : declared[0];
}

/** The values an object schema allows its property `name`, or `undefined` for any. */
export function propertyValues(
  schema: JsonSchema,
  name: string,
  root: JsonSchema,
): readonly unknown[] | undefined {
  const property = propertySchema(schema, name, root);
  return property === undefined ? undefined : allowedValues(property, root);
}

/**
 * The single tag value a discriminated-union variant pins on the discriminator
 * property (Pydantic emits it as `const`, or a single-entry `enum`), or
 * `undefined` if the variant does not constrain that property to one value.
 */
export function variantTag(variant: JsonSchema, propertyName: string, root: JsonSchema): unknown {
  return soleValue(propertyValues(variant, propertyName, root) ?? []);
}
