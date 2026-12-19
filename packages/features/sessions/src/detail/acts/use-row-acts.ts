/**
 * The acts asked at the timeline's rows: the controls a row draws and how the act asked at it
 * stands. The timeline redraws every row over a new object, so each stays one until it changes.
 */
import { useMemo, useRef } from 'react';

import type { SessionAct } from '../state/state-table';
import type { PendingActs } from '../state/use-pending-acts';
import type { ActRuns } from './use-act-runs';
import type { ActDialog } from './use-act-writes';

/** An act absent from here is not offered at the rows. */
export interface RowActControls {
  readonly forkFrom?: (turn: number) => void;
  readonly rewindTo?: (turn: number) => void;
  readonly rewindPending: boolean;
  /** Close by force, asked at the row at `position`. */
  readonly forceClose?: (position: number) => void;
  readonly closePending: boolean;
}

/** How the act asked at a row stands. */
export type RowActState =
  { readonly state: 'pending' } | { readonly state: 'refused'; readonly error: unknown };

export interface RowActsOptions {
  readonly offers: (act: SessionAct) => boolean;
  readonly pending: PendingActs;
  /** One function always. */
  readonly ask: (dialog: ActDialog) => void;
  readonly forceClose: () => Promise<void>;
  readonly runs: Pick<ActRuns, 'running' | 'refusal' | 'run'>;
}

export interface RowActs {
  readonly rowControls: RowActControls;
  /** By the row's position. */
  readonly rowActs: ReadonlyMap<number, RowActState>;
}

export function useRowActs({
  offers,
  pending,
  ask,
  forceClose,
  runs: { running, refusal, run },
}: RowActsOptions): RowActs {
  // Read through a ref: the close is a new function at every event of the timeline.
  const forceCloseRef = useRef(forceClose);
  forceCloseRef.current = forceClose;

  const forks = offers('fork');
  const rewinds = offers('rewind');
  const closes = offers('close');
  const rewindPending = pending.rewind !== undefined;
  const closePending = pending.close !== undefined;
  const rowControls = useMemo(
    (): RowActControls => ({
      rewindPending,
      closePending,
      ...(forks && {
        forkFrom: (turn) => {
          ask({ kind: 'fork', turn });
        },
      }),
      ...(rewinds && {
        rewindTo: (turn) => {
          ask({ kind: 'rewind', turn });
        },
      }),
      ...(closes && {
        forceClose: (position) => void run(position, () => forceCloseRef.current()),
      }),
    }),
    [ask, run, forks, rewinds, closes, rewindPending, closePending],
  );

  const rowActs = useMemo(() => {
    const states = new Map<number, RowActState>();
    if (refusal !== null && refusal.place !== 'header') {
      states.set(refusal.place, { state: 'refused', error: refusal.error });
    }
    for (const place of running) if (place !== 'header') states.set(place, { state: 'pending' });
    return states;
  }, [running, refusal]);

  return { rowControls, rowActs };
}
