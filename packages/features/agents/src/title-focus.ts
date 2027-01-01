/**
 * Where the focus lands as the person moves between the page's views, a tab's list or the page of
 * one item: on the title of what they moved to. A person on the tab list stays there, for the
 * arrow keys to go on along it. The address the page opens at moves no focus.
 */
import { type RefObject, useEffect, useRef } from 'react';

const isOnTabList = (): boolean => document.activeElement?.getAttribute('role') === 'tab';

/** For the one title on the screen. `view` changes only when the view does. */
export function useTitleFocus(view: string): RefObject<HTMLHeadingElement | null> {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    if (!isOnTabList()) titleRef.current?.focus();
  }, [view]);
  return titleRef;
}
