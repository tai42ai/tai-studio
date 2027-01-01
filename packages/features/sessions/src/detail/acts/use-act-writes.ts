/** The routes a session's acts write, and what follows a write made from a dialog. */
import type { schemas } from '@tai42/api-client';
import {
  readAgain,
  sessionSearch,
  useApi,
  useAppNavigate,
  type useOpenDialog,
  useToldOnceGone,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';

import { sessionDetailKey } from '../../keys';
import { readAgainAfterSessionWrite } from '../../session-reads';
import type { SessionAct } from '../state/state-table';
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
  readonly lineEnds: WriteLineEnds;
}

export interface ActWrites {
  readonly stop: () => Promise<unknown>;
  readonly close: (force: boolean) => Promise<void>;
  /** The writes of `dialog`. A refusal that lands once it has left is the header's. */
  readonly writesOf: (dialog: ActDialog) => DialogWrites;
}

/**
 * Make an act's write: the page's line ends as it starts, and its refusal is that line once the
 * session's screen is gone.
 */
function useLineToldWrite(sessionId: string, { opened, failed }: WriteLineEnds) {
  const tellOnceGone = useToldOnceGone(failed);
  /** `to` is the point the act names, as its refusal says it after the session. */
  return async <Answer>(
    act: SessionAct,
    write: () => Promise<Answer>,
    to = '',
  ): Promise<Answer> => {
    opened();
    try {
      return await write();
    } catch (error) {
      const scope = `${act} session`;
      tellOnceGone({ error, scope, about: `${scope} ${sessionId}${to}` });
      throw error;
    }
  };
}

export function useActWrites({
  sessionId,
  send,
  dialogs,
  runs,
  lineEnds,
}: ActWritesOptions): ActWrites {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useAppNavigate();

  const sent = useLineToldWrite(sessionId, lineEnds);

  const close = async (force: boolean): Promise<void> => {
    await sent('close', () =>
      send({ act: 'close' }, () => api.closeSession(sessionId, force ? { force } : {})),
    );
    void readAgainAfterSessionWrite(queryClient);
    // The session takes no more messages from here on, and its record says so.
    void readAgain(queryClient, sessionDetailKey(sessionId));
  };
  const fork = async (turn: number | undefined): Promise<schemas.Session> => {
    const forked = await sent('fork', () =>
      api.forkSession(sessionId, turn === undefined ? {} : { turn }),
    );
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
            navigate('agents', sessionSearch(id));
          },
        ),
      move: (version) =>
        write(() =>
          sent(
            'move',
            () =>
              send({ act: 'move', version }, () =>
                api.moveSessionAgentVersion(sessionId, { version }),
              ),
            ` to version ${String(version)}`,
          ),
        ),
      rewind: (turn) =>
        write(() =>
          sent(
            'rewind',
            () => send({ act: 'rewind', turn }, () => api.rewindSession(sessionId, { turn })),
            ` to turn ${String(turn)}`,
          ),
        ),
      close: (force) => write(() => close(force)),
    };
  };

  return { stop: () => sent('stop', () => api.stopSession(sessionId)), close, writesOf };
}
