/**
 * The acts asked at the timeline's rows: the controls a row draws and how the act asked at it
 * stands. The timeline redraws every row over a new object, so each stays one until it changes.
 */
import { useLatest } from '@tai42/studio-sdk';
import { useMemo } from 'react';

import type { SessionAct } from '../state/state-table';
import type { PendingActs } from '../state/use-pending-acts';
import type { RowAct, RowControls } from '../timeline';
import type { ActRuns } from './use-act-runs';
import type { ActDialog } from './use-act-writes';

export interface RowActsOptions {
  readonly offers: (act: SessionAct) => boolean;
  readonly pending: PendingActs;
  /** One function always. */
  readonly ask: (dialog: ActDialog) => void;
  readonly forceClose: () => Promise<void>;
  readonly runs: Pick<ActRuns, 'running' | 'refusal' | 'run'>;
}

export interface RowActs {
  readonly rowControls: RowControls;
  /** By the row's position. */
  readonly rowActs: ReadonlyMap<number, RowAct>;
}

export function useRowActs({
  offers,
  pending,
  ask,
  forceClose,
  runs: { running, refusal, run },
}: RowActsOptions): RowActs {
  // Read through a ref: the close is a new function at every event of the timeline.
  const forceCloseRef = useLatest(forceClose);

  const forks = offers('fork');
  const rewinds = offers('rewind');
  const closes = offers('close');
  const rewindPending = pending.rewind !== undefined;
  const closePending = pending.close !== undefined;
  const rowControls = useMemo(
    (): RowControls => ({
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
    [ask, run, forceCloseRef, forks, rewinds, closes, rewindPending, closePending],
  );

  const rowActs = useMemo(() => {
    const states = new Map<number, RowAct>();
    if (refusal !== null && refusal.place !== 'header') {
      states.set(refusal.place, { state: 'refused', error: refusal.error });
    }
    for (const place of running) if (place !== 'header') states.set(place, { state: 'pending' });
    return states;
  }, [running, refusal]);

  return { rowControls, rowActs };
}
