/**
 * A record's Session target: which of the caller's sessions a record may name (those that
 * have not ended), how a session reads in a picker, and how a list row reads its session
 * target against the caller's sessions.
 */
import type { Session, SessionListing } from '@tai42/api-client';

const ENDED_STATES: ReadonlySet<Session['state']> = new Set(['closing', 'closed', 'expired']);

/** Ended: closing, closed, expired, or past its deadline before the expiry ran. */
export function sessionHasEnded(session: Session, now: number): boolean {
  return ENDED_STATES.has(session.state) || Date.parse(session.expires_at) <= now;
}

/** "<agent> v<version>", how a session's agent reads on a record. */
export const sessionAgentLabel = (session: Session): string =>
  `${session.agent} v${String(session.agent_version)}`;

/** "<agent> v<version> · <state> · opened <when>", a session's picker row. */
export function sessionOptionLabel(session: Session): string {
  const opened = new Date(session.opened_at);
  const when = Number.isNaN(opened.getTime()) ? session.opened_at : opened.toLocaleString();
  return `${sessionAgentLabel(session)} · ${session.state} · opened ${when}`;
}

/**
 * How a row reads its session target, against the caller's sessions: one of them, or one
 * they do not hold — their own the retention removed since it ended, or another person's —
 * which the server answers alike, so the client tells them apart by nothing.
 */
export type SessionTargetView =
  | {
      readonly kind: 'own';
      readonly id: string;
      readonly label: string;
      readonly closed: boolean;
    }
  | { readonly kind: 'not-yours' };

export function sessionTargetView(
  sessionId: string,
  callerSessions: readonly Session[],
  now: number,
): SessionTargetView {
  const session = callerSessions.find((candidate) => candidate.id === sessionId);
  if (session === undefined) return { kind: 'not-yours' };
  return {
    kind: 'own',
    id: session.id,
    label: sessionAgentLabel(session),
    closed: sessionHasEnded(session, now),
  };
}

/** A record a list row names the target of. */
export interface TargetedRecord {
  readonly target_kind: 'agent' | 'tool' | 'session';
  readonly target_name: string;
  readonly owner: string;
}

/** The subset of the caller's-sessions read the list rows read. */
export interface CallerSessionsRead {
  readonly data: SessionListing | undefined;
  readonly isLoadingError: boolean;
  readonly error: unknown;
  readonly refetch: () => Promise<unknown>;
}

/** The caller's-sessions read's opening failure and its retry; `null` while it has not failed so. */
export type SessionsReadFailure = { readonly error: unknown; readonly retry: () => void } | null;

/** A list's session targets: each row's, and the sessions read's opening failure. */
export interface SessionTargets<R extends TargetedRecord> {
  /** A row's session target on a record the caller owns, once the sessions are read; else `null`. */
  readonly targetOf: (record: R) => SessionTargetView | null;
  readonly failure: SessionsReadFailure;
}

/** Whether a row needs the caller's sessions: it targets a session and the caller owns it. */
export function targetsOwnSession<R extends TargetedRecord>(
  record: R,
  owned: (record: R) => boolean,
): boolean {
  return record.target_kind === 'session' && owned(record);
}

/**
 * Each row's session target read against the caller's sessions: only on a record the caller
 * owns, since an owner's sessions are nothing another caller reads.
 */
export function sessionTargetsOf<R extends TargetedRecord>(
  owned: (record: R) => boolean,
  sessions: CallerSessionsRead,
  now: number,
): SessionTargets<R> {
  return {
    targetOf: (record) =>
      targetsOwnSession(record, owned) && sessions.data !== undefined
        ? sessionTargetView(record.target_name, sessions.data.items, now)
        : null,
    failure: sessions.isLoadingError
      ? {
          error: sessions.error,
          retry: () => {
            void sessions.refetch();
          },
        }
      : null,
  };
}
