import type { FormOption, FormReactions } from '@tai42/api-client';
import { useState } from 'react';

import { schemaWithSendOptions, withFoldedUpdate } from '../../schema-form/offered-choices';
import type { JsonSchema } from '../../schema-form/types';
import type { LatestReaction } from './use-latest-reaction';

export interface FormSubmit {
  readonly submit: () => Promise<void>;
  /** The answer is being vetted or sent: true from the press until it landed or was held. */
  readonly submitting: boolean;
}

/** A form's submit: its checks, the submit reaction where the form declares one, the send. */
export function useFormSubmit({
  schema,
  effectiveSchema,
  options,
  value,
  reactions,
  fireReaction,
  validateWhole,
  onSubmitStart,
  onSubmit,
  pending,
}: {
  /** The published schema, and the one this send's `options` give. */
  readonly schema: JsonSchema;
  readonly effectiveSchema: JsonSchema;
  readonly options: Record<string, readonly FormOption[]>;
  readonly value: unknown;
  readonly reactions: FormReactions;
  readonly fireReaction: LatestReaction['fire'];
  /** Judge an answer whole, show what is wrong with it, and report whether it is clean. */
  readonly validateWhole: (answer: unknown, answerSchema: JsonSchema) => boolean;
  readonly onSubmitStart: () => void;
  readonly onSubmit: (answer: unknown) => void;
  /** The answer is being sent. */
  readonly pending: boolean;
}): FormSubmit {
  const [vetting, setVetting] = useState(false);

  const vetAndSend = async (): Promise<void> => {
    if (!validateWhole(value, effectiveSchema)) return;
    if (!reactions.submitted) {
      onSubmit(value);
      return;
    }
    const update = await fireReaction({ kind: 'submitted' }, value);
    // The reaction failed loudly, or the consumer refused with per-field errors: keep
    // the form open rather than accepting an unvetted answer.
    if (update === null || Object.keys(update.errors).length > 0) return;
    // The answer is the vetted one with the reaction's update folded in (choices its returned
    // lists no longer offer dropped, its values laid over), checked again against the schema
    // those lists give: a cleared required field holds the form.
    const answer = withFoldedUpdate(schema, value, update);
    const answerSchema = schemaWithSendOptions(schema, { ...options, ...update.options });
    if (validateWhole(answer, answerSchema)) onSubmit(answer);
  };

  const submit = async (): Promise<void> => {
    onSubmitStart();
    setVetting(true);
    try {
      await vetAndSend();
    } finally {
      setVetting(false);
    }
  };

  return { submit, submitting: vetting || pending };
}
