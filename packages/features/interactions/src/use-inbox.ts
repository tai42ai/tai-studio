/**
 * The composed inbox state: the paged pending base (an infinite query) seeding the
 * tail-only SSE stream, read again when that stream asks. Both the page and the
 * always-mounted badge consume it.
 */
import type { Interaction, InteractionsPage } from '@tai42/api-client';
import type { RefreshableRead, StreamInteraction } from '@tai42/studio-sdk';
import { readAgain, useApi, useInteractionsStream } from '@tai42/studio-sdk';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { inboxKey } from './keys';

/** Pending interactions per page. The server caps a page at 200 whatever is asked. */
export const INBOX_PAGE_SIZE = 50;

/** A waiting question the server cannot read. */
export type UnreadableQuestion = InteractionsPage['unreadable'][number];

interface Inbox {
  /** The merged live list: the paged base with the tail's deltas overlaid. */
  readonly interactions: StreamInteraction[];
  /** The waiting questions the server cannot read; neither listed nor counted with the others. */
  readonly unreadable: readonly UnreadableQuestion[];
  /**
   * The live pending count for the badge: the pending questions of the list, or, with
   * pages left to load, the door's `total` less the listed questions that have ended.
   */
  readonly count: number;
  readonly connected: boolean;
  readonly streamError: Error | null;
  readonly disabled: boolean;
  /**
   * A background refetch of the paged base FAILED after an initial success (the door
   * 500s on a resync): the count is now stale, so the badge degrades rather than
   * freezing silently on the last value.
   */
  readonly refetchFailed: boolean;
  /** The paged base's failed re-read for the screen's line to say. */
  readonly reread: RefreshableRead;
  /** The query lifecycle: `pending` gates the loading skeleton. */
  readonly loading: boolean;
  readonly loadError: Error | null;
  readonly hasNextPage: boolean;
  /** Any read of the paged base is in flight. */
  readonly isFetching: boolean;
  readonly isFetchingNextPage: boolean;
  /**
   * The most recent `fetchNextPage` FAILED (the next-page fetch 500s): surfaced
   * loudly beside the Load more control, which stays usable to retry. Cleared once a
   * retry succeeds.
   */
  readonly loadMoreFailed: boolean;
  fetchNextPage(): void;
  /** Read the loaded pages again, after a next page still loading has landed. */
  readonly readListAgain: () => Promise<void>;
}

export function useInbox(): Inbox {
  const api = useApi();
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: inboxKey(INBOX_PAGE_SIZE),
    queryFn: async ({ pageParam, signal }) => {
      const readAt = Date.now();
      return { ...(await api.listInteractions(pageParam, INBOX_PAGE_SIZE, signal)), readAt };
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  // A stable seed reference between refetches: the stream hook re-merges on a new
  // reference but does not reopen the stream, so it must not churn every render.
  const seed = useMemo<readonly Interaction[]>(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data],
  );
  // A list read that began before the connect may lack a question the tail will not replay,
  // so one in flight is replaced. A next page in flight is not: the person asked for it, and
  // replaced it would never load. A failure is the query's own state, which the badge and
  // the screen's line say.
  const { fetchNextPage } = query;
  const readListAgain = useCallback(async (): Promise<void> => {
    const queryKey = inboxKey(INBOX_PAGE_SIZE);
    const state = queryClient.getQueryState(queryKey);
    if (state?.fetchStatus !== 'idle' && state?.fetchMeta?.fetchMore?.direction === 'forward') {
      // Joins the page's own read.
      await fetchNextPage({ cancelRefetch: false });
    }
    await readAgain(queryClient, queryKey);
  }, [queryClient, fetchNextPage]);
  // Pages are read one after the other, so their totals can differ. The first page's is the
  // one every listed question is counted in, so one that ended is taken off it exactly once.
  const firstPage = query.data?.pages[0];
  const total = query.hasNextPage && firstPage !== undefined ? firstPage.total : seed.length;
  const stream = useInteractionsStream({
    seed,
    total,
    readAt: firstPage?.readAt,
    onResync: readListAgain,
  });
  return {
    interactions: stream.interactions,
    // Every page carries them all; the last page is the latest read.
    unreadable: query.data?.pages.at(-1)?.unreadable ?? [],
    count: stream.count,
    connected: stream.connected,
    streamError: stream.error,
    disabled: stream.disabled,
    // `isRefetchError` is a resync failure with pages retained (as opposed to
    // `isLoadingError`, the initial-load failure): the badge degrades on it.
    refetchFailed: query.isRefetchError,
    reread: { isRefetchError: query.isRefetchError, error: query.error, refetch: readListAgain },
    // `isLoadingError` (not `isError`) is the INITIAL-load failure: query-core flags
    // `status:'error'` on any fetch error even with pages retained.
    loading: query.status === 'pending',
    loadError: query.isLoadingError ? query.error : null,
    hasNextPage: query.hasNextPage,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    loadMoreFailed: query.isFetchNextPageError,
    fetchNextPage: () => void fetchNextPage(),
    readListAgain,
  };
}

export type { Inbox };
