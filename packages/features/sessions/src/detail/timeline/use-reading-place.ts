/**
 * The place of a log read from its tail: the tail while the reader follows it; else the line they
 * read, kept where it is on the screen while the rows change height. Nothing but this hook moves
 * the region: its own anchoring is off.
 */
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

/** A line of the log, and how far under the top of the region's content its own top stood. */
interface ReadLine {
  readonly element: Element;
  readonly top: number;
}

/** Within the region's content, so the reader's scroll does not change it: heights above do. */
const topIn = (region: HTMLElement, element: Element): number =>
  element.getBoundingClientRect().top - region.getBoundingClientRect().top + region.scrollTop;

/**
 * The line at the region's top edge: the row there, or its group where that holds no row yet.
 * Only that group's rows are measured, which would else lay out the groups the browser skips.
 */
function lineRead(region: HTMLElement, rows: HTMLElement): ReadLine | undefined {
  const edge = region.getBoundingClientRect().top;
  const atEdge = (parent: Element): Element | undefined =>
    Array.from(parent.children).find((child) => child.getBoundingClientRect().bottom > edge);
  const group = atEdge(rows);
  if (group === undefined) return undefined;
  const element = atEdge(group) ?? group;
  return { element, top: topIn(region, element) };
}

export interface ReadingPlace {
  /** For the scrolling element itself. */
  readonly regionRef: RefCallback<HTMLDivElement>;
  /** For the element inside it that holds the rows, mounted as long as the region is. */
  readonly rowsRef: RefObject<HTMLDivElement | null>;
  readonly following: boolean;
  /** Back to the tail, the focus on the region. */
  readonly jumpToTail: () => void;
}

/**
 * Keep the place at each resize of the region or of the rows, and the tail at each change of
 * `rows` or of what `acts` draws under them too.
 */
export function useReadingPlace(rows: unknown, acts: unknown): ReadingPlace {
  const region = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  // The resize reads it outside a render.
  const followingNow = useRef(true);
  const line = useRef<ReadLine | undefined>(undefined);

  const follow = useCallback((next: boolean): void => {
    followingNow.current = next;
    setFollowing(next);
  }, []);

  const regionRef = useCallback(
    (element: HTMLDivElement): (() => void) => {
      region.current = element;
      const keepLine = (): void => {
        const { current: rows } = rowsRef;
        if (followingNow.current || rows === null) {
          line.current = undefined;
          return;
        }
        // A group drawn takes the place of the one that stood for it, which the reader may be at.
        if (line.current?.element.isConnected === true) {
          const moved = topIn(element, line.current.element) - line.current.top;
          if (moved !== 0) element.scrollTop += moved;
        }
        line.current = lineRead(element, rows);
      };
      const onScroll = (): void => {
        follow(isAtTail(element));
        // Rows drawn since the last frame have moved the line already, before their resize is told.
        keepLine();
      };
      // A region that shrinks keeps its offset and sends no scroll event, nor do rows that grow.
      const resized = new ResizeObserver(() => {
        if (followingNow.current) {
          scrollToTail(element);
          return;
        }
        keepLine();
        if (!isAtTail(element)) return;
        follow(true);
        keepLine();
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
