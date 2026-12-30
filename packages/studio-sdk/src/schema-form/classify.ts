/**
 * The single source of truth for "what kind of field is this schema?". Both the
 * renderer and the validator classify through here so a construct is treated
 * identically everywhere. Classification resolves `$ref`, normalizes `anyOf`/
 * `oneOf` (null-union → nullable single field; multi-member → variant selector),
 * and lands every shape it has no structured editor for on the explicit `json`
 * kind (a free-form JSON textarea) — a field is never silently dropped, and a
 * shapeless one is edited as the JSON it is rather than dead-ending on a badge.
 */
import { isRecord } from '../guards';
import type { ClassifiedField, DateConstraints, FieldModel, UnionVariant } from './field-model';
import {
  choicesOf,
  type EnumOption,
  filledText,
  isNullSchema,
  resolveRef,
  schemaNode,
  typeList,
  unionMembers,
  variantTag,
  wrappedSchema,
} from './resolve';
import {
  expressionAnnotation,
  isAttachment,
  isTemplatedText,
  mediaUpload,
  withSiteDrawing,
} from './string-annotations';
import type { FormControl, FormInputMode, JsonSchema } from './types';
import { variantLabels } from './variant-label';

/**
 * Land a shape the form has no structured editor for on the free-form JSON
 * fallback (a mono JSON textarea) rather than a dead badge — a field is never
 * silently dropped, and "any JSON" is the honest affordance for a shapeless one.
 * `jsonType` is the container a valid buffer must parse to; `nullable` carries
 * through so a nullable shape still accepts JSON `null`.
 */
function jsonFallback(
  schema: JsonSchema,
  jsonType: 'object' | 'array' | 'any',
  reason: string,
  title: string | undefined,
  description: string | undefined,
  nullable = false,
): ClassifiedField {
  return { model: { kind: 'json', jsonType, reason }, nullable, schema, title, description };
}

// const pins a single value. Null-acceptance is fully decidable here: the one
// permitted value either IS null or it is not. Without this, a `const: null`
// field would seed to null and then fail the validator's upstream "must not be
// null" gate before the equality check ever ran — permanently invalid.
function classifyConst(
  resolved: JsonSchema,
  title: string | undefined,
  description: string | undefined,
): ClassifiedField {
  return {
    model: { kind: 'const', value: resolved.const },
    nullable: resolved.const === null,
    schema: resolved,
    title,
    description,
  };
}

// The supported `control` values, as a record so the type and the runtime set
// stay coupled: a value added to FormControl is a compile error here until it is
// listed.
const FORM_CONTROLS: Record<FormControl, true> = {
  chips: true,
  textarea: true,
  dropdown: true,
  radio: true,
};

/**
 * The `control` keyword off a property, narrowed to a supported value, or
 * `undefined` for an absent or unrecognized one. Read defensively (the schema is
 * permissive): a value outside the set reads as absent, so the field renders its
 * default control — the server ask door is the authority that refuses it.
 */
function controlOf(resolved: JsonSchema): FormControl | undefined {
  const raw: unknown = resolved.control;
  return typeof raw === 'string' && Object.hasOwn(FORM_CONTROLS, raw)
    ? (raw as FormControl)
    : undefined;
}

function classifyChoice(
  resolved: JsonSchema,
  options: readonly EnumOption[],
  title: string | undefined,
  description: string | undefined,
): ClassifiedField {
  const nullable = options.some((option) => option.value === null);
  return {
    model: { kind: 'enum', options, control: controlOf(resolved) },
    nullable,
    schema: resolved,
    title,
    description,
  };
}

// anyOf/oneOf union normalization. The wrapper is the property site, so its
// drawing keywords are carried onto every member before the members classify.
function classifyUnion(
  resolved: JsonSchema,
  members: readonly JsonSchema[],
  root: JsonSchema,
  title: string | undefined,
  description: string | undefined,
): ClassifiedField {
  const nonNull = members
    .filter((member) => !isNullSchema(resolveRef(member, root)))
    .map((member) => withSiteDrawing(schemaNode(member), resolved));
  const nullable = nonNull.length !== members.length;
  if (nonNull.length === 0) {
    // Every member is `null` — degenerate, but `null` is still valid, so edit
    // it as JSON (nullable) rather than dead-ending on a badge.
    return jsonFallback(
      resolved,
      'any',
      'union with no non-null members',
      title,
      description,
      true,
    );
  }
  const discriminator = resolved.discriminator?.propertyName;
  const tags = nonNull.map((member) =>
    discriminator === undefined ? undefined : variantTag(member, discriminator, root),
  );
  const labels = variantLabels(nonNull, tags, root);
  const variants: UnionVariant[] = nonNull.map((member, index) => ({
    label: labels[index] ?? '',
    tag: tags[index],
    schema: member,
  }));
  return {
    model: { kind: 'union', variants, discriminator, members },
    nullable,
    schema: resolved,
    title,
    description,
  };
}

// A node that only wraps another schema: delegate to that schema. The wrapper is the
// property site, so its words win, and its drawing keywords hold where that schema has none;
// a union wraps one beside `null`.
function classifyWrapper(
  resolved: JsonSchema,
  wrapped: JsonSchema,
  root: JsonSchema,
  title: string | undefined,
  description: string | undefined,
): ClassifiedField {
  const inner = classifySchema(withSiteDrawing(schemaNode(wrapped), resolved), root);
  const besideNull = (unionMembers(resolved) ?? []).length > 1;
  return {
    model: inner.model,
    nullable: besideNull || inner.nullable,
    schema: inner.schema,
    title: title ?? inner.title,
    description: description ?? inner.description,
  };
}

// An intersection of several schemas is not a form-renderable construct.
function classifyAllOf(
  resolved: JsonSchema,
  title: string | undefined,
  description: string | undefined,
): ClassifiedField {
  // Whether the intersection accepts `null` is not statically decidable here
  // (it does iff EVERY member does), and the json escape hatch only enforces
  // what it KNOWS — so stay permissive like `jsonType: 'any'` itself and let
  // the server-side contract be the authority, rather than rejecting a null
  // the schema may well permit (e.g. an intersection of open schemas).
  return jsonFallback(
    resolved,
    'any',
    'allOf intersection of multiple schemas',
    title,
    description,
    true,
  );
}

/**
 * The platform date constraints on a `date`/`date-time` string property, or
 * `undefined` for a plain or non-date string. Each key is read defensively (the schema is
 * permissive); a date property with no constraint key classifies with `date: undefined`
 * and draws the plain date or date-time control with no bounds.
 */
function dateConstraints(resolved: JsonSchema): DateConstraints | undefined {
  if (resolved.format !== 'date' && resolved.format !== 'date-time') return undefined;
  const min = typeof resolved.minDate === 'string' ? resolved.minDate : undefined;
  const max = typeof resolved.maxDate === 'string' ? resolved.maxDate : undefined;
  const unavailable = Array.isArray(resolved.unavailableDates)
    ? resolved.unavailableDates.filter((day): day is string => typeof day === 'string')
    : [];
  const rangeStart = typeof resolved.rangeStart === 'string' ? resolved.rangeStart : undefined;
  const minDays = typeof resolved.minDays === 'number' ? resolved.minDays : undefined;
  const maxDays = typeof resolved.maxDays === 'number' ? resolved.maxDays : undefined;
  if (
    min === undefined &&
    max === undefined &&
    unavailable.length === 0 &&
    rangeStart === undefined &&
    minDays === undefined &&
    maxDays === undefined
  ) {
    return undefined;
  }
  return { min, max, unavailable, rangeStart, minDays, maxDays };
}

// The supported `inputMode` values, as a record so the type and the runtime set
// stay coupled: a value added to FormInputMode is a compile error here until it
// is listed.
const INPUT_MODES: Record<FormInputMode, true> = {
  text: true,
  numeric: true,
  decimal: true,
  tel: true,
  email: true,
  url: true,
};

/**
 * The `inputMode` keyword off a string property, narrowed to a supported value, or
 * `undefined` for an absent or unrecognized one. Read defensively (the schema is
 * permissive): a value outside the set reads as absent, so the field renders as a
 * plain text box — the server ask door is the authority that refuses it.
 */
function inputModeOf(resolved: JsonSchema): FormInputMode | undefined {
  const raw: unknown = resolved.inputMode;
  return typeof raw === 'string' && Object.hasOwn(INPUT_MODES, raw)
    ? (raw as FormInputMode)
    : undefined;
}

function classifyString(
  resolved: JsonSchema,
  title: string | undefined,
  description: string | undefined,
  nullable: boolean,
): ClassifiedField {
  return {
    model: {
      kind: 'string',
      format: resolved.format,
      inputMode: inputModeOf(resolved),
      multiline: controlOf(resolved) === 'textarea',
      maxLength: typeof resolved.maxLength === 'number' ? resolved.maxLength : undefined,
      minLength: typeof resolved.minLength === 'number' ? resolved.minLength : undefined,
      media: mediaUpload(resolved),
      expression: expressionAnnotation(resolved),
      date: dateConstraints(resolved),
    },
    nullable,
    schema: resolved,
    title,
    description,
  };
}

function classifyArray(
  resolved: JsonSchema,
  root: JsonSchema,
  title: string | undefined,
  description: string | undefined,
  nullable: boolean,
): ClassifiedField {
  if (resolved.items === undefined) {
    // A bare array with no item schema: no per-item editor to build, but the
    // value is still a JSON array — edit it whole as free-form JSON.
    return jsonFallback(
      resolved,
      'array',
      'array without an items schema',
      title,
      description,
      nullable,
    );
  }
  // An array whose items are a FIXED set of strings (a choice list on the
  // items) is a multi-select: a checkbox group over a known
  // option set. An array of free strings keeps the add/remove `array` field.
  const items = resolveRef(resolved.items, root);
  const itemTypes = typeList(items);
  const isStringItems = itemTypes.length === 1 && itemTypes[0] === 'string';
  const options = choicesOf(items) ?? [];
  if (isStringItems && options.length > 0) {
    return {
      model: { kind: 'multiselect', options, control: controlOf(resolved) },
      nullable,
      schema: resolved,
      title,
      description,
    };
  }
  return {
    // The attachment mark sits on the (ref-resolved) items, the type's own schema.
    model: { kind: 'array', items: resolved.items, attachments: isAttachment(items) },
    nullable,
    schema: resolved,
    title,
    description,
  };
}

/** The first example of a map's key schema, or `undefined` when it gives no string. */
function keyExampleOf(resolved: JsonSchema): string | undefined {
  const keys: unknown = resolved.propertyNames;
  if (!isRecord(keys) || !Array.isArray(keys.examples)) return undefined;
  const example: unknown = keys.examples[0];
  return typeof example === 'string' ? example : undefined;
}

function classifyObject(
  resolved: JsonSchema,
  title: string | undefined,
  description: string | undefined,
  nullable: boolean,
): ClassifiedField {
  if (resolved.properties === undefined) {
    // A free-form object typed by a VALUE SCHEMA (`additionalProperties` is a
    // schema, not `false`/`true`/absent) is a string→X map — renderable as
    // key/value rows. A boolean/absent `additionalProperties` carries no value
    // type to build an entry editor from, so it falls through to the free-form
    // JSON editor (constrained to a JSON object).
    // Read as `unknown`: the value is parsed JSON, where `additionalProperties:
    // null` is possible and `typeof null === 'object'` would otherwise classify
    // it as a record with a `null` value schema.
    const additional: unknown = resolved.additionalProperties;
    if (typeof additional === 'object' && additional !== null) {
      return {
        model: {
          kind: 'record',
          values: additional as JsonSchema,
          keyExample: keyExampleOf(resolved),
        },
        nullable,
        schema: resolved,
        title,
        description,
      };
    }
    return jsonFallback(
      resolved,
      'object',
      'free-form object with no property schema',
      title,
      description,
      nullable,
    );
  }
  const properties: (readonly [string, JsonSchema])[] = Object.entries(resolved.properties);
  const required = new Set(resolved.required ?? []);
  return {
    model: { kind: 'object', properties, required, shape: resolved.properties },
    nullable,
    schema: resolved,
    title,
    description,
  };
}

// Type-driven classification: a single non-null JSON type maps to its structured
// editor; no type, several types, or an unrecognized one lands on the JSON fallback.
function classifyByType(
  resolved: JsonSchema,
  root: JsonSchema,
  title: string | undefined,
  description: string | undefined,
): ClassifiedField {
  const types = typeList(resolved);
  const nonNullTypes = types.filter((type) => type !== 'null');
  const nullableByType = nonNullTypes.length !== types.length;

  const type = nonNullTypes[0];
  if (nonNullTypes.length === 0 || type === undefined) {
    // No `type` at all (an open `{}` schema, or `type: "null"` alone) accepts any
    // JSON — the classic "any" field. Edit it as free-form JSON. Nullable is
    // always true here: `type: "null"` declares it, and an open schema with no
    // type keyword permits null like any other value (`nullableByType` would say
    // false for it only because there is no type list to find "null" in).
    return jsonFallback(
      resolved,
      'any',
      'schema declares no renderable type',
      title,
      description,
      true,
    );
  }
  if (nonNullTypes.length > 1) {
    return jsonFallback(
      resolved,
      'any',
      `multiple JSON types (${nonNullTypes.join(', ')}) without a discriminator`,
      title,
      description,
      nullableByType,
    );
  }
  switch (type) {
    case 'string':
      return classifyString(resolved, title, description, nullableByType);
    case 'number':
      return {
        model: { kind: 'number', integer: false },
        nullable: nullableByType,
        schema: resolved,
        title,
        description,
      };
    case 'integer':
      return {
        model: { kind: 'number', integer: true },
        nullable: nullableByType,
        schema: resolved,
        title,
        description,
      };
    case 'boolean':
      return {
        model: { kind: 'boolean', control: controlOf(resolved) },
        nullable: nullableByType,
        schema: resolved,
        title,
        description,
      };
    case 'array':
      return classifyArray(resolved, root, title, description, nullableByType);
    case 'object':
      return classifyObject(resolved, title, description, nullableByType);
    default:
      return jsonFallback(
        resolved,
        'any',
        `unrecognized type "${String(type)}"`,
        title,
        description,
        nullableByType,
      );
  }
}

/**
 * A property typed as the platform's templated text. A node carrying the type's
 * `x-tai42-templated-text` mark IS the type's schema, so its title and description
 * name the TYPE, never the field: only a property site apart from it — the `$ref`
 * pointing at the type, or a union wrapper (the union path keeps the wrapper's
 * words) — labels the field. An inlined type node is therefore word-less here, and
 * the field falls back to its property key. The expression annotation is read off the
 * resolved node, which carries the property site's annotation (see {@link classifySchema}).
 */
function classifyTemplatedText(raw: JsonSchema, resolved: JsonSchema): ClassifiedField {
  const site = isTemplatedText(raw) ? undefined : raw;
  return {
    model: { kind: 'templated-text', expression: expressionAnnotation(resolved) },
    nullable: false,
    schema: resolved,
    title: filledText(site?.title),
    description: filledText(site?.description),
  };
}

/**
 * Classify a schema node (resolving `$ref` first). `wrapper` metadata (a
 * ref-site title/description) is threaded down so a `{ $ref, title }` or a
 * null-union wrapper keeps its property-level label. A drawing keyword beside a
 * `$ref` is a property-site key that `$ref` resolution would drop, so it is carried
 * onto the resolved node; a referenced definition that carries its own keeps it
 * (see {@link withSiteDrawing}).
 */
export function classifySchema(raw: JsonSchema, root: JsonSchema): ClassifiedField {
  const resolved = withSiteDrawing(resolveRef(raw, root), raw);
  if (isTemplatedText(resolved)) return classifyTemplatedText(raw, resolved);
  const title = filledText(raw.title) ?? filledText(resolved.title);
  const description = filledText(raw.description) ?? filledText(resolved.description);

  if ('const' in resolved) return classifyConst(resolved, title, description);
  const choices = choicesOf(resolved);
  if (choices !== undefined) return classifyChoice(resolved, choices, title, description);
  const wrapped = wrappedSchema(resolved, root);
  if (wrapped !== undefined) return classifyWrapper(resolved, wrapped, root, title, description);
  const members = unionMembers(resolved);
  if (members !== undefined) return classifyUnion(resolved, members, root, title, description);
  if (resolved.allOf !== undefined) return classifyAllOf(resolved, title, description);
  return classifyByType(resolved, root, title, description);
}

/** Whether a field of each kind that holds no value looks like one that holds an empty one. */
const EMPTY_LOOKS_UNSET: Record<FieldModel['kind'], boolean> = {
  boolean: true,
  enum: true,
  multiselect: true,
  array: true,
  record: true,
  object: true,
  union: true,
  string: false,
  number: false,
  json: false,
  'templated-text': false,
  const: false,
};

/**
 * Whether a field offers "Not set" as a choice: it takes `null`, its object does not ask for it,
 * and its control does not tell no value from an empty one.
 */
export function offersNotSet({ model, nullable }: ClassifiedField, required: boolean): boolean {
  return nullable && !required && EMPTY_LOOKS_UNSET[model.kind];
}
