import type { FormOption, ReactionEvent } from '@tai42/api-client';

import { schemaWithSendOptions, withFoldedUpdate } from '../../schema-form/offered-choices';
import type { JsonSchema } from '../../schema-form/types';
import type { LatestReaction } from './use-latest-reaction';

/** The answer a reaction let through, and the schema to check it against. */
export interface VettedAnswer {
  readonly answer: unknown;
  readonly answerSchema: JsonSchema;
}

/** Vet the form's answer with the reaction `event` runs; null when the reaction holds it. */
export type VetAnswer = (event: ReactionEvent) => Promise<VettedAnswer | null>;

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
    // The reaction failed loudly, or the consumer refused with per-field errors: hold the
    // form rather than letting an unvetted answer on.
    if (update === null || Object.keys(update.errors).length > 0) return null;
    // The update is folded in (choices its returned lists no longer offer dropped, its
    // values laid over), so the answer needs its checks again, against the schema those
    // lists give: a dropped choice or a cleared required field holds the form.
    return {
      answer: withFoldedUpdate(schema, value, update),
      answerSchema: schemaWithSendOptions(schema, { ...options, ...update.options }),
    };
  };
}
