/**
 * The Agents page's Sessions tab: the caller's sessions under the two filters the address keeps,
 * the act that opens one, the count of open sessions against the limit, and the page of the
 * session the address names.
 */
import type { schemas } from '@tai42/api-client';
import {
  agentsQuery,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  type HandedTab,
  type HandedTabPageProps,
  type HandedTabProps,
  myLimitsQuery,
  Skeleton,
  Stack,
  useApi,
  useAppNavigate,
} from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { SessionDetail } from './detail/SessionDetail';
import type { SessionsFilter } from './keys';
import { LimitsLine } from './LimitsLine';
import { sessionsQuery } from './session-reads';
import { ClearFiltersButton, isFiltered, SessionsFilterRow } from './SessionsFilterRow';
import { SessionsTable } from './SessionsTable';
import { useOpenSession } from './use-open-session';

interface SessionsListProps {
  readonly sessions: UseQueryResult<{ readonly items: readonly schemas.Session[] }>;
  readonly filter: SessionsFilter;
  readonly onFilter: (filter: SessionsFilter) => void;
  /** The act of the empty list; null for a caller who may not open a session. */
  readonly openButton: ReactNode;
}

function SessionsList({ sessions, filter, onFilter, openButton }: SessionsListProps): ReactNode {
  if (sessions.isPending) {
    return (
      <Stack gap={2}>
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} height={32} />
        ))}
      </Stack>
    );
  }
  if (sessions.isLoadingError) {
    return (
      <ErrorState message={errorMessage(sessions.error)} onRetry={() => void sessions.refetch()} />
    );
  }
  if (sessions.data.items.length > 0) {
    return <SessionsTable sessions={sessions.data.items} filter={filter} />;
  }
  return (
    <Card>
      {isFiltered(filter) ? (
        <EmptyState
          title="No sessions match these filters"
          action={<ClearFiltersButton onChange={onFilter} />}
        />
      ) : (
        <EmptyState
          title="No sessions yet"
          description="Open one from an agent to work with it here."
          action={openButton}
        />
      )}
    </Card>
  );
}

function SessionsActions(props: HandedTabProps): ReactNode {
  const { button, dialog } = useOpenSession(props, props.search.open);
  return (
    <>
      {button}
      {dialog}
    </>
  );
}

function SessionsContent(props: HandedTabProps): ReactNode {
  const { state, agent } = props.search;
  const api = useApi();
  const navigate = useAppNavigate();
  const filter: SessionsFilter = { state, agent };
  const sessions = useQuery(sessionsQuery(api, filter));
  const limits = useQuery(myLimitsQuery(api));
  const agents = useQuery(agentsQuery(api));
  // Held here and not in the empty list, which leaves as soon as a session is listed.
  const opening = useOpenSession(props);

  const onFilter = (next: SessionsFilter): void => {
    navigate('agents', { tab: 'sessions', ...next });
  };
  return (
    <Stack gap={6}>
      <FailedRefreshBoundary noun="sessions" reads={[sessions, limits, agents]}>
        <SessionsFilterRow filter={filter} onChange={onFilter} agents={agents} />
        <SessionsList
          sessions={sessions}
          filter={filter}
          onFilter={onFilter}
          openButton={opening.button}
        />
      </FailedRefreshBoundary>
      {opening.dialog}
    </Stack>
  );
}

function SessionPage({ search, ends, titleRef, refusalLine }: HandedTabPageProps): ReactNode {
  const { session, state, agent } = search;
  if (session === undefined) throw new Error("A session's page needs a session in its address.");
  return (
    <SessionDetail
      key={session}
      sessionId={session}
      filter={{ state, agent }}
      titleRef={titleRef}
      lineEnds={ends}
      refusalLine={refusalLine}
    />
  );
}

export const sessionsTab: HandedTab = {
  Description: LimitsLine,
  Actions: SessionsActions,
  Content: SessionsContent,
  Page: SessionPage,
};
