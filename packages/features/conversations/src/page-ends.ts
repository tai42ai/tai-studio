/**
 * The Conversations page's ends of every write for the view it shows: its write line, the
 * thread acts' ends and the bulk reset's result, held by the page so each outlives the
 * control that started its write.
 */
import { useMemo } from 'react';

import { type BulkResetEnds, useBulkResetResult } from './BulkThreadReset';
import { type ThreadActEnds, useThreadActEnds } from './thread-act-ends';
import { type PlaceView, useWriteLine, type WriteLineEnds } from './write-line';

export interface PageEnds {
  readonly line: WriteLineEnds;
  readonly threadActs: ThreadActEnds;
  readonly bulk: BulkResetEnds;
}

/** The page's view `route` and `thread` name, and its ends of every write over it. */
export function usePageEnds(
  route: string | undefined,
  thread: string | undefined,
): { readonly view: PlaceView; readonly ends: PageEnds } {
  const view = useMemo(() => ({ route, thread }), [route, thread]);
  const line = useWriteLine(view);
  const threadActs = useThreadActEnds(view, line);
  const bulk = useBulkResetResult(route, line);
  return { view, ends: { line, threadActs, bulk } };
}
