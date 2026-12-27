import type { FormReactions } from '@tai42/api-client';
import { useState } from 'react';

import type { FormAnswerCheck } from '../../schema-form/form-answer-check';
import type { JsonSchema, SchemaFormErrors } from '../../schema-form/types';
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
  checkWhole,
  turnToError,
  onSubmitStart,
  onSubmit,
  pending,
}: {
  /** The published schema with this send's choice lists. */
  readonly effectiveSchema: JsonSchema;
  readonly value: unknown;
  readonly reactions: FormReactions;
  readonly vetAnswer: VetAnswer;
  /** Judge what is filled whole, show what is wrong with it, and give the answer to send. */
  readonly checkWhole: (filled: unknown, answerSchema: JsonSchema) => FormAnswerCheck;
  /** Bring the first page with one of the errored fields into view. */
  readonly turnToError: (errors: SchemaFormErrors) => void;
  readonly onSubmitStart: () => void;
  readonly onSubmit: (answer: unknown) => void;
  /** The answer is being sent. */
  readonly pending: boolean;
}): FormSubmit {
  const [vetting, setVetting] = useState(false);

  const vetAndSend = async (): Promise<void> => {
    const filled = checkWhole(value, effectiveSchema);
    if (Object.keys(filled.errors).length > 0) return;
    if (!reactions.submitted) {
      onSubmit(filled.answer);
      return;
    }
    const vetted = await vetAnswer({ kind: 'submitted' });
    if (vetted.outcome === 'refused') turnToError(vetted.errors);
    if (vetted.outcome !== 'passed') return;
    const checked = checkWhole(vetted.answer, vetted.answerSchema);
    if (Object.keys(checked.errors).length === 0) onSubmit(checked.answer);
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
