/**
 * Which appearing question card takes the keyboard focus: each, unless the person has put the
 * focus somewhere themselves. A card appears once while the detail is open, however often it is
 * drawn again.
 */
import { answeringControlOf } from '@tai42/studio-sdk';
import { type RefObject, useCallback, useRef } from 'react';

export interface AppearanceFocusOptions {
  /** The detail's title, where a move to the detail puts the focus. */
  readonly titleRef: RefObject<HTMLElement | null>;
}

/** Report a drawn card; the first report of its question may move the focus to what answers it. */
export type ReportCard = (askId: string, card: HTMLElement) => void;

export function useAppearanceFocus({ titleRef }: AppearanceFocusOptions): ReportCard {
  const appeared = useRef(new Set<string>());
  /** The control this rule last focused, until the person types into it. */
  const placed = useRef<HTMLElement | null>(null);

  return useCallback(
    (askId, card) => {
      if (appeared.current.has(askId)) return;
      appeared.current.add(askId);
      const control = answeringControlOf(card);
      if (control === undefined) return;
      const { activeElement, body } = card.ownerDocument;
      const unmoved =
        activeElement === null ||
        activeElement === body ||
        activeElement === titleRef.current ||
        activeElement === placed.current;
      if (!unmoved) return;
      placed.current = control;
      control.addEventListener(
        'input',
        () => {
          if (placed.current === control) placed.current = null;
        },
        { once: true },
      );
      control.focus();
    },
    [titleRef],
  );
}
