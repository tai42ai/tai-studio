/** When the stream has the session's record read again, and how those reads are bounded. */
import type { ParsedSessionEvent } from '@tai42/api-client';

/** The events of a turn's content: no field of the record changes with them. */
const CONTENT_EVENTS: ReadonlySet<string> = new Set([
  'message.delta',
  'reasoning.delta',
  'message.final',
  'tool.call',
  'tool.result',
  'bridge.call',
  'bridge.result',
]);

/** Whether the record is read again after `frame`, one the vocabulary does not take included. */
export const changesRecord = (frame: ParsedSessionEvent): boolean =>
  !CONTENT_EVENTS.has(frame.known ? frame.event.event : frame.raw.event);

export interface CoalescedReads {
  /** Read now, or once more after the read in flight. */
  readonly request: () => void;
  /** Drop the read that waits; the one in flight goes on. */
  readonly stop: () => void;
}

/**
 * At most one `read` in flight and one waiting, however many are requested. A `read` that raises
 * surfaces as an unhandled rejection, and the one waiting is still made.
 */
export function coalesceReads(read: () => Promise<void>): CoalescedReads {
  let inFlight = false;
  let waiting = false;
  const run = async (): Promise<void> => {
    inFlight = true;
    waiting = false;
    try {
      await read();
    } finally {
      landed();
    }
  };
  const landed = (): void => {
    inFlight = false;
    if (waiting) void run();
  };
  return {
    request: () => {
      if (inFlight) waiting = true;
      else void run();
    },
    stop: () => {
      waiting = false;
    },
  };
}
