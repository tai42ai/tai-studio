import type { FormOption, ReactionEvent } from '@tai42/api-client';

import { schemaWithSendOptions, withFoldedUpdate } from '../../schema-form/offered-choices';
import type { JsonSchema, SchemaFormErrors } from '../../schema-form/types';
import type { LatestReaction } from './use-latest-reaction';

/**
 * What a reaction made of an answer: let through, with the schema to check it against;
 * refused, with its message per field; or not judged, the reaction itself having failed.
 */
export type VettedAnswer =
  | { readonly outcome: 'passed'; readonly answer: unknown; readonly answerSchema: JsonSchema }
  | { readonly outcome: 'refused'; readonly errors: SchemaFormErrors }
  | { readonly outcome: 'failed' };

/** Vet the form's answer with the reaction `event` runs; only a passed one goes on. */
export type VetAnswer = (event: ReactionEvent) => Promise<VettedAnswer>;

/** The vetting of one form's `value` by its own reactions. */
export function answerVetting({
  schema,
  options,
  value,
  fireReaction,
}: {
  /** The published schema, without this send's `options`. */
  readonly schema: JsonSchema;
  readonly options: Record<string, readonly FormOption[]>;
  readonly value: unknown;
  readonly fireReaction: LatestReaction['fire'];
}): VetAnswer {
  return async (event) => {
    const update = await fireReaction(event, value);
    if (update === null) return { outcome: 'failed' };
    if (Object.keys(update.errors).length > 0) return { outcome: 'refused', errors: update.errors };
    // The update is folded in (choices its returned lists no longer offer dropped, its
    // values laid over), so the answer needs its checks again, against the schema those
    // lists give: a dropped choice or a cleared required field holds the form.
    return {
      outcome: 'passed',
      answer: withFoldedUpdate(schema, value, update),
      answerSchema: schemaWithSendOptions(schema, { ...options, ...update.options }),
    };
  };
}
