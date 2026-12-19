/**
 * The Sessions page: one session's detail where the address names one, else the caller's sessions
 * under the two filters the address keeps, its count of open sessions against its limit, and the
 * dialog that opens one.
 */
import { apiRoutes, type schemas } from '@tai42/api-client';
import {
  agentsQuery,
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  myLimitsQuery,
  PageHeader,
  type PageProps,
  Skeleton,
  Stack,
  useApi,
  useAppNavigate,
  useCanWrite,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ReactNode, RefObject } from 'react';

import { useTitleFocus } from './detail/focus';
import { SessionDetail } from './detail/SessionDetail';
import type { SessionsFilter } from './keys';
import { LimitsLine } from './LimitsLine';
import { OpenSessionDialog } from './OpenSessionDialog';
import { sessionsQuery } from './session-reads';
import { ClearFiltersButton, isFiltered, SessionsFilterRow } from './SessionsFilterRow';
import { SessionsTable } from './SessionsTable';
import { useOpenSessionDialog } from './use-open-session-dialog';

interface SessionsListProps {
  readonly sessions: UseQueryResult<{ readonly items: readonly schemas.Session[] }>;
  readonly filter: SessionsFilter;
  readonly onFilter: (filter: SessionsFilter) => void;
  /** The act of the empty list; absent for a caller who may not open a session. */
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

interface SessionsListScreenProps extends PageProps<'sessions'> {
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

function SessionsListScreen({ search, titleRef }: SessionsListScreenProps): ReactNode {
  const api = useApi();
  const navigate = useAppNavigate();
  const canOpen = useCanWrite(apiRoutes.post_api_sessions.path);
  const filter: SessionsFilter = { state: search.state, agent: search.agent };
  const sessions = useQuery(sessionsQuery(api, filter));
  const limits = useQuery(myLimitsQuery(api));
  const agents = useQuery(agentsQuery(api));
  const opening = useOpenSessionDialog(search.open);
  const { dialog } = opening;

  const onFilter = (next: SessionsFilter): void => {
    navigate('sessions', next);
  };
  const openButton = canOpen ? (
    <Button type="button" variant="primary" onClick={opening.openDialog}>
      Open a session
    </Button>
  ) : undefined;

  return (
    <Stack gap={6}>
      <PageHeader
        eyebrow="Capabilities"
        title="Sessions"
        titleRef={titleRef}
        description={<LimitsLine limits={limits} />}
        actions={openButton}
      />
      {opening.refusal === null ? null : (
        <WriteFailure error={opening.refusal.error} scope="open a session" about="open a session" />
      )}
      <FailedRefreshBoundary noun="sessions" reads={[sessions, limits, agents]}>
        <SessionsFilterRow filter={filter} onChange={onFilter} agents={agents} />
        <SessionsList
          sessions={sessions}
          filter={filter}
          onFilter={onFilter}
          openButton={openButton}
        />
      </FailedRefreshBoundary>
      {dialog === null ? null : (
        <OpenSessionDialog
          key={opening.key}
          search={search}
          onClose={() => {
            opening.close(dialog);
          }}
          onFailed={opening.failureOfDialogAct(dialog, opening.refuse)}
        />
      )}
    </Stack>
  );
}

export function SessionsPage({ search }: PageProps<'sessions'>): ReactNode {
  const { session, state, agent } = search;
  const titleRef = useTitleFocus(session);
  if (session === undefined) return <SessionsListScreen search={search} titleRef={titleRef} />;
  return (
    <SessionDetail
      key={session}
      sessionId={session}
      filter={{ state, agent }}
      titleRef={titleRef}
    />
  );
}
