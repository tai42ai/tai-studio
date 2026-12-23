/** Which questions have a card on the screen. */
import { pendingQuestions, type Timeline } from '../fold';

/** The questions the rows ask or end, whether or not they hold the asking. */
function reachedQuestions({ rows }: Timeline): ReadonlySet<string> {
  return new Set(
    rows.flatMap((row) => {
      if (row.kind === 'question') return [row.ask.ask_id];
      return row.kind === 'unpaired' && 'ask_id' in row.event.data ? [row.event.data.ask_id] : [];
    }),
  );
}

/**
 * The `ask_id`s of the cards to draw, in log order: the pending questions, then those of
 * `previous` the rows do not reach. A history read again from its start is the one case of the
 * latter: it reaches questions in their order, so a card that stood keeps its place.
 */
export function standingQuestions(
  previous: readonly string[],
  timeline: Timeline,
  framed: ReadonlySet<string>,
): readonly string[] {
  const reached = reachedQuestions(timeline);
  const pending = pendingQuestions(timeline).map((row) => row.ask.ask_id);
  const next = [...pending, ...previous.filter((id) => !reached.has(id))].filter((id) =>
    framed.has(id),
  );
  const same = next.length === previous.length && next.every((id, index) => id === previous[index]);
  return same ? previous : next;
}
