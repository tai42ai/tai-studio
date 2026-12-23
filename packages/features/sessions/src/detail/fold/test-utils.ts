/** Session events for the tests, each validated by the client's own vocabulary. */
import {
  type ParsedSessionEvent,
  type SessionEvent,
  sessionEvent,
  type SessionEventOf,
} from '@tai42/api-client';

const LIVE_ONLY: ReadonlySet<string> = new Set(['message.delta', 'reasoning.delta']);

/** The turn an event belongs to, and the open work of that turn it is an act of. */
export interface EventOwner {
  readonly turn?: number;
  readonly work?: string;
}

/** One frame of the stream holding the event `name`; an event of the session itself by default. */
export function sessionFrame<Name extends SessionEvent['event']>(
  name: Name,
  data: SessionEventOf<Name>['data'],
  { turn = 0, work }: EventOwner = {},
): ParsedSessionEvent {
  return {
    known: true,
    event: sessionEvent.parse({
      session_id: 'ses-1',
      seq: LIVE_ONLY.has(name) ? null : 1,
      at: '2026-12-01T09:00:00Z',
      turn,
      ...(work === undefined ? {} : { work_id: work }),
      event: name,
      data,
    }),
  };
}
