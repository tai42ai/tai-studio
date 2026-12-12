/**
 * The Conversations page's write line: the ending of a write whose own seat is gone. It lands
 * on the view the person is on when it lands; it shows under its control while that control
 * is on that view, on the page's line under the header where it is not; leaving the view or
 * starting the next write ends it.
 */
import { useLandedOn, WriteFailure } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** A thread of a route. */
export interface ThreadPlace {
  readonly route: string;
  readonly thread: string;
}

/** What the page shows: the landing, a route, or a route's thread. */
export interface PlaceView {
  readonly route: string | undefined;
  readonly thread: string | undefined;
}

/** The thread controls whose writes show their failure under themselves. */
export type WriteControl = 'actions' | 'send' | 'mode';

export interface WriteSeat {
  readonly place: ThreadPlace;
  readonly control: WriteControl;
}

/** A refused write: its control's seat, if it has one, and what failed. */
export interface WriteLine {
  readonly seat: WriteSeat | null;
  readonly scope: string;
  /** What failed, as the page's line names it. */
  readonly about: string;
  readonly error: unknown;
}

export interface WriteLineEnds {
  readonly line: WriteLine | null;
  /** A write started: the last ending is answered. */
  readonly started: () => void;
  readonly failed: (ending: WriteLine) => void;
}

/** The `onFailed` of a write with no seat of its own: its refusal is the page's line, `lineOf` naming it. */
export function failedOnPage<F>(
  line: WriteLineEnds,
  lineOf: (failure: F) => Omit<WriteLine, 'seat'>,
): (failure: F) => void {
  return (failure) => {
    line.failed({ seat: null, ...lineOf(failure) });
  };
}

const samePlaceView = (a: PlaceView, b: PlaceView): boolean =>
  a.route === b.route && a.thread === b.thread;

function onPlace(view: PlaceView, place: ThreadPlace): boolean {
  return view.route === place.route && view.thread === place.thread;
}

/** Whether `line` shows under `control` on `place`. */
export function shownUnder(
  line: WriteLine | null,
  place: ThreadPlace,
  control: WriteControl,
): boolean {
  return (
    line !== null &&
    line.seat !== null &&
    line.seat.control === control &&
    onPlace(place, line.seat.place)
  );
}

/** Whether `line` shows on the page's line of `view`: its control is not on that view. */
export function shownOnPage(line: WriteLine | null, view: PlaceView): boolean {
  return line !== null && (line.seat === null || !onPlace(view, line.seat.place));
}

/** The page's line under its header: a write's ending whose control is not on `view`. */
export function PageWriteLine({
  line,
  view,
}: {
  readonly line: WriteLine | null;
  readonly view: PlaceView;
}): ReactNode {
  if (line === null || !shownOnPage(line, view)) return null;
  return <WriteFailure error={line.error} scope={line.scope} about={line.about} />;
}

/** The page's write line over its view; pass a `view` memoized on its route and thread. */
export function useWriteLine(view: PlaceView): WriteLineEnds {
  const { on, land } = useLandedOn<PlaceView, WriteLine>(view, samePlaceView);
  return {
    line: on,
    started: () => {
      land(null);
    },
    failed: land,
  };
}
