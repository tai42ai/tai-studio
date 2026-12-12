/**
 * A route's Session target: which of the caller's sessions it may name (those that
 * have not ended), how a session reads in the picker, and how a route row reads its
 * session target against the caller's sessions.
 */
import type { ConversationRouteView, SessionSummary } from '@tai42/api-client';

const ENDED_STATES: ReadonlySet<SessionSummary['state']> = new Set([
  'closing',
  'closed',
  'expired',
]);

/** Ended: closing, closed, expired, or past its deadline before the expiry ran. */
export function sessionHasEnded(session: SessionSummary, now: number): boolean {
  return ENDED_STATES.has(session.state) || Date.parse(session.expires_at) <= now;
}

/** "<agent> v<version>", how a session's agent reads on a route. */
export const sessionAgentLabel = (session: SessionSummary): string =>
  `${session.agent} v${String(session.agent_version)}`;

/** "<agent> v<version> · <state> · opened <when>", a session's picker row. */
export function sessionOptionLabel(session: SessionSummary): string {
  const opened = new Date(session.opened_at);
  const when = Number.isNaN(opened.getTime()) ? session.opened_at : opened.toLocaleString();
  return `${sessionAgentLabel(session)} · ${session.state} · opened ${when}`;
}

/**
 * How a route row reads its session target, against the caller's sessions: one of them, or
 * one they do not hold — their own the retention removed since it ended, or another
 * person's — which the server answers alike, so the client tells them apart by nothing.
 */
export type SessionTargetView =
  | { readonly kind: 'own'; readonly label: string; readonly closed: boolean }
  | { readonly kind: 'not-yours' };

export function sessionTargetView(
  route: Pick<ConversationRouteView, 'target_name'>,
  callerSessions: readonly SessionSummary[],
  now: number,
): SessionTargetView {
  const session = callerSessions.find((candidate) => candidate.id === route.target_name);
  if (session === undefined) return { kind: 'not-yours' };
  return { kind: 'own', label: sessionAgentLabel(session), closed: sessionHasEnded(session, now) };
}
