/**
 * The driver of a session's event stream: it runs the resumable loop over the log, folds the
 * frames into the timeline, says how the connection stands, and asks for the record's reads.
 */
import { ApiError, type ParsedSessionEvent } from '@tai42/api-client';
import { isFeatureDisabled, startResumableStream } from '@tai42/studio-sdk';

import {
  EMPTY_TIMELINE,
  foldSessionEvents,
  replayedTimeline,
  sessionClose,
  type Timeline,
} from '../fold';
import { changesRecord, coalesceReads } from './record-reads';

/** How the stream stands. `ended` and `refused` are final. */
export type SessionConnection =
  | { readonly state: 'opening' }
  | { readonly state: 'live' }
  /** `error` is what failed the connection, `null` where the stream ended by itself. */
  | { readonly state: 'reconnecting'; readonly error: Error | null }
  /** The session is closed and its whole log was read. */
  | { readonly state: 'ended' }
  /** The server has no such session for the caller, or no sessions at all. */
  | { readonly state: 'refused'; readonly error: Error };

export interface SessionStream {
  readonly timeline: Timeline;
  readonly connection: SessionConnection;
}

export const OPENING_STREAM: SessionStream = {
  timeline: EMPTY_TIMELINE,
  connection: { state: 'opening' },
};

export interface SessionStreamDeps {
  /** Open the log after `lastEventId`, or from its start when undefined. */
  readonly open: (
    signal: AbortSignal,
    lastEventId: string | undefined,
  ) => Promise<AsyncIterable<ParsedSessionEvent>>;
  /** Read the record again, settling once the new read has. */
  readonly readRecord: () => Promise<void>;
  readonly onUnauthorized: () => void;
  readonly publish: (stream: SessionStream) => void;
}

function connectionAfter(error: Error | null, timeline: Timeline): SessionConnection {
  if (error === null && sessionClose(timeline) !== undefined) return { state: 'ended' };
  const refused = (error instanceof ApiError && error.status === 404) || isFeatureDisabled(error);
  if (error !== null && refused) return { state: 'refused', error };
  return { state: 'reconnecting', error };
}

/**
 * Start the stream and return the function that stops it. The frames that arrive between two
 * paints are folded and published together; the record's reads do not wait for the paint.
 */
export function startSessionStream(deps: SessionStreamDeps): () => void {
  let stream = OPENING_STREAM;
  let arrived: ParsedSessionEvent[] = [];
  let paint: number | undefined;
  const recordReads = coalesceReads(deps.readRecord);

  const show = (change: Partial<SessionStream>): void => {
    stream = { ...stream, ...change };
    deps.publish(stream);
  };
  const dropPaint = (): void => {
    if (paint !== undefined) cancelAnimationFrame(paint);
    paint = undefined;
  };
  const foldArrived = (): Timeline => {
    dropPaint();
    const events = arrived;
    arrived = [];
    return events.length === 0 ? stream.timeline : foldSessionEvents(stream.timeline, events);
  };

  const stopLoop = startResumableStream<ParsedSessionEvent>({
    open: deps.open,
    onConnect: () => {
      show({ connection: { state: 'live' } });
    },
    onFrame: (frame) => {
      arrived.push(frame);
      paint ??= requestAnimationFrame(() => {
        show({ timeline: foldArrived() });
      });
      if (changesRecord(frame)) recordReads.request();
    },
    onDisconnect: (error) => {
      const timeline = foldArrived();
      const connection = connectionAfter(error, timeline);
      if (connection.state !== 'reconnecting') stopLoop();
      show({ timeline, connection });
    },
    onReplay: () => {
      show({ timeline: replayedTimeline(foldArrived()) });
    },
    onUnauthorized: deps.onUnauthorized,
    // The disconnect before it stopped the loop.
    onDisabled: () => undefined,
  });
  return () => {
    stopLoop();
    dropPaint();
    recordReads.stop();
  };
}
