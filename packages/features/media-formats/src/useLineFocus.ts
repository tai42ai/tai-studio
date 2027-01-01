/** Where the lines dialog puts the focus after a row is added or removed, or a Save is held back. */
import { type RefCallback, type RefObject, useLayoutEffect, useRef } from 'react';

import type { LineSide } from './lines-draft';

export interface LineFocus {
  /** The ref of the element around one box of the line with this id. */
  readonly boxRef: (id: number, side: LineSide) => RefCallback<HTMLElement>;
  /** The ref of the button that adds a line. */
  readonly addRef: RefObject<HTMLButtonElement | null>;
  /** Focus a line's box once the change made with this call is drawn. */
  readonly toBox: (id: number, side: LineSide) => void;
  /** Focus the add button once the change made with this call is drawn. */
  readonly toAdd: () => void;
}

export function useLineFocus(): LineFocus {
  const boxes = useRef(new Map<string, HTMLElement>());
  const addRef = useRef<HTMLButtonElement>(null);
  const due = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const land = due.current;
    due.current = null;
    land?.();
  });
  const keyOf = (id: number, side: LineSide): string => `${String(id)}/${side}`;
  return {
    boxRef: (id, side) => (element) => {
      if (element === null) boxes.current.delete(keyOf(id, side));
      else boxes.current.set(keyOf(id, side), element);
    },
    addRef,
    toBox: (id, side) => {
      due.current = () => {
        boxes.current
          .get(keyOf(id, side))
          ?.querySelector<HTMLElement>('[role="combobox"]')
          ?.focus();
      };
    },
    toAdd: () => {
      due.current = () => {
        addRef.current?.focus();
      };
    },
  };
}
