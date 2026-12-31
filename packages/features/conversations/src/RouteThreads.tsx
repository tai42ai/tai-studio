/**
 * Levels 2 and 3 as one master/detail surface: the route's thread list on the
 * leading edge, the selected thread's transcript — or, with no thread selected, the
 * route's message search — beside it. Below 1024 the split collapses to the detail pane
 * while a thread or a search text is set and to the list otherwise, so that pane grows a
 * Back link there — above it both panes are on screen and Back would be a control
 * that undoes nothing visible.
 *
 * Routing is shell-owned: every move is an `AppLink` writing the page's search,
 * never a path this feature composes.
 */
import type { ConversationDeliveryStatus } from '@tai42/api-client';
import {
  AppLink,
  ArrowLeftIcon,
  Card,
  EmptyState,
  useApi,
  useBreakpoint,
  useDetailFocus,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode, RefCallback } from 'react';

import { ComposeMessage } from './ComposeMessage';
import { ConversationFilters } from './ConversationFilters';
import { MessageSearch } from './MessageSearch';
import type { PageEnds } from './page-ends';
import { RoutePanels } from './RoutePanels';
import { conversationRoutesQuery } from './routes-query';
import type { ConversationsSearch } from './search';
import { ThreadActions } from './ThreadActions';
import { ThreadList, threadRowLabel } from './ThreadList';
import { ThreadMode } from './ThreadMode';
import { Transcript } from './Transcript';

export function RouteThreads({
  route,
  thread,
  status,
  address,
  q,
  search,
  headingRef,
  ends,
}: {
  readonly route: string;
  readonly thread: string | undefined;
  readonly status: ConversationDeliveryStatus | undefined;
  readonly address: string | undefined;
  readonly q: string | undefined;
  /** The sanitized page search, for the filter bar's merge-edits. */
  readonly search: ConversationsSearch;
  /** The threads pane's heading — the route drill's focus target. */
  readonly headingRef: RefCallback<HTMLElement>;
  /** The page's ends of every write here, which outlive the list and the thread's pane. */
  readonly ends: PageEnds;
}): ReactNode {
  const api = useApi();
  // Read once here for the transcript's React action; `RoutePanels` says this read's failure.
  const routes = useQuery(conversationRoutesQuery(api));
  const { isSinglePane } = useBreakpoint();
  const focus = useDetailFocus(thread, (id) => `[aria-label="${CSS.escape(threadRowLabel(id))}"]`);
  const pane = thread !== undefined || q !== undefined ? 'detail' : 'list';

  return (
    <div className="tai-stack">
      <div>
        <AppLink
          to="conversations"
          search={{}}
          className="tai-btn tai-btn-ghost"
          aria-label="Back to all routes"
        >
          <ArrowLeftIcon />
          All routes
        </AppLink>
      </div>

      {/* The panel a channel plugin contributes for this route's channel; every
          other route renders nothing here. */}
      <RoutePanels route={route} />

      <ConversationFilters search={search} />

      <div className="tai-split" data-pane={pane}>
        <div className="tai-split-list">
          <Card>
            {/* Keyed like the transcript beside it: another route is another list,
                never this one re-rendered — what a list has paged in belongs to the
                route it was reading; its reset's result and every write's ending are
                the page's. */}
            <ThreadList
              key={route}
              route={route}
              selected={thread}
              status={status}
              address={address}
              listRef={focus.listRef}
              detailRef={headingRef}
              bulk={ends.bulk}
            />
          </Card>
        </div>

        <div className="tai-split-detail tai-stack tai-stack-3">
          {isSinglePane && pane === 'detail' ? (
            <div>
              <AppLink
                to="conversations"
                search={{ route }}
                className="tai-btn tai-btn-ghost"
                aria-label="Back to the thread list"
              >
                <ArrowLeftIcon />
                Back
              </AppLink>
            </div>
          ) : null}
          {thread === undefined ? (
            q !== undefined ? (
              /* No thread picked but a needle is set: the same `q` searches the
                 whole route instead of one thread's transcript. */
              <MessageSearch key={`search:${q}`} route={route} q={q} />
            ) : (
              <Card>
                <EmptyState
                  title="No thread selected"
                  description="Choose a thread to read its transcript, or search message text above."
                />
              </Card>
            )
          ) : (
            /* Keyed by route and thread so a switch resets each control's own state — the
               mode read and the compose text belong to the thread they were opened on,
               and a linked person's thread has one id on every route; every write's
               ending is the page's. */
            <div key={JSON.stringify([route, thread])} className="tai-stack tai-stack-3">
              <ThreadMode route={route} threadId={thread} line={ends.line} />
              <Transcript
                route={route}
                threadId={thread}
                q={q}
                detailRef={focus.detailRef}
                routes={routes.data?.items}
                line={ends.line}
              />
              <ComposeMessage route={route} threadId={thread} line={ends.line} />
              <ThreadActions route={route} threadId={thread} q={q} ends={ends.threadActs} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
