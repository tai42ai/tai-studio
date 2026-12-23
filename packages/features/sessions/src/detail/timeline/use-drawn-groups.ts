/** Which groups of a long log's rows are drawn: its tail at once, the ones before it frame by frame. */
import { useEffect, useState } from 'react';

/** The groups never waited for: more rows than the region shows, however few the last one holds. */
export const TAIL_GROUPS = 2;

/**
 * The drawn ones among the groups `0` to `count - 1`. One more is drawn per frame, the nearest to
 * the tail first, until all are; a group drawn stays drawn until the log no longer reaches it.
 */
export function useDrawnGroups(count: number): ReadonlySet<number> {
  const [drawn, setDrawn] = useState<ReadonlySet<number>>(new Set());
  const tail = Array.from({ length: Math.min(count, TAIL_GROUPS) }, (_, back) => count - 1 - back);
  const left = [...drawn].some((group) => group >= count);
  if (left || tail.some((group) => !drawn.has(group))) {
    setDrawn(new Set([...drawn, ...tail].filter((group) => group < count)));
  }

  useEffect(() => {
    let next = count - 1;
    while (drawn.has(next)) next -= 1;
    if (next < 0) return;
    const frame = requestAnimationFrame(() => {
      setDrawn((held) => new Set([...held, next]));
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [count, drawn]);

  return drawn;
}
