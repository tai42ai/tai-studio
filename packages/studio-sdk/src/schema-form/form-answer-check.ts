/**
 * What a filled form answers, and whether it may be sent. A field left empty is not
 * answered: an empty text (unless the field offers it as a choice), an empty list, a list of
 * typed lines that are all blank, and an optional object whose every field was left empty. It is
 * left out of the answer, so a required one is missing and any other one is not judged. The same holds inside an object of the form.
 * Which fields are shown is read from the values as filled, the empty ones among them.
 */
import { isRecord, ownValue } from '../guards';
import { classifySchema } from './classify';
import type { FieldModel } from './field-model';
import type { JsonSchema, SchemaFormErrors } from './types';
import { activeVariantIndex } from './union';
import type { ValidateOptions } from './validate';
import { joinPath, validateAgainstSchema, validateFilled } from './validate';

/** A form's answer as it is sent, and what is wrong with it (empty when it may be sent). */
export interface FormAnswerCheck {
  readonly answer: unknown;
  readonly errors: SchemaFormErrors;
}

function isBlankLine(item: unknown): boolean {
  return item === undefined || (typeof item === 'string' && item.trim() === '');
}

function isEmptyRecord(value: unknown): boolean {
  return isRecord(value) && Object.keys(value).length === 0;
}

/** What reading the answers out of one filled form shares. */
interface Reading {
  /** The document root, for `$ref` resolution. */
  readonly root: JsonSchema;
  /** Each kept line's path in the answer, with the path of the row it is typed in. */
  readonly lineRows: Map<string, string>;
  /** Each object of the answer, with the values it was filled with. */
  readonly filled: Map<object, Record<string, unknown>>;
}

/** Whether an empty text is one of the choices `schema` offers. */
function offersBlank(schema: JsonSchema, root: JsonSchema): boolean {
  const { model } = classifySchema(schema, root);
  if (model.kind === 'union') return model.variants.some((one) => offersBlank(one.schema, root));
  if (model.kind === 'enum') return model.options.some((option) => option.value === '');
  return model.kind === 'const' && model.value === '';
}

/** The filled `lines` of the typed list at `path`. */
function filledLines(lines: readonly unknown[], path: string, { lineRows }: Reading): unknown[] {
  const filled = [...lines.entries()].filter(([, line]) => !isBlankLine(line));
  filled.forEach(([row], at) => lineRows.set(`${path}[${String(at)}]`, `${path}[${String(row)}]`));
  return filled.map(([, line]) => line);
}

/** The fields of `value` that are answered, `model` the object they are declared in, if any. */
function answeredFields(
  value: Record<string, unknown>,
  model: Extract<FieldModel, { kind: 'object' }> | undefined,
  path: string,
  reading: Reading,
): Record<string, unknown> {
  const fields = Object.entries(value).flatMap(([name, held]): [string, unknown][] => {
    const schema = ownValue(model?.shape, name);
    const given =
      schema === undefined ? held : answerIn(held, schema, joinPath(path, name), reading);
    if (Array.isArray(given) && given.length === 0) return [];
    if (given === '' && (schema === undefined || !offersBlank(schema, reading.root))) return [];
    const emptied = isEmptyRecord(given) && !isEmptyRecord(held);
    return emptied && model?.required.has(name) !== true ? [] : [[name, given]];
  });
  const answer = Object.fromEntries(fields);
  reading.filled.set(answer, value);
  return answer;
}

/** The fields left empty that a `visibleWhen` rule of the form's `model` compares: empty texts. */
function comparedBlanks(
  value: Record<string, unknown>,
  model: Extract<FieldModel, { kind: 'object' }> | undefined,
): Record<string, unknown> {
  const rules = (model?.properties ?? []).map(([, schema]) => schema.visibleWhen);
  const names = rules.flatMap((rule) =>
    isRecord(rule) && typeof rule.field === 'string' ? [rule.field] : [],
  );
  return Object.fromEntries(
    names.filter((name) => ownValue(value, name) === '').map((name) => [name, '']),
  );
}

/** The `value` of the field at `path` without what is left empty inside it. */
function answerIn(value: unknown, schema: JsonSchema, path: string, reading: Reading): unknown {
  const { model } = classifySchema(schema, reading.root);
  if (model.kind === 'union') {
    const active = activeVariantIndex(value, model.variants, model.discriminator, reading.root);
    const variant = model.variants[active];
    return variant === undefined ? value : answerIn(value, variant.schema, path, reading);
  }
  if (model.kind === 'object' && isRecord(value)) {
    return answeredFields(value, model, path, reading);
  }
  if (model.kind === 'array' && Array.isArray(value)) {
    if (classifySchema(model.items, reading.root).model.kind === 'string') {
      return filledLines(value, path, reading);
    }
    return value.map((item: unknown, at) =>
      answerIn(item, model.items, `${path}[${String(at)}]`, reading),
    );
  }
  return value;
}

/**
 * Check the `value` a person filled `schema`'s form with, and give the answer to send. The
 * answer is the value without the fields left empty and without the blank lines of a typed
 * list, at any depth; an empty text another field's `visibleWhen` reads stays, so whoever takes
 * the answer shows the same fields, and leaves it out then. `errors` is what
 * `validateAgainstSchema` finds in it under `options`, each error of a line on the row the line
 * is typed in. A tool's arguments are no answer: an empty text is a
 * value there, and `validateAgainstSchema` alone judges them.
 */
export function checkFormAnswer(
  schema: JsonSchema,
  value: unknown,
  options?: ValidateOptions,
): FormAnswerCheck {
  if (!isRecord(value)) {
    return { answer: value, errors: validateAgainstSchema(schema, value, options) };
  }
  const { model } = classifySchema(schema, schema);
  const object = model.kind === 'object' ? model : undefined;
  const reading: Reading = { root: schema, lineRows: new Map(), filled: new Map() };
  const given = answeredFields(value, object, '', reading);
  const errors = Object.entries(validateFilled(schema, given, reading.filled, options)).map(
    ([path, message]) => [reading.lineRows.get(path) ?? path, message] as const,
  );
  const answer = { ...comparedBlanks(value, object), ...given };
  return { answer, errors: Object.fromEntries(errors) };
}
