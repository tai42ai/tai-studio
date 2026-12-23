/**
 * The two columns of a session's screen: the conversation, and the rail of what is known of the
 * session. Too narrow for two, the rail follows the conversation.
 */
import type { SessionDetail } from '@tai42/api-client';
import { Stack, useBreakpoint, useFocusReturnOnLeave, type WriteLineEnds } from '@tai42/studio-sdk';
import { type CSSProperties, type ReactNode, type RefObject, useCallback, useRef } from 'react';

import type { SessionActs } from './acts';
import { QuestionCards } from './cards/QuestionCards';
import { useSessionQuestions } from './cards/use-session-questions';
import { Composer } from './composer/Composer';
import { FilesPanel, useWorkspaceFiles } from './files';
import type { Timeline as SessionTimeline } from './fold';
import type { DetailReads } from './reads/use-detail-reads';
import { RecordPanel } from './record/RecordPanel';
import { UsagePanel } from './record/UsagePanel';
import { expiryWords } from './state/expiry-words';
import { stateRow } from './state/state-table';
import { expiredLine } from './state/state-text';
import { StateLine } from './state/StateLine';
import type { SessionConnection } from './stream';
import { type ExpiryWords, Timeline } from './timeline';
import { useRowControls } from './use-row-controls';
import type { SessionGrants } from './use-session-grants';

const RAIL_WIDTH = '360px';

const columnsStyle = (single: boolean): CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: single ? 'minmax(0, 1fr)' : `minmax(0, 1fr) ${RAIL_WIDTH}`,
  gap: 'var(--tai-space-4)',
  alignItems: 'start',
});

/**
 * The timeline's own height: the viewport's less what stands around it, the header above and the
 * state line and composer below.
 */
const timelineStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  maxHeight: 'max(16rem, calc(100dvh - 23rem))',
};

export interface SessionColumnsProps {
  readonly session: SessionDetail;
  readonly reads: DetailReads;
  readonly timeline: SessionTimeline;
  readonly connection: SessionConnection;
  readonly grants: SessionGrants;
  readonly acts: SessionActs;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  /** The page's line of a message refused once this screen is gone. */
  readonly lineEnds: WriteLineEnds;
}

export function SessionColumns({
  session,
  reads,
  timeline,
  connection,
  grants,
  acts,
  titleRef,
  lineEnds,
}: SessionColumnsProps): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(root);
  const { isSinglePane } = useBreakpoint();
  const questions = useSessionQuestions(session.id, timeline);
  const files = useWorkspaceFiles(session.id);
  const controls = useRowControls(session, acts);
  const { opened_at: openedAt } = session;
  const wordsOf: ExpiryWords = useCallback(
    ({ cause, expires_at }) => expiryWords({ cause, openedAt, expiresAt: expires_at }),
    [openedAt],
  );
  const { composer } = stateRow(session.state);

  return (
    <div ref={root} style={columnsStyle(isSinglePane)}>
      <Stack>
        <div>
          <div style={timelineStyle}>
            <Timeline
              rows={timeline.rows}
              connection={connection}
              opening={session.state === 'opening'}
              controls={controls}
              acts={acts.rowActs}
              shownCards={questions.framed}
              expiryWords={wordsOf}
            />
          </div>
          <QuestionCards questions={questions} titleRef={titleRef} />
          <StateLine
            session={session}
            timeline={timeline}
            pending={acts.pending}
            uploading={files.uploading}
          />
        </div>
        {composer === null || !grants.message ? null : (
          <Composer
            sessionId={session.id}
            attaches={grants.attach}
            lineEnds={lineEnds}
            {...composer}
          />
        )}
      </Stack>
      <Stack>
        <RecordPanel
          session={session}
          kinds={reads.kinds}
          connections={reads.connections}
          sandbox={reads.sandbox}
          expiredLine={expiredLine(session)}
        />
        <UsagePanel usage={session.usage} />
        <FilesPanel
          session={session}
          kinds={reads.kinds}
          files={files}
          uploadGranted={grants.upload}
        />
      </Stack>
    </div>
  );
}
