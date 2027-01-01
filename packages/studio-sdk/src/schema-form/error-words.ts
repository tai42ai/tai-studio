/**
 * What can be wrong in a form, and the sentence for each: the one table of the package's own
 * sentences, and the type of the table a host gives in its place.
 */
import { type KeyValueRowFault, keyValueRowFaultSentence } from '../components/key-value-rows';
import { inexactNumberSentence } from '../exact-json';
import { formatBytes } from '../format';

/** Which media value is wrong: the one the form holds, a pasted one, or a chosen file by its name. */
export type MediaErrorSource =
  { readonly from: 'value' | 'paste' } | { readonly from: 'file'; readonly name: string };

/**
 * Everything that can be wrong in a form, by its kind, with the values that say how: a bound
 * (`min`, `max`, always inclusive but for `exclusive_minimum`), a name, a count or a reason.
 */
export interface FormErrorValues {
  /** A required value is missing: the field's property name, or an item's place in its list from 1. */
  readonly required: { readonly name: string | number };
  /** The value is of another type. `json` where the field is a free-form JSON one. */
  readonly type: {
    readonly type: 'string' | 'integer' | 'number' | 'boolean' | 'array' | 'object';
    readonly json: boolean;
  };
  /** The value is `null` where none is taken. */
  readonly null: object;
  /** The value is not the one the schema pins, given as its label. */
  readonly const: { readonly value: string };
  /** The value is none of the offered choices. */
  readonly enum: object;
  /** The value fits no member of a union. */
  readonly variant: object;
  /** The text breaks its `format`; a `uri-reference` is told as `uri`. */
  readonly format: {
    readonly format: 'email' | 'uri' | 'uuid' | 'date' | 'time' | 'date-time';
  };
  /** The text does not match its `pattern`. */
  readonly pattern: object;
  /** The schema's own `pattern` cannot be read. */
  readonly invalid_pattern: object;
  readonly min_length: { readonly min: number };
  readonly max_length: { readonly max: number };
  readonly minimum: { readonly min: number };
  /** The number is not above `min`. */
  readonly exclusive_minimum: { readonly min: number };
  readonly maximum: { readonly max: number };
  /** The integer is outside the range in which every integer is held exactly. */
  readonly integer_range: { readonly min: number; readonly max: number };
  readonly min_items: { readonly min: number };
  readonly max_items: { readonly max: number };
  /** The date is before `min`, a `YYYY-MM-DD`. */
  readonly min_date: { readonly min: string };
  /** The date is after `max`, a `YYYY-MM-DD`. */
  readonly max_date: { readonly max: string };
  readonly date_unavailable: object;
  /** A range ends before it starts, by its dates or, on one date, by its times. */
  readonly range_order: { readonly by: 'date' | 'time' };
  /** A range spans `days`, past the `broken` one of the bounds the schema sets. */
  readonly range_span: {
    readonly broken: 'min' | 'max';
    readonly days: number;
    readonly min: number | undefined;
    readonly max: number | undefined;
  };
  /** A control was left holding a part of a value, by its input type. */
  readonly unfinished: { readonly input: 'date' | 'time' | 'datetime-local' | 'number' };
  /** The text of a free-form JSON field is no JSON, for the parser's `reason`. */
  readonly json_syntax: { readonly reason: string };
  /** The text of a free-form JSON field is JSON of another type than the field takes. */
  readonly json_type: { readonly expected: 'object' | 'array' | 'not_null' };
  /** The text of a free-form JSON field states a number that cannot be held exactly. */
  readonly json_number: { readonly number: string };
  /** A media value is over its cap, both in bytes. */
  readonly max_bytes: {
    readonly source: MediaErrorSource;
    readonly size: number;
    readonly max: number;
  };
  /** A media value is of the MIME type `type`, which the field's `accepted` does not take. */
  readonly media_type: {
    readonly source: MediaErrorSource;
    readonly type: string;
    readonly accepted: string;
  };
  /** `count` files were dropped at once on a field of one. */
  readonly one_file: { readonly count: number };
  /** The chosen file could not be read, for the browser's `reason` where it gave one. */
  readonly file_unreadable: { readonly name: string; readonly reason: string | undefined };
  /** The chosen file was read, and gave no encoded value. */
  readonly file_not_encoded: { readonly name: string };
  /** An attachment's upload failed, for the server's or the network's `reason`. */
  readonly upload_failed: { readonly name: string; readonly reason: string };
  /** The typed attachment is neither an image's link nor a stored file's id. */
  readonly attachment: object;
  /** A map's entry has no key; `key` is what the field's words call one, where they do. */
  readonly blank_key: { readonly key: string | undefined };
  /** A map's entry repeats the key of an earlier one; `key` as for `blank_key`. */
  readonly duplicate_key: { readonly key: string | undefined };
  /** How many of a map's entries are left out of it, by the fault of their key; `key` as for `blank_key`. */
  readonly unsaved_keys: {
    readonly key: string | undefined;
    readonly blank: number;
    readonly duplicate: number;
  };
  /** A templated text has not exactly one source, its one source is empty, or its parameters are no object. */
  readonly templated_text: { readonly problem: 'not_one_source' | 'empty_source' | 'parameters' };
  /** The stored template picked for a templated text is not offered. */
  readonly template_unavailable: { readonly id: string };
  /** A templated text's parameter is left out, for its missing or repeated name. */
  readonly parameter_unused: KeyValueRowFault;
  /** A templated text's parameters are left out, for want of the source they belong to. */
  readonly parameters_unused: { readonly source: 'inline' | 'stored' };
  /** The suggestions for a text field could not be read. */
  readonly suggestions_failed: { readonly reason: string };
  /** No value can be added: the schema's required fields never end. */
  readonly no_finite_value: object;
}

/** The kinds of {@link FormErrorValues}. */
export type FormErrorKind = keyof FormErrorValues;

/**
 * A sentence for every kind of error a person can read in a form, each made from the values
 * that say what is wrong.
 */
export type FormErrorWords = {
  readonly [K in FormErrorKind]: (values: FormErrorValues[K]) => string;
};

/** One thing wrong in a form: its kind and that kind's values. */
export type FormError<K extends FormErrorKind = FormErrorKind> = {
  readonly [P in K]: { readonly kind: P; readonly values: FormErrorValues[P] };
}[K];

/** The sentence `words` give `error`. */
export function errorSentence<K extends FormErrorKind>(
  words: FormErrorWords,
  error: FormError<K>,
): string {
  return words[error.kind](error.values);
}

const TYPE_SENTENCES: Record<FormErrorValues['type']['type'], string> = {
  string: 'must be a string',
  integer: 'must be an integer',
  number: 'must be a number',
  boolean: 'must be true or false',
  array: 'must be an array',
  object: 'must be an object',
};

const FORMAT_SENTENCES: Record<FormErrorValues['format']['format'], string> = {
  email: 'must be a valid email address',
  uri: 'must be a valid URI',
  uuid: 'must be a valid UUID',
  date: 'must be a valid date (YYYY-MM-DD)',
  time: 'must be a valid time (HH:MM)',
  'date-time': 'must be a valid date-time',
};

const UNFINISHED_SENTENCES: Record<FormErrorValues['unfinished']['input'], string> = {
  date: 'Enter a date',
  time: 'Enter a time',
  'datetime-local': 'Enter a date and a time',
  number: 'Enter a number',
};

const JSON_TYPE_SENTENCES: Record<FormErrorValues['json_type']['expected'], string> = {
  object: 'Must be a JSON object (e.g. {"key": "value"}).',
  array: 'Must be a JSON array (e.g. [1, 2, 3]).',
  not_null: 'Must not be null.',
};

const TEMPLATED_TEXT_SENTENCES: Record<FormErrorValues['templated_text']['problem'], string> = {
  not_one_source: 'must set exactly one of inline content or a stored template id',
  empty_source: 'needs inline content or a stored template',
  parameters: 'kwargs must be an object',
};

const UNUSED_PARAMETERS_SENTENCES: Record<FormErrorValues['parameters_unused']['source'], string> =
  {
    stored:
      'These parameters are left out: no template is picked for them. Pick one or remove them.',
    inline:
      'These parameters are left out: there is no inline text for them. Write it or remove them.',
  };

function mediaSubject(source: MediaErrorSource): string {
  if (source.from === 'file') return `"${source.name}"`;
  return source.from === 'paste' ? 'The pasted value' : 'The value';
}

function unsavedKeys({ key = 'key', blank, duplicate }: FormErrorValues['unsaved_keys']): string {
  const noun = key.toLowerCase();
  const parts: string[] = [];
  if (blank > 0) parts.push(`${String(blank)} entry with a blank ${noun}`);
  if (duplicate > 0) parts.push(`${String(duplicate)} entry with a duplicate ${noun}`);
  return `${parts.join(' and ')} (not saved until fixed)`;
}

/**
 * The package's own sentences, drawn where the host gives no table. A host with words for some
 * kinds alone spreads it under its own.
 */
export const FORM_ERROR_WORDS: FormErrorWords = {
  required: ({ name }) =>
    `"${typeof name === 'number' ? `Item ${String(name)}` : name}" is required`,
  type: ({ type, json }) => (json ? `must be a JSON ${type}` : TYPE_SENTENCES[type]),
  null: () => 'must not be null',
  const: ({ value }) => `must equal ${value}`,
  enum: () => 'must be one of the allowed values',
  variant: () => 'does not match any allowed variant',
  format: ({ format }) => FORMAT_SENTENCES[format],
  pattern: () => 'must match the required pattern',
  invalid_pattern: () => 'has an invalid pattern constraint',
  min_length: ({ min }) => `must be at least ${String(min)} character(s)`,
  max_length: ({ max }) => `must be at most ${String(max)} character(s)`,
  minimum: ({ min }) => `must be at least ${String(min)}`,
  exclusive_minimum: ({ min }) => `must be greater than ${String(min)}`,
  maximum: ({ max }) => `must be at most ${String(max)}`,
  integer_range: ({ min, max }) => `must be between ${String(min)} and ${String(max)}`,
  min_items: ({ min }) => `must have at least ${String(min)} item(s)`,
  max_items: ({ max }) => `must have at most ${String(max)} item(s)`,
  min_date: ({ min }) => `must be on or after ${min}`,
  max_date: ({ max }) => `must be on or before ${max}`,
  date_unavailable: () => 'is not an available date',
  range_order: ({ by }) => `must be on or after the start ${by}`,
  range_span: ({ broken, min, max }) =>
    broken === 'min'
      ? `must span at least ${String(min)} day(s)`
      : `must span at most ${String(max)} day(s)`,
  unfinished: ({ input }) => UNFINISHED_SENTENCES[input],
  json_syntax: ({ reason }) => `Invalid JSON: ${reason}`,
  json_type: ({ expected }) => JSON_TYPE_SENTENCES[expected],
  json_number: ({ number }) => inexactNumberSentence(number),
  max_bytes: ({ source, size, max }) =>
    `${mediaSubject(source)} is ${formatBytes(size)}, over the ${formatBytes(max)} limit.`,
  media_type: ({ source, type, accepted }) =>
    `${mediaSubject(source)} is ${type}, which does not match the required ${accepted}.`,
  one_file: ({ count }) =>
    `This field takes one file, and ${String(count)} were dropped. Drop one.`,
  file_unreadable: ({ name, reason }) => reason ?? `Failed to read "${name}".`,
  file_not_encoded: ({ name }) => `Could not read "${name}" as an encoded value.`,
  upload_failed: ({ reason }) => reason,
  attachment: () => "Type an image's http or https link or its data: URI, or a stored file's id.",
  blank_key: ({ key = 'Key' }) => `${key} is required`,
  duplicate_key: ({ key = 'key' }) => `Duplicate ${key.toLowerCase()}`,
  unsaved_keys: unsavedKeys,
  templated_text: ({ problem }) => TEMPLATED_TEXT_SENTENCES[problem],
  template_unavailable: ({ id }) => `The stored template "${id}" is not available.`,
  parameter_unused: (fault) => keyValueRowFaultSentence(fault, 'Parameter'),
  parameters_unused: ({ source }) => UNUSED_PARAMETERS_SENTENCES[source],
  suggestions_failed: ({ reason }) => `Suggestions are unavailable: ${reason}`,
  no_finite_value: () =>
    'SchemaForm: the schema admits no finite value: its required properties refer back to their own definition with no null accepted on the way',
};
