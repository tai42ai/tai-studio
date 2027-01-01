/** Where a card puts the focus once a write has changed its rows. */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface FocusTargets {
  /** The ref of the element that takes the focus under `name`. */
  readonly targetRef: (name: string) => (element: HTMLElement | null) => void;
  /** Focus the element that stands under `name` once the write's rows are drawn. */
  readonly focusOn: (name: string) => void;
}

export function useFocusTargets(): FocusTargets {
  const elements = useRef(new Map<string, HTMLElement>());
  const [wanted, setWanted] = useState<string | null>(null);
  useEffect(() => {
    if (wanted === null) return;
    // A dialog closing in the same commit gives the focus back to its opener in a timer of its
    // own, set before this one, so the focus placed here is the one that stays.
    const timer = setTimeout(() => {
      elements.current.get(wanted)?.focus();
      setWanted(null);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [wanted]);
  const targetRef = useCallback(
    (name: string) =>
      (element: HTMLElement | null): void => {
        if (element === null) elements.current.delete(name);
        else elements.current.set(name, element);
      },
    [],
  );
  return { targetRef, focusOn: setWanted };
}
