/**
 * The input a template's close program takes, as the Edit declarations dialog holds it: the
 * value it starts from, and what still keeps it from being sent.
 */
import {
  defaultValueForSchema,
  type JsonSchema,
  NoFiniteValueError,
  type SchemaFormErrors,
  validateAgainstSchema,
} from '@tai42/studio-sdk';

/** The close input as the form holds it. */
export interface CloseInput {
  readonly value: unknown;
  /** Why the form cannot be filled at all; `null` when it can. */
  readonly unfillable: string | null;
}

/** The close input's starting value; a schema that admits no finite one says so. */
export function seedCloseInput(templateName: string, schema: JsonSchema | null): CloseInput {
  if (schema === null) return { value: {}, unfillable: null };
  try {
    return { value: defaultValueForSchema(schema), unfillable: null };
  } catch (error) {
    if (!(error instanceof NoFiniteValueError)) throw error;
    const unfillable = `The close program of template '${templateName}' cannot be given an input: ${error.message}`;
    console.error(unfillable, error);
    return { value: undefined, unfillable };
  }
}

/** Why the close input cannot be sent, keyed by field path; `''` is the input as a whole. */
export function closeInputErrors(schema: JsonSchema | null, value: unknown): SchemaFormErrors {
  if (schema === null) return {};
  // The request's `close` is always an object, whatever the schema admits.
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { '': 'The close input must be an object. Fill it in to close these records.' };
  }
  return validateAgainstSchema(schema, value);
}
