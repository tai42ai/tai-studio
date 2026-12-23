/**
 * A form question as the form answer reads it: the schema, and the prefilled data, pages and
 * reactions, each at its empty default where the question carries none; and the value it opens on.
 */
import type { FormData, FormOption, FormPage, FormReactions, Interaction } from '@tai42/api-client';

import { isRecord } from '../../guards';
import { defaultValueForSchema } from '../../schema-form/default-value';
import type { JsonSchema } from '../../schema-form/types';

/** The data of a form sent with none: no prefilled value, no per-send choices. */
const NO_DATA: FormData = { values: {}, options: {} };

/** An inert reactions declaration — a static form that never calls a reaction handler. */
const NO_REACTIONS: FormReactions = {
  field_changed: [],
  page_advanced: [],
  submitted: false,
  choices: [],
};

/** The form, or the loud message to show when a block is malformed. */
export type ParsedForm =
  | { readonly malformed: string }
  | {
      readonly schema: JsonSchema;
      readonly values: Record<string, unknown>;
      readonly options: Record<string, readonly FormOption[]>;
      readonly pages: readonly FormPage[];
      readonly reactions: FormReactions;
    };

/**
 * The form of `interaction`. An absent block leaves the bare form; a malformed one is a LOUD
 * message, never a silent drop — the server validates each before delivery, so a bad shape
 * here is a corrupt frame.
 */
export function parseFormPayload({
  format_payload,
  data,
  pages,
  reactions,
}: Interaction): ParsedForm {
  const schema = format_payload.schema;
  if (!isRecord(schema)) {
    return { malformed: 'This form question is malformed: its schema must be an object.' };
  }
  if (data?.malformed === true) {
    return {
      malformed:
        'This form question is malformed: its prefilled data is not in the expected shape.',
    };
  }
  if (pages?.malformed === true) {
    return {
      malformed: 'This form question is malformed: its pages are not in the expected shape.',
    };
  }
  if (reactions?.malformed === true) {
    return {
      malformed: 'This form question is malformed: its reactions are not in the expected shape.',
    };
  }
  const { values, options } = data?.value ?? NO_DATA;
  return {
    schema,
    values,
    options,
    pages: pages?.value ?? [],
    reactions: reactions?.value ?? NO_REACTIONS,
  };
}

/**
 * The initial form value: the schema's defaults with any per-send `values` laid over
 * the top-level properties. A form schema is object-shaped, so the overlay is a
 * shallow merge; a non-object seed (no valid property to key onto) keeps the default.
 */
export function initialFormValue(schema: JsonSchema, values: Record<string, unknown>): unknown {
  const base = defaultValueForSchema(schema);
  if (Object.keys(values).length === 0) return base;
  return isRecord(base) ? { ...base, ...values } : base;
}
