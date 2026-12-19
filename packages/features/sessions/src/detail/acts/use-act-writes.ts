/** The routes a session's acts write, and what follows a write made from a dialog. */
import type { schemas } from '@tai42/api-client';
import { readAgain, useApi, useAppNavigate, type useOpenDialog } from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';

import { sessionDetailKey } from '../../keys';
import { readAgainAfterSessionWrite } from '../../session-reads';
import type { PendingActsControl } from '../state/use-pending-acts';
import type { ActRuns } from './use-act-runs';

/** A `turn` is the point before it; a fork without one takes the conversation as it stands. */
export type ActDialog =
  | { readonly kind: 'fork'; readonly turn?: number }
  | { readonly kind: 'move' }
  | { readonly kind: 'rewind'; readonly turn: number }
  | { readonly kind: 'close' };

/** Each write rejects with its refusal and, done, closes the dialog it was made from. */
export interface DialogWrites {
  readonly fork: (turn?: number) => Promise<void>;
  readonly move: (version: number) => Promise<void>;
  readonly rewind: (turn: number) => Promise<void>;
  readonly close: (force: boolean) => Promise<void>;
}

export interface ActWritesOptions {
  readonly sessionId: string;
  readonly send: PendingActsControl['send'];
  readonly dialogs: Pick<
    ReturnType<typeof useOpenDialog<ActDialog>>,
    'close' | 'failureOfDialogAct'
  >;
  readonly runs: Pick<ActRuns, 'begin' | 'refuse'>;
}

export interface ActWrites {
  readonly stop: () => Promise<unknown>;
  readonly close: (force: boolean) => Promise<void>;
  /** The writes of `dialog`. A refusal that lands once it has left is the header's. */
  readonly writesOf: (dialog: ActDialog) => DialogWrites;
}

export function useActWrites({ sessionId, send, dialogs, runs }: ActWritesOptions): ActWrites {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useAppNavigate();

  const close = async (force: boolean): Promise<void> => {
    await send({ act: 'close' }, () => api.closeSession(sessionId, force ? { force } : {}));
    void readAgainAfterSessionWrite(queryClient);
    // The session takes no more messages from here on, and its record says so.
    void readAgain(queryClient, sessionDetailKey(sessionId));
  };
  const fork = async (turn: number | undefined): Promise<schemas.Session> => {
    const forked = await api.forkSession(sessionId, turn === undefined ? {} : { turn });
    void readAgainAfterSessionWrite(queryClient);
    return forked;
  };

  const writesOf = (dialog: ActDialog): DialogWrites => {
    const refused = dialogs.failureOfDialogAct(dialog, (error: unknown) => {
      runs.refuse({ place: 'header', error });
    });
    /** `onStayed` runs where the person did not leave the dialog before the answer. */
    const write = async <Answer>(
      act: () => Promise<Answer>,
      onStayed?: (answer: Answer) => void,
    ): Promise<void> => {
      runs.begin();
      let answer: Answer;
      try {
        answer = await act();
      } catch (error) {
        refused(error);
        throw error;
      }
      if (dialogs.close(dialog)) onStayed?.(answer);
    };
    return {
      fork: (turn) =>
        write(
          () => fork(turn),
          ({ id }) => {
            navigate('sessions', { session: id });
          },
        ),
      move: (version) =>
        write(() =>
          send({ act: 'move', version }, () => api.moveSessionAgentVersion(sessionId, { version })),
        ),
      rewind: (turn) =>
        write(() => send({ act: 'rewind', turn }, () => api.rewindSession(sessionId, { turn }))),
      close: (force) => write(() => close(force)),
    };
  };

  return { stop: () => api.stopSession(sessionId), close, writesOf };
}
