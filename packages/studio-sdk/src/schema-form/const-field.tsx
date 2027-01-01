/**
 * A `const`-pinned value, shown as the form holds it: read-only when required, else a
 * checkbox that sets the one value or leaves it out.
 */
import type { ReactNode } from 'react';

import { Checkbox } from '../components/checkbox';
import { Field } from '../components/field';
import { TextInput } from '../components/inputs';
import { jsonEqual } from '../json-equal';
import { scalarLabel } from './resolve';

export function ConstField({
  heading,
  description,
  error,
  constValue,
  value,
  required,
  onChange,
}: {
  heading: string;
  description: string | undefined;
  error: string | undefined;
  constValue: unknown;
  value: unknown;
  required: boolean;
  onChange: (value: unknown) => void;
}): ReactNode {
  if (required) {
    return (
      <Field label={heading} description={description} error={error}>
        <TextInput value={value === undefined ? '' : scalarLabel(value)} readOnly disabled />
      </Field>
    );
  }
  return (
    <Field label={heading} description={description} error={error}>
      <Checkbox
        label={scalarLabel(constValue)}
        checked={jsonEqual(value, constValue)}
        onCheckedChange={(checked) => {
          onChange(checked ? constValue : undefined);
        }}
      />
    </Field>
  );
}
