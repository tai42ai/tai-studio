/**
 * The acts offered at the rows. The host writes each act and says how it stands; a member is
 * absent while the session's state does not take its act.
 */
export interface RowControls {
  /** Ask to fork the session from before `turn`. */
  readonly forkFrom?: (turn: number) => void;
  /** Ask to rewind the session to before `turn`. */
  readonly rewindTo?: (turn: number) => void;
  /** A rewind's outcome is awaited: no other is offered. */
  readonly rewindPending: boolean;
  /** Close the session by force, asked at the row at `position`. */
  readonly forceClose?: (position: number) => void;
  /** A close's outcome is awaited: no other is offered. */
  readonly closePending: boolean;
  /** Save the workspace's file at `path`, asked at the row at `position`. */
  readonly download?: (position: number, path: string) => void;
}

/** How the act asked at a row stands: its request in flight, or refused. */
export type RowAct =
  { readonly state: 'pending' } | { readonly state: 'refused'; readonly error: unknown };
