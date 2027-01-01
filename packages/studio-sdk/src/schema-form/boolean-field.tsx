/**
 * A boolean field: a checkbox, or with `radio` its two words as a radio group. One that may be
 * left unset is the radio group with "Not set" first.
 */
import type { ReactNode } from 'react';

import { Checkbox } from '../components/checkbox';
import { Field } from '../components/field';
import { RadioGroup } from '../components/radio-group';
import { NOT_SET_OPTION, unsetKey } from './not-set';
import type { FieldWords } from './types';
import { BOOLEAN_WORDS } from './value-text';

export function BooleanField({
  heading,
  description,
  error,
  mayBeUnset,
  radio,
  words,
  value,
  onChange,
}: {
  heading: string;
  description: string | undefined;
  error: string | undefined;
  mayBeUnset: boolean;
  radio: boolean;
  words: FieldWords | undefined;
  value: unknown;
  onChange: (value: unknown) => void;
}): ReactNode {
  if (radio || mayBeUnset) {
    return (
      <Field label={heading} description={description} error={error} group>
        <RadioGroup
          options={[
            ...(mayBeUnset ? [NOT_SET_OPTION] : []),
            { value: 'true', label: words?.trueLabel ?? BOOLEAN_WORDS[0] },
            { value: 'false', label: words?.falseLabel ?? BOOLEAN_WORDS[1] },
          ]}
          value={typeof value === 'boolean' ? String(value) : unsetKey(mayBeUnset, value)}
          onValueChange={(next) => {
            onChange(next === NOT_SET_OPTION.value ? undefined : next === 'true');
          }}
        />
      </Field>
    );
  }
  return (
    <Field label={heading} description={description} error={error}>
      <Checkbox
        checked={value === true}
        onCheckedChange={(checked) => {
          onChange(checked);
        }}
      />
    </Field>
  );
}
