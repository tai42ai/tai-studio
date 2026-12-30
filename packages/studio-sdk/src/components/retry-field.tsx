/**
 * `RetryField` — the one setting saying after which failures a tool call is made once more:
 * four choices, each holding the ones above it. The two that repeat a tool that may already
 * have run warn that it could act twice.
 */
import type { RetryLevel, servedDocumentsJson } from '@tai42/api-client';
import type { ReactNode } from 'react';

import { Field } from './field';
import { RadioGroup, type RadioOption } from './radio-group';

export interface RetryFieldProps {
  /** The record's choice; one that names none shows the default. */
  readonly value: RetryLevel | undefined;
  readonly onChange: (next: RetryLevel) => void;
  readonly disabled?: boolean | undefined;
  /** The setting's name where the record's own tool is not what it governs. */
  readonly label?: string | undefined;
}

type HookRegister = (typeof servedDocumentsJson)['HookRegister'];
/** One choice per level, in the levels' order. */
type ChoicesOf<Levels extends readonly RetryLevel[]> = {
  readonly [Index in keyof Levels]: RadioOption & { readonly value: Levels[Index] };
};

/** The type is the platform's served default, so a copy that differs from it does not compile. */
const DEFAULT_LEVEL: HookRegister['properties']['retry']['default'] = 'never_reached';

const COULD_ACT_TWICE = <span className="tai-status-warn">The tool could act twice.</span>;

/** Typed by the platform's served levels: one missing, added or out of order does not compile. */
const CHOICES: ChoicesOf<HookRegister['$defs']['RetryLevel']['enum']> = [
  { value: 'never', label: 'Never' },
  { value: 'never_reached', label: 'Only if the tool was never reached' },
  {
    value: 'not_known',
    label: 'Also when it is not known whether the tool ran',
    description: COULD_ACT_TWICE,
  },
  {
    value: 'returned_failure',
    label: 'Also after the tool returned a failure',
    description: COULD_ACT_TWICE,
  },
];

export function RetryField({
  value = DEFAULT_LEVEL,
  onChange,
  disabled = false,
  label = 'Try again if the tool fails',
}: RetryFieldProps): ReactNode {
  return (
    <Field group label={label} description="One more try, then the call fails.">
      <RadioGroup
        options={CHOICES}
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          const picked = CHOICES.find((choice) => choice.value === next);
          if (picked !== undefined) onChange(picked.value);
        }}
      />
    </Field>
  );
}
