/**
 * The host's line after an act that landed with its completion owed: an act's text is said once
 * its reads have ended, unless this host has already said the text of an act told after it. An act
 * whose text stands elsewhere displaces none here. Dismiss ends the text and lets no earlier act's
 * in; an act that owes nothing is not told and leaves the text standing.
 */
import { useRef, useState } from 'react';

import type { OwedCompletionLineProps } from '../components/owed-completion-line';

/**
 * Told the server's text of an act that landed with its completion owed, and the reread its answer
 * began. `sayHere`, asked once the reread has ended, answers false where the text stands elsewhere.
 */
export type OwedEnd = (text: string, fresh: Promise<unknown>, sayHere?: () => boolean) => void;

/** The end a host hands its acts, and the props of its `OwedCompletionLine`. */
export function useOwedCompletion(): {
  readonly say: OwedEnd;
  readonly line: OwedCompletionLineProps;
} {
  const [text, setText] = useState<string | null>(null);
  const toldCount = useRef(0);
  const lastSaid = useRef(0);
  const say: OwedEnd = (owed, fresh, sayHere = () => true) => {
    toldCount.current += 1;
    const order = toldCount.current;
    void fresh.then(() => {
      if (order < lastSaid.current || !sayHere()) return;
      lastSaid.current = order;
      setText(owed);
    });
  };
  const onDismiss = (): void => {
    setText(null);
  };
  return { say, line: { text, onDismiss } };
}
