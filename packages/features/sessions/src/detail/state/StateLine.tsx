/** The line between the cards and the composer: what the session does now. */
import type { schemas } from '@tai42/api-client';
import type { ReactNode } from 'react';

import type { Timeline } from '../fold';
import { stateRow } from './state-table';
import { CLOSING_TEXT } from './state-text';
import type { PendingActs } from './use-pending-acts';

export interface StateLineProps {
  readonly session: schemas.Session;
  readonly timeline: Timeline;
  readonly pending: PendingActs;
  /** A file of this screen is on its way to the workspace. */
  readonly uploading: boolean;
}

function lineText({ session, timeline, pending, uploading }: StateLineProps): string | null {
  const { state, compute } = session;
  if (pending.close !== undefined || state === 'closing') return CLOSING_TEXT;
  if (pending.move !== undefined) return `Moving to v${String(pending.move.version)}…`;
  if (pending.rewind !== undefined) {
    return `Rewinding to before turn ${String(pending.rewind.turn)}…`;
  }
  // While the session opens nothing sleeps: the upload waits for the open.
  if (uploading && state !== 'opening' && (compute === 'asleep' || compute === 'none')) {
    return 'Waking the sandbox for the upload…';
  }
  return stateRow(state).text(session, timeline);
}

/** Stands empty where there is nothing to say, so that the next words are announced. */
export function StateLine(props: StateLineProps): ReactNode {
  const text = lineText(props);
  return (
    <p
      role="status"
      className="tai-muted"
      // Its space above is its own: with nothing to say it takes none.
      style={{ margin: 0, marginTop: text === null ? 0 : 'var(--tai-space-4)' }}
    >
      {text}
    </p>
  );
}
