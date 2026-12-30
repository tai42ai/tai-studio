/**
 * What a filled form answers, and whether it may be sent. A field nothing is filled in counts as
 * not given, at any depth: a required one is missing, an optional one is left out of the answer,
 * unless a key was typed into a map in it. One whose absence would change what the form shows
 * (another field's `visibleWhen`, the member of a union) stays, and is judged and sent as it is;
 * so does an object whose empty fields change that, and a field that is not shown.
 */
import { isRecord, ownValue } from '../guards';
import { classifySchema } from './classify';
import type { FieldModel } from './field-model';
import type { JsonSchema, SchemaFormErrors } from './types';
import { isLeftEmpty } from './unfilled';
import { activeVariantIndex, keepDrawnVariant, shownVariantIndex } from './union';
import type { ValidateOptions } from './validate';
import { validateAgainstSchema } from './validate';
import { isFieldVisible } from './visibility';

/** A form's answer as it is sent, and what is wrong with it (empty when it may be sent). */
export interface FormAnswerCheck {
  readonly answer: unknown;
  readonly errors: SchemaFormErrors;
}

/** What one reading of a form's value shares. */
interface Reading {
  /** The document root, for `$ref` resolution. */
  readonly root: JsonSchema;
  /** Whether a list of no item is given (see {@link ValidateOptions}). */
  readonly emptyListIsGiven: boolean;
}

type ModelOf<K extends FieldModel['kind']> = Extract<FieldModel, { kind: K }>;

/** Whether the object `value` shows the same fields when its field `name` holds `given`. */
function showsAlikeWith(
  name: string,
  given: unknown,
  value: Record<string, unknown>,
  model: ModelOf<'object'>,
): boolean {
  const { shape } = model;
  return model.properties.every(
    ([field, schema]) =>
      schema.visibleWhen?.field !== name ||
      isFieldVisible(field, shape, value) ===
        isFieldVisible(field, shape, { ...value, [name]: given }),
  );
}

function givenFields(
  value: Record<string, unknown>,
  model: ModelOf<'object'>,
  reading: Reading,
): Record<string, unknown> {
  const given = Object.entries(value).flatMap(([name, held]): [string, unknown][] => {
    const field = ownValue(model.shape, name);
    if (field === undefined || !isFieldVisible(name, model.shape, value)) return [[name, held]];
    const leftOut =
      !model.required.has(name) && isLeftEmpty(held, field, reading.root, reading.emptyListIsGiven);
    const sent = leftOut ? undefined : givenIn(held, field, reading);
    if (!showsAlikeWith(name, sent, value, model)) return [[name, held]];
    return leftOut ? [] : [[name, sent]];
  });
  return Object.fromEntries(given);
}

/** The `value` of `schema` without the optional fields nothing is filled in. */
function givenIn(value: unknown, schema: JsonSchema, reading: Reading): unknown {
  const { root } = reading;
  const { model } = classifySchema(schema, root);
  if (model.kind === 'union') {
    const { variants, discriminator, members } = model;
    const shown = shownVariantIndex(value, model, root);
    const variant = variants[shown];
    if (variant === undefined) return value;
    const given = givenIn(value, variant.schema, reading);
    const readsAs = (held: unknown): number =>
      activeVariantIndex(held, variants, discriminator, root);
    if (readsAs(given) !== readsAs(value)) return value;
    keepDrawnVariant(given, members, shown);
    return given;
  }
  if (model.kind === 'array' && Array.isArray(value)) {
    return value.map((item: unknown) => givenIn(item, model.items, reading));
  }
  if (!isRecord(value)) return value;
  if (model.kind === 'record') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, givenIn(entry, model.values, reading)]),
    );
  }
  return model.kind === 'object' ? givenFields(value, model, reading) : value;
}

/**
 * Check the `value` a person filled `schema`'s form with, and give the answer to send: the value
 * without its optional fields nothing is filled in, and what `validateAgainstSchema` finds in
 * that under `options`. A tool's arguments are no answer: an empty text is a value there, and
 * `validateAgainstSchema` alone judges them.
 */
export function checkFormAnswer(
  schema: JsonSchema,
  value: unknown,
  options?: ValidateOptions,
): FormAnswerCheck {
  const answer = givenIn(value, schema, {
    root: schema,
    emptyListIsGiven: options?.emptyListIsGiven === true,
  });
  return {
    answer,
    errors: validateAgainstSchema(schema, answer, { ...options, emptyIsMissing: true }),
  };
}
