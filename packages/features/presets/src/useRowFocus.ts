/** Where the focus goes once a row is added or removed: a row's key input, or the add button. */
import { type RefObject, useEffect, useRef } from 'react';

export interface RowFocus {
  readonly addRef: RefObject<HTMLButtonElement | null>;
  readonly keyRef: (id: string) => (input: HTMLInputElement | null) => void;
  /** Moves the focus after the coming render: to `id`'s key input, or to the add button. */
  readonly focusNext: (id: string | undefined) => void;
}

export function useRowFocus(): RowFocus {
  const addRef = useRef<HTMLButtonElement>(null);
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const target = useRef<{ readonly id: string | undefined } | null>(null);

  useEffect(() => {
    if (target.current === null) return;
    const { id } = target.current;
    target.current = null;
    if (id === undefined) addRef.current?.focus();
    else inputs.current.get(id)?.focus();
  });

  return {
    addRef,
    keyRef: (id) => (input) => {
      if (input === null) inputs.current.delete(id);
      else inputs.current.set(id, input);
    },
    focusNext: (id) => {
      target.current = { id };
    },
  };
}
