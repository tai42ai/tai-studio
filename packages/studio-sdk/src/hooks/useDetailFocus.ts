/**
 * The keyboard focus of a list whose selection opens a detail (WCAG 2.4.3). The list, or the
 * pane around it, can leave the screen with the link that was just pressed, so the focus moves
 * to the detail, and back to what opened it when the selection is cleared; where that is gone,
 * or nothing listed opened it, to the list. Only a selection changed on the page moves it,
 * never one the page opened with.
 */
import { type RefCallback, type RefObject, useCallback, useEffect, useRef } from 'react';

import { focusAsFallback } from '../components/focus-return';

export interface DetailFocus {
  /** For the element around the list, which need not take focus itself. */
  readonly listRef: RefObject<HTMLDivElement | null>;
  /**
   * For the detail's element that takes the focus, a heading as a rule; it needs a
   * `tabIndex`, and may come later than the selection.
   */
  readonly detailRef: RefCallback<HTMLElement>;
}

/**
 * @param selected - the current selection, `undefined` for none.
 * @param openerOf - the selector, within the list, of what opened a given selection;
 *   `undefined` where nothing listed did.
 */
export function useDetailFocus(
  selected: string | undefined,
  openerOf: (selected: string) => string | undefined,
): DetailFocus {
  const listRef = useRef<HTMLDivElement>(null);
  const previousRef = useRef(selected);
  const detailNode = useRef<HTMLElement | null>(null);
  // A selection made on the page waits for its detail to mount.
  const pending = useRef(false);

  const detailRef = useCallback((node: HTMLElement | null) => {
    detailNode.current = node;
    if (node !== null && pending.current) {
      pending.current = false;
      node.focus();
    }
  }, []);

  useEffect(() => {
    const previous = previousRef.current;
    if (selected === previous) return;
    previousRef.current = selected;
    if (selected !== undefined) {
      pending.current = detailNode.current === null;
      detailNode.current?.focus();
      return;
    }
    pending.current = false;
    const list = listRef.current;
    if (previous === undefined || list === null) return;
    const selector = openerOf(previous);
    const opener = selector === undefined ? null : list.querySelector<HTMLElement>(selector);
    if (opener === null) focusAsFallback(list);
    else opener.focus();
  }, [selected, openerOf]);

  return { listRef, detailRef };
}
