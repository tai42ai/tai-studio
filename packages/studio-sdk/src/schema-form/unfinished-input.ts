/**
 * A date, time or number control holding only a part of its value (a day without its year, an
 * hour without its minutes, `1e`). The browser reads such a control as empty, so the form is held
 * not ready meanwhile, and the field says what is missing.
 */
import type { FocusEvent, KeyboardEvent, RefCallback, SyntheticEvent } from 'react';
import { useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';

import { FormErrorWordsContext } from './context';
import type { FormErrorValues } from './error-words';
import { useFormReadyHold } from './form-readiness';
import type { FieldWords } from './types';

/** The input types whose control can hold a part of a value. */
type PartialInputType = FormErrorValues['unfinished']['input'];

const PARTIAL_INPUT_TYPES: Record<PartialInputType, true> = {
  date: true,
  time: true,
  'datetime-local': true,
  number: true,
};

export interface UnfinishedInput {
  /** The field's own error, else the one it was given. */
  readonly error: string | undefined;
  /** The control holds a part of a value. */
  readonly unfinished: boolean;
  /** What the control is given to be judged by. */
  readonly watch: {
    readonly ref: RefCallback<HTMLInputElement>;
    readonly onInput: (event: SyntheticEvent<HTMLInputElement>) => void;
    readonly onBlur: (event: FocusEvent<HTMLInputElement>) => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
    readonly onKeyUp: (event: KeyboardEvent<HTMLInputElement>) => void;
  };
}

function isPartialInputType(type: string): type is PartialInputType {
  return Object.hasOwn(PARTIAL_INPUT_TYPES, type);
}

/**
 * Judges the control of input `type`, given `value`. A part of a value holds the form not ready
 * from the moment it is there until it is whole, emptied by hand, or the value given changes, when
 * the control shows that value; the field says so only once the control is left, or Enter is
 * pressed in it. A control of any other type is never unfinished.
 */
export function useUnfinishedInput(
  type: string,
  value: unknown,
  words: FieldWords | undefined,
  error: string | undefined,
): UnfinishedInput {
  const errorWords = useContext(FormErrorWordsContext);
  const [state, setState] = useState<'whole' | 'unfinished' | 'told'>('whole');
  const box = useRef<HTMLInputElement>(null);
  const ref = useCallback((input: HTMLInputElement | null) => {
    box.current = input;
  }, []);
  // The value the part of a value stands over.
  const over = useRef<{ readonly value: unknown }>(null);
  useLayoutEffect(() => {
    if (state === 'whole') {
      over.current = null;
    } else if (over.current === null) {
      over.current = { value };
    } else if (!Object.is(over.current.value, value)) {
      // React writes no empty value into a control the browser reads as empty already.
      if (box.current?.validity.badInput === true) box.current.value = '';
      setState('whole');
    }
  }, [state, value]);
  useFormReadyHold(state === 'whole');
  const judge = (input: HTMLInputElement, tell: boolean): void => {
    const unfinished = isPartialInputType(type) && input.validity.badInput;
    setState((held) =>
      unfinished ? (tell ? 'told' : held === 'whole' ? 'unfinished' : held) : 'whole',
    );
  };
  const reread = (event: SyntheticEvent<HTMLInputElement>): void => {
    judge(event.currentTarget, false);
  };
  return {
    error:
      state === 'told' && isPartialInputType(type)
        ? (words?.invalid ?? errorWords.unfinished({ input: type }))
        : error,
    unfinished: state !== 'whole',
    watch: {
      ref,
      onInput: reread,
      onKeyUp: reread,
      onKeyDown: (event) => {
        if (event.key === 'Enter') judge(event.currentTarget, true);
      },
      onBlur: (event) => {
        judge(event.currentTarget, true);
      },
    },
  };
}
