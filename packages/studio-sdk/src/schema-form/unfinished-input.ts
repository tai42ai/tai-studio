/**
 * A date, time or number control holding only a part of its value (a day without its year, an
 * hour without its minutes, `1e`). The browser reads such a control as empty, so the form is held
 * not ready meanwhile, and the field says what is missing.
 */
import type { FocusEvent, KeyboardEvent } from 'react';
import { useState } from 'react';

import { useFormReadyHold } from './form-readiness';
import type { FieldWords } from './types';

/** What a control holding only a part of its value is told, by its input type. */
const UNFINISHED = {
  date: 'Enter a date',
  time: 'Enter a time',
  'datetime-local': 'Enter a date and a time',
  number: 'Enter a number',
} as const;

/** The input types whose control can hold a part of a value. */
type PartialInputType = keyof typeof UNFINISHED;

export interface UnfinishedInput {
  /** The field's own error, else the one it was given. */
  readonly error: string | undefined;
  /** What the control is given to be judged by. */
  readonly watch: {
    readonly onBlur: (event: FocusEvent<HTMLInputElement>) => void;
    readonly onKeyUp: (event: KeyboardEvent<HTMLInputElement>) => void;
  };
}

function isPartialInputType(type: string): type is PartialInputType {
  return Object.hasOwn(UNFINISHED, type);
}

/**
 * Judges the control of input `type`, whose value is `given` or not. A part of a value is judged
 * once the control is left; its keys then say when it is emptied again, which changes no value.
 * A control of any other type is never unfinished.
 */
export function useUnfinishedInput(
  type: string,
  given: boolean,
  words: FieldWords | undefined,
  error: string | undefined,
): UnfinishedInput {
  const [unfinished, setUnfinished] = useState(false);
  if (unfinished && given) setUnfinished(false);
  useFormReadyHold(!unfinished);
  const judge = (input: HTMLInputElement): void => {
    setUnfinished(isPartialInputType(type) && input.validity.badInput);
  };
  return {
    error: unfinished && isPartialInputType(type) ? (words?.invalid ?? UNFINISHED[type]) : error,
    watch: {
      onBlur: (event) => {
        judge(event.currentTarget);
      },
      onKeyUp: (event) => {
        if (unfinished) judge(event.currentTarget);
      },
    },
  };
}
