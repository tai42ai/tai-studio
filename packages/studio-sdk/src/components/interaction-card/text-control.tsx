import type { ReactNode } from 'react';
import { useState } from 'react';

import { Field } from '../field';
import { Textarea } from '../inputs';
import { AnswerButton } from './answer-button';
import { answerStackStyle } from './renderer-styles';

/**
 * A person's reply typed in plain words, handed up as typed. A question takes one answer, so
 * Submit stays disabled until the text has non-whitespace content.
 */
export function TextControl({
  placeholder,
  submitLabel,
  error,
  pending,
  onSubmit,
}: {
  readonly placeholder?: string;
  readonly submitLabel: string;
  /** The refusal of the last send, shown under the control. */
  readonly error?: string;
  /** The text is being sent. */
  readonly pending: boolean;
  readonly onSubmit: (text: string) => void;
}): ReactNode {
  const [value, setValue] = useState('');
  return (
    <div style={answerStackStyle}>
      <Field label="Your answer" error={error}>
        <Textarea
          value={value}
          placeholder={placeholder}
          disabled={pending}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
      </Field>
      <div>
        <AnswerButton
          disabled={value.trim() === ''}
          pending={pending}
          onPress={() => {
            onSubmit(value);
          }}
        >
          {submitLabel}
        </AnswerButton>
      </div>
    </div>
  );
}
