/**
 * One session's screen: its record, its timeline and what the person does with them. The page
 * keys it by the session, which what it holds belongs to. A write refused while the screen stands
 * is said where it was made, and once the screen is gone on the page's line, which stands under the
 * header of the screen the person is on then.
 */
import type { schemas } from '@tai42/api-client';
import {
  AppLink,
  ArrowLeftIcon,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  PageHeader,
  type RefreshableRead,
  Skeleton,
  Stack,
  WriteFailure,
  type WriteFailureProps,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import type { ReactNode, RefObject } from 'react';

import { sessionDetailKey, type SessionsFilter } from '../keys';
import { ActDialogs, HeaderActLines, HeaderActs, type SessionActs, useSessionActs } from './acts';
import { type DetailReads, useDetailReads } from './reads/use-detail-reads';
import { detailRefusal } from './refusal';
import { SessionColumns } from './SessionColumns';
import { usePendingActs } from './state/use-pending-acts';
import { useSessionStream } from './stream';
import { useSessionGrants } from './use-session-grants';

function BackToSessions({ filter }: { readonly filter: SessionsFilter }): ReactNode {
  return (
    <div>
      <AppLink to="sessions" search={filter} className="tai-btn tai-btn-ghost">
        <ArrowLeftIcon />
        Back to sessions
      </AppLink>
    </div>
  );
}

const titleOf = (session: schemas.Session | undefined): string =>
  session === undefined ? 'Session' : `${session.agent} v${String(session.agent_version)}`;

/** The reads the screen's line says: while the move's dialog is open, the versions' is its own. */
function refreshReadsOf(reads: DetailReads, acts: SessionActs): readonly RefreshableRead[] {
  return acts.open?.dialog.kind === 'move'
    ? reads.refreshReads.filter((read) => read !== reads.versions)
    : reads.refreshReads;
}

/** What stands under the header while there is no record. */
function NoRecord({
  read,
  refusal,
}: {
  readonly read: DetailReads['session'];
  readonly refusal: Error | null;
}): ReactNode {
  if (refusal !== null) return <ErrorState message={errorMessage(refusal)} />;
  if (read.isLoadingError) {
    return <ErrorState message={errorMessage(read.error)} onRetry={() => void read.refetch()} />;
  }
  return (
    <Stack>
      <Skeleton height={48} />
      <Skeleton height={48} />
      <Skeleton height={48} />
    </Stack>
  );
}

export interface SessionDetailProps {
  readonly sessionId: string;
  /** The list's filters, which the way back keeps. */
  readonly filter: SessionsFilter;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  /** The page's line of a write refused once this screen is gone. */
  readonly lineEnds: WriteLineEnds;
  /** That line, on this screen. */
  readonly refusalLine: WriteFailureProps | null;
}

export function SessionDetail({
  sessionId,
  filter,
  titleRef,
  lineEnds,
  refusalLine,
}: SessionDetailProps): ReactNode {
  const reads = useDetailReads(sessionId);
  const { timeline, connection } = useSessionStream(sessionId, sessionDetailKey(sessionId));
  const pendingActs = usePendingActs(timeline);
  const refusal = detailRefusal(reads.session.error, connection);
  const session = refusal === null ? reads.session.data : undefined;
  const grants = useSessionGrants();
  const acts = useSessionActs({
    sessionId,
    session,
    granted: grants,
    versions: reads.versions,
    pendingActs,
    replays: timeline.replays,
    lineEnds,
  });

  return (
    <Stack>
      <BackToSessions filter={filter} />
      <PageHeader
        eyebrow="Capabilities"
        title={titleOf(session)}
        titleRef={titleRef}
        actions={session === undefined ? undefined : <HeaderActs acts={acts} />}
      />
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      {session === undefined ? (
        <NoRecord read={reads.session} refusal={refusal} />
      ) : (
        <>
          <HeaderActLines acts={acts} />
          <FailedRefreshBoundary noun="session" reads={refreshReadsOf(reads, acts)}>
            <SessionColumns
              session={session}
              reads={reads}
              timeline={timeline}
              connection={connection}
              grants={grants}
              acts={acts}
              titleRef={titleRef}
              lineEnds={lineEnds}
            />
          </FailedRefreshBoundary>
          <ActDialogs session={session} versions={reads.versions} acts={acts} />
        </>
      )}
    </Stack>
  );
}
