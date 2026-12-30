/**
 * "Not set", the first choice of a field that may be left unset and whose control does not
 * show it otherwise: marked while the value is `undefined` or `null`, `undefined` once chosen.
 */
import type { ReactNode } from 'react';

import { Checkbox } from '../components/checkbox';
import { NOT_SET_WORD } from './value-text';

/** The choice among a control's string-keyed options. */
export const NOT_SET_OPTION = { value: 'not-set', label: NOT_SET_WORD } as const;

export function isNotSet(value: unknown): boolean {
  return value === undefined || value === null;
}

/** The key a control marks while none of its own options is picked: "Not set", else none. */
export function unsetKey(mayBeUnset: boolean, value: unknown): string {
  return mayBeUnset && isNotSet(value) ? NOT_SET_OPTION.value : '';
}

/** The choice as a checkbox above what the field holds; unticked, the value is `empty`. */
export function NotSetCheckbox({
  value,
  empty,
  onChange,
}: {
  value: unknown;
  empty: unknown;
  onChange: (value: unknown) => void;
}): ReactNode {
  return (
    <Checkbox
      label={NOT_SET_WORD}
      checked={isNotSet(value)}
      onCheckedChange={(checked) => {
        onChange(checked ? undefined : empty);
      }}
    />
  );
}
