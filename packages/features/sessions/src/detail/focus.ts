/**
 * Where the focus lands as the page moves between the list and a session: the title of what it
 * moved to. The shell leaves a move that changes the search alone to the page. An address opened
 * with a session moves no focus.
 */
import { type RefObject, useEffect, useRef } from 'react';

/** For the one title on the screen, the list's or the session's. */
export function useTitleFocus(session: string | undefined): RefObject<HTMLHeadingElement | null> {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shown = useRef(session);
  useEffect(() => {
    if (shown.current === session) return;
    shown.current = session;
    titleRef.current?.focus();
  }, [session]);
  return titleRef;
}
