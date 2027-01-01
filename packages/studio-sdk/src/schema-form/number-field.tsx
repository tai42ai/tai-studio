/** A number/integer field; an empty input clears the value to `undefined`. */
import type { ReactNode } from 'react';

import { Field } from '../components/field';
import { WordedNumberInput } from '../components/inputs';
import type { FieldWords } from './types';

export function NumberField({
  heading,
  description,
  error,
  integer,
  words,
  value,
  onChange,
}: {
  heading: string;
  description: string | undefined;
  error: string | undefined;
  integer: boolean;
  words: FieldWords | undefined;
  value: unknown;
  onChange: (value: unknown) => void;
}): ReactNode {
  return (
    <Field label={heading} description={description} error={error}>
      <WordedNumberInput
        words={words}
        step={integer ? '1' : 'any'}
        value={typeof value === 'number' ? value : ''}
        onChange={(event) => {
          const raw = event.target.value;
          onChange(raw === '' ? undefined : Number(raw));
        }}
      />
    </Field>
  );
}
