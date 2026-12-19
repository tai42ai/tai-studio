/**
 * The acts of one session: which its state and the caller's grant offer, the dialog each opens
 * and how each stands. One call serves the whole screen, its header, its timeline's rows and its
 * dialogs; the host keys it by the session. Without a record nothing is offered.
 */
import { type AgentTemplateVersion, apiRoutes, type schemas } from '@tai42/api-client';
import { useCanWrite, useOpenDialog } from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';

import { type SessionAct, stateRow } from '../state/state-table';
import type { PendingActs, PendingActsControl } from '../state/use-pending-acts';
import { type MoveOffer, moveOffer } from './move-offer';
import { type ActRefusal, type ActRuns, useActRuns } from './use-act-runs';
import { type ActDialog, type DialogWrites, useActWrites } from './use-act-writes';
import { type RowActs, useRowActs } from './use-row-acts';

export interface OpenActDialog {
  readonly dialog: ActDialog;
  /** The dialog's identity, for its render's `key`. */
  readonly key: number;
  readonly writes: DialogWrites;
  readonly onClose: () => void;
}

export interface SessionActs extends RowActs {
  readonly offers: (act: SessionAct) => boolean;
  readonly move: MoveOffer;
  readonly pending: PendingActs;
  readonly stopping: boolean;
  readonly stop: () => void;
  readonly ask: (dialog: ActDialog) => void;
  readonly open: OpenActDialog | null;
  /** The refusal the header shows: a stop's, or that of a write whose dialog has left. */
  readonly headerRefusal: ActRefusal | null;
  /** Run another write asked at a row, by the row's position; `rowActs` shows it. */
  readonly run: ActRuns['run'];
}

export interface SessionActsOptions {
  readonly sessionId: string;
  readonly session: schemas.Session | undefined;
  readonly versions: UseQueryResult<AgentTemplateVersion[]>;
  readonly pendingActs: PendingActsControl;
  /** How many times the history was read again from its start, as the timeline counts them. */
  readonly replays: number;
}

/** The acts the caller's grant reaches, whatever the session's state. */
function useGrantedActs(): Readonly<Record<SessionAct, boolean>> {
  return {
    stop: useCanWrite(apiRoutes.post_api_sessions_session_id_stop.path),
    fork: useCanWrite(apiRoutes.post_api_sessions_session_id_fork.path),
    move: useCanWrite(apiRoutes.post_api_sessions_session_id_agent_version.path),
    close: useCanWrite(apiRoutes.post_api_sessions_session_id_close.path),
    rewind: useCanWrite(apiRoutes.post_api_sessions_session_id_rewind.path),
  };
}

export function useSessionActs({
  sessionId,
  session,
  versions,
  pendingActs: { pending, send },
  replays,
}: SessionActsOptions): SessionActs {
  const granted = useGrantedActs();
  const dialogs = useOpenDialog<ActDialog>();
  const runs = useActRuns(replays);
  const writes = useActWrites({ sessionId, send, dialogs, runs });

  const offers = (act: SessionAct): boolean =>
    session !== undefined && granted[act] && stateRow(session.state).acts.includes(act);
  const rows = useRowActs({
    offers,
    pending,
    ask: dialogs.open,
    forceClose: () => writes.close(true),
    runs,
  });

  const { dialog, key } = dialogs;
  return {
    ...rows,
    offers,
    move:
      session !== undefined && offers('move') ? moveOffer(session, versions) : { state: 'absent' },
    pending,
    stopping: runs.running.includes('header'),
    stop: () => void runs.run('header', writes.stop),
    ask: dialogs.open,
    open:
      dialog === null
        ? null
        : {
            dialog,
            key,
            writes: writes.writesOf(dialog),
            onClose: () => {
              dialogs.close(dialog);
            },
          },
    headerRefusal: runs.refusal?.place === 'header' ? runs.refusal : null,
    run: runs.run,
  };
}
