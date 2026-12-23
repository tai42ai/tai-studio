/**
 * Where a list of removable rows puts the focus when a row is removed: its pressed button
 * leaves the page with it, so the focus goes to the remove button now at that place, else
 * the last one, else the add button; with no add button either, it places nothing and the
 * pressed button's own landing holds. A key still held from the removal presses nothing
 * where the focus lands.
 */
import { type Ref, type RefObject, useLayoutEffect, useRef } from 'react';

export interface FocusAfterRemove {
  /** The ref of the list's add button. */
  readonly addRef: RefObject<HTMLButtonElement | null>;
  /** The ref of the remove button of the row with this id. */
  readonly removeRef: (id: number) => Ref<HTMLButtonElement>;
  /** Call when a row is removed, with the position it held among the row ids. */
  readonly removed: (position: number) => void;
}

/** Refuses a held Enter's repeats, each of which would press the button. */
function refuseRepeatedEnter(event: KeyboardEvent): void {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
}

/** `rowIds` are the ids, in order, of the rows whose remove button can take the focus. */
export function useFocusAfterRemove(rowIds: readonly number[]): FocusAfterRemove {
  const addRef = useRef<HTMLButtonElement>(null);
  const removeButtons = useRef(new Map<number, HTMLButtonElement>());
  const removedPosition = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const position = removedPosition.current;
    if (position === undefined) return;
    removedPosition.current = undefined;
    const next = rowIds[Math.min(position, rowIds.length - 1)];
    const button = next === undefined ? addRef.current : removeButtons.current.get(next);
    button?.addEventListener('keydown', refuseRepeatedEnter);
    button?.focus();
  });
  return {
    addRef,
    removeRef: (id) => (button) => {
      if (button === null) removeButtons.current.delete(id);
      else removeButtons.current.set(id, button);
    },
    removed: (position) => {
      removedPosition.current = position;
    },
  };
}
