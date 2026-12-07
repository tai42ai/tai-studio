/**
 * A route's Session target: which of the caller's sessions it may name (those that
 * have not ended), how a session reads in the picker, and how a route row reads its
 * session target against the caller's sessions.
 */
import type { SessionSummary } from '@tai42/api-client';

import type { RouteFormValue } from './route-schema';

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

/** How a route row reads its session target, against the caller's sessions. */
export type SessionTargetView =
  | { readonly kind: 'own'; readonly label: string; readonly closed: boolean }
  | { readonly kind: 'another' };

export function sessionTargetView(
  sessionId: string,
  callerSessions: readonly SessionSummary[],
  now: number,
): SessionTargetView {
  const session = callerSessions.find((candidate) => candidate.id === sessionId);
  if (session === undefined) return { kind: 'another' };
  return { kind: 'own', label: sessionAgentLabel(session), closed: sessionHasEnded(session, now) };
}

/** A save's refusal that names the picked session (`session <id> is not yours`), shown under its picker; else `null`. */
export function sessionRefusalOf(refusal: string, target: RouteFormValue['target']): string | null {
  if (target?.target_kind !== 'session' || target.target_name === undefined) return null;
  return refusal.startsWith(`session ${target.target_name} `) ? refusal : null;
}
