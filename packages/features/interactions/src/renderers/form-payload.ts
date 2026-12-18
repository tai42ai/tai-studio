/**
 * A form question as the form answer reads it: the schema, and the prefilled data, pages and
 * reactions, each at its empty default where the question carries none.
 */
import type { FormData, FormOption, FormPage, FormReactions, Interaction } from '@tai42/api-client';
import type { JsonSchema } from '@tai42/studio-sdk';

import { isPlainObject } from './answer-schema';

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
  if (!isPlainObject(schema)) {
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
