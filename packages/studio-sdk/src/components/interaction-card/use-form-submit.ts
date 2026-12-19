import type { FormReactions } from '@tai42/api-client';
import { useState } from 'react';

import type { JsonSchema } from '../../schema-form/types';
import type { VetAnswer } from './vet-answer';

export interface FormSubmit {
  readonly submit: () => Promise<void>;
  /** The answer is being vetted or sent: true from the press until it landed or was held. */
  readonly submitting: boolean;
}

/** A form's submit: its checks, the submit reaction where the form declares one, the send. */
export function useFormSubmit({
  effectiveSchema,
  value,
  reactions,
  vetAnswer,
  validateWhole,
  onSubmitStart,
  onSubmit,
  pending,
}: {
  /** The published schema with this send's choice lists. */
  readonly effectiveSchema: JsonSchema;
  readonly value: unknown;
  readonly reactions: FormReactions;
  readonly vetAnswer: VetAnswer;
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
    const vetted = await vetAnswer({ kind: 'submitted' });
    if (vetted !== null && validateWhole(vetted.answer, vetted.answerSchema)) {
      onSubmit(vetted.answer);
    }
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
