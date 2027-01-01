/**
 * How a list row names its record's target, the same on every list: a tool by its name,
 * "Agent · <agent>", and a session as its agent and version, linked to its detail, Closed once
 * it has ended, or, where the caller's sessions do not hold it, "not yours" with Needs your
 * session. A record the caller does not own names its session target alone: its owner's sessions
 * are nothing the caller reads. Beside it, the list's line for a failed opening read of those
 * sessions.
 */
import type { ReactNode } from 'react';

import { errorMessage } from '../errors';
import { AppLink } from '../navigation/app-link';
import { sessionSearch } from '../navigation/session-search';
import type { SessionsReadFailure, SessionTargetView, TargetedRecord } from '../session-target';
import { Badge } from './badge';
import { ErrorState } from './primitives';

export interface RecordTargetProps {
  readonly record: Pick<TargetedRecord, 'target_kind' | 'target_name'>;
  /** The session target read against the caller's sessions, on a record the caller owns; else `null`. */
  readonly session: SessionTargetView | null;
}

export function RecordTarget({ record, session }: RecordTargetProps): ReactNode {
  if (record.target_kind === 'tool') {
    return <span className="tai-mono">{record.target_name}</span>;
  }
  if (record.target_kind === 'agent') return <span>{`Agent · ${record.target_name}`}</span>;
  if (session === null) return <span>Session</span>;
  if (session.kind === 'not-yours') {
    return (
      <span className="tai-row">
        <span>Session · not yours</span>
        <Badge variant="warning">Needs your session</Badge>
      </span>
    );
  }
  return (
    <span className="tai-row">
      <AppLink to="agents" search={sessionSearch(session.id)} className="tai-link">
        {`Session · ${session.label}`}
      </AppLink>
      {session.closed ? <Badge variant="neutral">Closed</Badge> : null}
    </span>
  );
}

/** The list's line while the caller's sessions failed their opening read, with its Retry. */
export function SessionTargetsFailure({
  failure,
}: {
  readonly failure: SessionsReadFailure;
}): ReactNode {
  if (failure === null) return null;
  return (
    <ErrorState
      message={`Your sessions could not be read, so a session target's state is not shown: ${errorMessage(failure.error)}`}
      onRetry={failure.retry}
    />
  );
}
