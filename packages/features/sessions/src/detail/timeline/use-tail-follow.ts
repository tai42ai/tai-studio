/** The autoscroll of a log read from its tail: it follows the tail until the reader leaves it. */
import {
  type RefCallback,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

/** How near the bottom edge, in pixels, still counts as at the tail. */
const TAIL_SLACK_PX = 32;

export function isAtTail({
  scrollHeight,
  scrollTop,
  clientHeight,
}: Pick<HTMLElement, 'scrollHeight' | 'scrollTop' | 'clientHeight'>): boolean {
  return scrollHeight - scrollTop - clientHeight <= TAIL_SLACK_PX;
}

function scrollToTail(region: HTMLElement): void {
  region.scrollTop = region.scrollHeight;
}

export interface TailFollow {
  /** For the scrolling element itself. */
  readonly regionRef: RefCallback<HTMLDivElement>;
  /** For the element inside it that holds the rows, mounted as long as the region is. */
  readonly rowsRef: RefObject<HTMLDivElement | null>;
  readonly following: boolean;
  /** Back to the tail, the focus on the region. */
  readonly jumpToTail: () => void;
}

/**
 * Follow the tail at each change of `rows` or of what `acts` draws under them, and at each resize
 * of the region or of the rows.
 */
export function useTailFollow(rows: unknown, acts: unknown): TailFollow {
  const region = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  // The resize reads it outside a render.
  const followingNow = useRef(true);

  const follow = useCallback((next: boolean): void => {
    followingNow.current = next;
    setFollowing(next);
  }, []);

  const regionRef = useCallback(
    (element: HTMLDivElement): (() => void) => {
      region.current = element;
      const onScroll = (): void => {
        follow(isAtTail(element));
      };
      // A region that shrinks keeps its offset and sends no scroll event, nor do rows that grow.
      const resized = new ResizeObserver(() => {
        if (followingNow.current) scrollToTail(element);
      });
      element.addEventListener('scroll', onScroll);
      resized.observe(element);
      if (rowsRef.current !== null) resized.observe(rowsRef.current);
      return () => {
        element.removeEventListener('scroll', onScroll);
        resized.disconnect();
        region.current = null;
      };
    },
    [follow],
  );

  // Before the paint, so no scroll event meets new content at the old offset.
  useLayoutEffect(() => {
    if (followingNow.current && region.current !== null) scrollToTail(region.current);
  }, [rows, acts]);

  const jumpToTail = useCallback((): void => {
    const element = region.current;
    if (element === null) return;
    scrollToTail(element);
    follow(true);
    element.focus({ preventScroll: true });
  }, [follow]);

  return { regionRef, rowsRef, following, jumpToTail };
}
