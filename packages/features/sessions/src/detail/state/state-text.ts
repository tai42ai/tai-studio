/** What a session's record says it does now, in the words of the state line. */
import type { schemas } from '@tai42/api-client';
import { formatTimestamp } from '@tai42/studio-sdk';

import { newestFailure, sessionClose, type Timeline } from '../fold';
import { expiryWords } from './expiry-words';

type Session = schemas.Session;

export const CLOSING_TEXT = 'Closing…';

/** What a sandbox does, which the files panel says too. */
export const SANDBOX_STARTING = 'The sandbox is starting';
export const SANDBOX_OFF = 'The sandbox is off';

function asleepText({ compute_cause, compute_detail }: Session): string {
  const asleep = 'The sandbox is asleep. Your next message wakes it.';
  if (compute_cause !== 'recovered') return asleep;
  const found = compute_detail === null ? '' : `: ${compute_detail}`;
  return `${asleep} It was put to sleep by a recovery${found}.`;
}

/** An idle session's line is its compute's; `null` while the sandbox is up. */
export function idleText(session: Session): string | null {
  switch (session.compute) {
    case 'running':
      return null;
    case 'creating':
      return `${SANDBOX_STARTING}.`;
    case 'asleep':
      return asleepText(session);
    case 'none':
      return `${SANDBOX_OFF}. Your next message starts it.`;
  }
}

/** What an upload does to a sandbox that is down; `null` where it is not. */
export function uploadText(compute: schemas.SessionCompute): string | null {
  switch (compute) {
    case 'running':
    case 'creating':
      return null;
    case 'asleep':
      return 'Waking the sandbox for the upload…';
    case 'none':
      return 'Starting the sandbox for the upload…';
  }
}

/** The record carries no failure text: the message is absent until the timeline holds it. */
export function failedText(timeline: Timeline): string {
  const failure = newestFailure(timeline);
  const message = failure === undefined ? '' : `: ${failure.message}`;
  return `The session failed${message}. Your next message retries.`;
}

/** When and why the session expired, and what is left of it; `null` in any other state. */
export function expiredLine(session: Session): string | null {
  if (session.state !== 'expired') return null;
  const { expires_at, expiry_cause, opened_at, removal_at } = session;
  const words = expiryWords({ cause: expiry_cause, openedAt: opened_at, expiresAt: expires_at });
  const removal = removal_at === null ? '' : ` on ${formatTimestamp(removal_at)}`;
  return (
    `Expired ${formatTimestamp(expires_at)}: ${words}. ` +
    "You can read the history and download the workspace's files, one by one, until the session is closed " +
    `or the retention removes it${removal}. It still counts toward your open sessions.`
  );
}

/** The record carries neither who closed it nor how: both are absent until the timeline does. */
export function closedText({ closed_at }: Session, timeline: Timeline): string {
  const close = sessionClose(timeline);
  const by = close === undefined ? '' : ` by ${close.by}`;
  const force = close?.forced === true ? ' with force' : '';
  return `Closed${by} on ${formatTimestamp(closed_at)}${force}`;
}
