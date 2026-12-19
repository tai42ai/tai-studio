/** What the detail reads off its timeline beside the rows. */
import type { SessionEventOf } from '@tai42/api-client';

import type { EventRow, QuestionRow } from './rows';
import type { Timeline } from './timeline';

/** The questions no event has ended, oldest first. */
export const pendingQuestions = ({ rows }: Timeline): readonly QuestionRow[] =>
  rows.filter((row) => row.kind === 'question').filter((row) => row.ending === undefined);

/** The newest event named `name` among the rows of one event alone. */
function newestEvent<Name extends EventRow['event']['event']>(
  { rows }: Timeline,
  name: Name,
): SessionEventOf<Name> | undefined {
  const row = rows.findLast((held) => held.kind === 'event' && held.event.event === name);
  return (row as EventRow | undefined)?.event as SessionEventOf<Name> | undefined;
}

/** The session's newest failure, absent while the rows hold none. */
export const newestFailure = (
  timeline: Timeline,
): SessionEventOf<'session.failed'>['data'] | undefined =>
  newestEvent(timeline, 'session.failed')?.data;

/** Who closed the session and how, absent while the rows hold no close. */
export const sessionClose = (
  timeline: Timeline,
): SessionEventOf<'session.closed'>['data'] | undefined =>
  newestEvent(timeline, 'session.closed')?.data;

/** The turns a rewind took out of the conversation. */
export const droppedTurns = ({ rows }: Timeline): ReadonlySet<number> =>
  new Set(
    rows
      .filter((row) => row.kind === 'turn')
      .filter((row) => row.droppedBefore !== undefined)
      .map((row) => row.turn),
  );
