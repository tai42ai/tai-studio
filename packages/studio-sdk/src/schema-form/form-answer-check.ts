/**
 * What a filled form answers, and whether it may be sent. A field nothing is filled in counts as
 * not given, at any depth: a required one is missing, an optional one is judged and sent as it
 * stands. So is the answer whole: nothing is taken out of it.
 */
import type { JsonSchema, SchemaFormErrors } from './types';
import type { ValidateOptions } from './validate';
import { validateAgainstSchema } from './validate';

/** A form's answer as it is sent, and what is wrong with it (empty when it may be sent). */
export interface FormAnswerCheck {
  readonly answer: unknown;
  readonly errors: SchemaFormErrors;
}

/**
 * Check the `value` a person filled `schema`'s form with, and give the answer to send: the value
 * as it stands. `errors` is what `validateAgainstSchema` finds in it under `options`, a required
 * field nothing is filled in missing. A tool's arguments are no answer: an empty text is a value
 * there, and `validateAgainstSchema` judges them without `emptyIsMissing`.
 */
export function checkFormAnswer(
  schema: JsonSchema,
  value: unknown,
  options?: ValidateOptions,
): FormAnswerCheck {
  const errors = validateAgainstSchema(schema, value, { ...options, emptyIsMissing: true });
  return { answer: value, errors };
}
