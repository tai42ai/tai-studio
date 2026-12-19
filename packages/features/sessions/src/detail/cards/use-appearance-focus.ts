/**
 * Which appearing question card takes the keyboard focus. A card appears once while the detail is
 * open, however often it is drawn again.
 */
import { type RefObject, useCallback, useRef } from 'react';

const CONTROL = [
  'a[href]',
  ...['button', 'input:not([type="hidden"])', 'select', 'textarea'].map((tag) => `${tag}:enabled`),
]
  .map((control) => `${control}:not([tabindex="-1"])`)
  .join(', ');

export interface AppearanceFocusOptions {
  /** The detail's title, where a move to the detail puts the focus. */
  readonly titleRef: RefObject<HTMLElement | null>;
  /** The questions the first read held: their cards appear with the history. */
  readonly firstRead: ReadonlySet<string> | undefined;
}

/** Report a drawn card; the first report of its question may move the focus to its first control. */
export type ReportCard = (askId: string, card: HTMLElement) => void;

export function useAppearanceFocus({ titleRef, firstRead }: AppearanceFocusOptions): ReportCard {
  const appeared = useRef(new Set<string>());
  /** The control of a first-read card this rule last focused. */
  const placed = useRef<HTMLElement | null>(null);

  return useCallback(
    (askId, card) => {
      if (appeared.current.has(askId)) return;
      appeared.current.add(askId);
      const control = card.querySelector<HTMLElement>(CONTROL);
      if (control === null) return;
      if (firstRead?.has(askId) === true) {
        const { activeElement, body } = card.ownerDocument;
        const unmoved =
          activeElement === null ||
          activeElement === body ||
          activeElement === titleRef.current ||
          activeElement === placed.current;
        if (!unmoved) return;
        placed.current = control;
      }
      control.focus();
    },
    [titleRef, firstRead],
  );
}
