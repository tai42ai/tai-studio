/**
 * The form payload as the form answer reads it: the schema, and the optional prefilled
 * data, pages and reactions blocks, each checked against its contract shape.
 */
import type { FormOption, FormPage, FormReactions } from '@tai42/api-client';
import { schemas } from '@tai42/api-client';
import type { JsonSchema } from '@tai42/studio-sdk';

import { isPlainObject } from './answer-schema';

/** An inert reactions declaration — a static form that never calls a reaction handler. */
const NO_REACTIONS: FormReactions = {
  field_changed: [],
  page_advanced: [],
  submitted: false,
  choices: [],
};

/** The parsed form payload, or the loud message to show when a block is malformed. */
export type ParsedForm =
  | { readonly malformed: string }
  | {
      readonly schema: JsonSchema;
      readonly values: Record<string, unknown>;
      readonly options: Record<string, readonly FormOption[]>;
      readonly pages: readonly FormPage[];
      readonly reactions: FormReactions;
    };

/** Sentinel distinguishing a malformed optional block from an absent (undefined) one. */
const MALFORMED = Symbol('malformed');

/** Parse one optional payload block: absent → undefined, malformed → the sentinel. */
function optionalBlock<T>(
  raw: unknown,
  parse: (value: unknown) => { success: true; data: T } | { success: false },
): T | undefined | typeof MALFORMED {
  if (raw === undefined) return undefined;
  const parsed = parse(raw);
  return parsed.success ? parsed.data : MALFORMED;
}

/**
 * Parse `schema`/`data`/`pages`/`reactions` off the form payload. An absent block leaves
 * the bare form; a present-but-malformed one is a LOUD message, never a silent drop — the
 * server validates each before delivery, so a bad shape here is a corrupt frame.
 */
export function parseFormPayload(payload: Record<string, unknown>): ParsedForm {
  const schema = payload.schema;
  if (!isPlainObject(schema)) {
    return { malformed: 'This form question is malformed: its schema must be an object.' };
  }
  const data = optionalBlock(payload.data, (v) => schemas.formData.safeParse(v));
  if (data === MALFORMED) {
    return {
      malformed:
        'This form question is malformed: its prefilled data is not in the expected shape.',
    };
  }
  const pages = optionalBlock(payload.pages, (v) => schemas.formPages.safeParse(v));
  if (pages === MALFORMED) {
    return {
      malformed: 'This form question is malformed: its pages are not in the expected shape.',
    };
  }
  const reactions = optionalBlock(payload.reactions, (v) => schemas.formReactions.safeParse(v));
  if (reactions === MALFORMED) {
    return {
      malformed: 'This form question is malformed: its reactions are not in the expected shape.',
    };
  }
  return {
    schema,
    values: data?.values ?? {},
    options: data?.options ?? {},
    pages: pages ?? [],
    reactions: reactions ?? NO_REACTIONS,
  };
}
