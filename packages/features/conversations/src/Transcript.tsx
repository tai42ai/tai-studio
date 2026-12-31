/**
 * Level 3: one thread's transcript — the ordered list of exchanges, oldest first
 * with the newest at the foot, LIVE-TAILING on a fixed poll.
 *
 * The door is read NEWEST FIRST (`order=desc`), which is what makes the poll a
 * genuine tail: the first page is always the latest, whatever the thread's length,
 * so a new exchange lands on the next refresh with no interaction at all. Paging
 * therefore walks BACKWARDS through history — "Load older" prepends the page
 * before the one on screen — and the view reverses the accumulated pages so the
 * reader still gets the conversation in reading order.
 *
 * {@link TRANSCRIPT_MAX_PAGES} bounds what one tick may cost — a tick re-reads
 * every retained page — by PAUSING the tail past that depth, never by dropping
 * the first page. Dropping it would end the tail for good: the poll would re-read
 * only history, and no page cursor leads back to the newest page. A reader that
 * far back is reading history, not tailing, so the pane says the tail is paused
 * and offers the one move that resumes it — back to the latest page.
 *
 * Polling stops while the tab is in the background (TanStack's default), so a
 * parked Studio tab never holds the reader open.
 */
import type { ConversationRouteView } from '@tai42/api-client';
import { type ApiClient, Card, useApi, useComposedRefs } from '@tai42/studio-sdk';
import { infiniteQueryOptions, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, type RefCallback, useRef } from 'react';

import { RELATIVE_TICK_MS, useNow } from './clock';
import { useFocusHandoff } from './focus';
import { countOf } from './format';
import { conversationTranscriptKey } from './keys';
import { useLiveRegion } from './live-region';
import { boundedRefresh, trimToNewestPage } from './paging';
import { TruncatedNotice } from './read-states';
import { TranscriptBody } from './TranscriptBody';
import { TranscriptTailStatus } from './TranscriptTailStatus';
import { useTailingPager } from './useTailingPager';
import type { WriteLineEnds } from './write-line';

/**
 * Exchanges per request. Large on purpose: an ordinary thread arrives in one page,
 * so the reader never pages at all. The server caps a page at 200 whatever is
 * asked for.
 */
export const TRANSCRIPT_PAGE_SIZE = 100;

/** Tail cadence. Fast enough to read as live, slow enough not to hammer the reader. */
export const TAIL_INTERVAL_MS = 5000;

/** The deepest window a tail tick re-reads — and so the most requests one can fire. */
export const TRANSCRIPT_MAX_PAGES = 5;

/**
 * The tailing transcript read of one thread: newest page first, paged backwards, bounded.
 * Every reader of the thread's transcript builds its query from here, so they share one
 * cache entry (the thread actions read the served `person_id` off the same pages).
 */
export function transcriptQueryOptions(
  api: ApiClient,
  route: string,
  threadId: string,
  q: string | undefined,
) {
  return infiniteQueryOptions({
    queryKey: conversationTranscriptKey(route, threadId, TRANSCRIPT_PAGE_SIZE, q),
    queryFn: ({ pageParam, signal }) =>
      api.readConversationTranscript(
        {
          routeName: route,
          threadId,
          cursor: pageParam,
          pageSize: TRANSCRIPT_PAGE_SIZE,
          order: 'desc',
          q,
        },
        signal,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    ...boundedRefresh(TRANSCRIPT_MAX_PAGES, TAIL_INTERVAL_MS),
  });
}

/** What a transcript too far back to keep tailing says, on screen and out loud. */
const PAUSED_NOTICE = `New messages stop arriving past ${String(TRANSCRIPT_MAX_PAGES)} pages of history.`;

export function Transcript({
  route,
  threadId,
  q,
  detailRef,
  routes,
  line,
}: {
  readonly route: string;
  readonly threadId: string;
  /** The record-text filter from the URL, or `undefined` for the whole transcript. */
  readonly q: string | undefined;
  /** For this pane's heading, where the focus lands once the pane is opened. */
  readonly detailRef: RefCallback<HTMLElement>;
  /** The page's route list, for the React action; undefined until read. */
  readonly routes: readonly ConversationRouteView[] | undefined;
  /** The page's write line, which outlives this pane. */
  readonly line: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const now = useNow(RELATIVE_TICK_MS);
  const queryClient = useQueryClient();
  const options = transcriptQueryOptions(api, route, threadId, q);
  const { queryKey } = options;
  const query = useInfiniteQuery(options);

  const headingNode = useRef<HTMLHeadingElement>(null);
  const headingRef = useComposedRefs(headingNode, detailRef);

  // The two controls that do not survive being used, and where focus goes when
  // each of them is gone: the thread heading, this pane's own top.
  const loadOlderRef = useRef<HTMLButtonElement>(null);
  const jumpRef = useRef<HTMLButtonElement>(null);
  const loadOlder = useFocusHandoff(loadOlderRef, headingNode);
  const jump = useFocusHandoff(jumpRef, headingNode);
  const live = useLiveRegion('conversation-transcript-announcer');

  // Every page is newest-first and each further page is older than the last, so the
  // accumulated pages are one strictly descending run: reversing it yields reading
  // order, newest at the foot.
  const pager = useTailingPager({
    query,
    maxPages: TRANSCRIPT_MAX_PAGES,
    idOf: (record) => record.message_id,
    reverse: true,
    live,
    loadFocus: loadOlder,
    resumeFocus: jump,
    messages: {
      loaded: (hasOlder, count) =>
        `${hasOlder ? 'Older messages loaded above.' : 'The whole thread is loaded.'} ${countOf(count, 'exchange', 'exchanges')} on screen.`,
      paused: PAUSED_NOTICE,
      resumed: (count) =>
        `Back at the newest page. ${countOf(count, 'exchange', 'exchanges')} on screen, and new messages arrive again.`,
    },
  });
  const { items } = pager;
  // The thread id is the addressable identity; the address it belongs to is the friendlier
  // name. A linked person's records carry the address each was written from, so that thread
  // is named by the person's own addresses, which every page carries alike.
  const personAddresses = new Set(
    query.data?.pages[0]?.person_addresses?.map((entry) => entry.address),
  );
  const heading =
    personAddresses.size > 0
      ? [...personAddresses].join(' · ')
      : (items[0]?.client_address ?? threadId);

  return (
    <Card>
      <div className="tai-stack tai-stack-3">
        <h2 className="tai-card-title" tabIndex={-1} ref={headingRef}>
          {heading}
        </h2>
        {pager.truncated ? <TruncatedNotice noun="messages" examined={pager.examined} /> : null}
        <TranscriptBody
          isPending={query.isPending}
          isLoadingError={query.isLoadingError}
          error={query.error}
          onRetry={() => void query.refetch()}
          items={items}
          q={q}
          now={now}
          examined={pager.examined}
          truncated={pager.truncated}
          hasOlder={pager.hasMore}
          loadingOlder={pager.loadingMore}
          pageFailed={pager.pageFailed}
          loadOlderRef={loadOlderRef}
          onLoadOlder={pager.onLoadMore}
          onRetryOlder={() => void query.fetchNextPage()}
          routes={routes}
          line={line}
        />
        <TranscriptTailStatus
          hasData={query.data !== undefined}
          paused={pager.paused}
          pausedNotice={PAUSED_NOTICE}
          isRefetchError={query.isRefetchError}
          error={query.error}
          onRetry={() => void query.refetch()}
          jumpRef={jumpRef}
          onJump={() => {
            jump.hold();
            trimToNewestPage(queryClient, queryKey);
            void query.refetch();
          }}
        />
        {live.region}
      </div>
    </Card>
  );
}
