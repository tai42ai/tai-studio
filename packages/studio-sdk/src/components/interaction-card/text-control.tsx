import type { ReactNode } from 'react';
import { useState } from 'react';

import { Field } from '../field';
import { Textarea } from '../inputs';
import { Button } from '../primitives';
import { answerStackStyle } from './renderer-styles';

/**
 * A person's reply typed in plain words, handed up as typed. A question takes one answer, so
 * Submit stays disabled until the text has non-whitespace content.
 */
export function TextControl({
  placeholder,
  submitLabel,
  error,
  disabled,
  onSubmit,
}: {
  readonly placeholder?: string;
  readonly submitLabel: string;
  /** The refusal of the last send, shown under the control. */
  readonly error?: string;
  readonly disabled: boolean;
  readonly onSubmit: (text: string) => void;
}): ReactNode {
  const [value, setValue] = useState('');
  const canSubmit = !disabled && value.trim() !== '';
  return (
    <div style={answerStackStyle}>
      <Field label="Your answer" error={error}>
        <Textarea
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
      </Field>
      <div>
        <Button
          type="button"
          variant="primary"
          disabled={!canSubmit}
          onClick={() => {
            onSubmit(value);
          }}
        >
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
