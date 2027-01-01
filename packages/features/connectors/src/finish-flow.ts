/**
 * What a flow still has to do once its connection is made — the share where Install
 * and connect's "Everyone" was chosen — and the one act that does it, whether the
 * sign-in completed in its popup or on a redirect's return.
 */
import { useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { FlowAnswer } from './connect-outcome';
import { refreshConnection } from './refresh-connection';
import type { ConnectionActFailure } from './use-connection-acts';

/** The act a flow owes after its connection is made. */
export interface PendingAct {
  readonly kind: 'share';
}

/** Whether `value` is a {@link PendingAct}, read back from storage. */
export function isPendingAct(value: unknown): value is PendingAct {
  return (
    typeof value === 'object' && value !== null && (value as { kind?: unknown }).kind === 'share'
  );
}

/**
 * Finish a flow made on `connectorId`: make its pending act, then hand the answer and the
 * connector to `onFinished`; with none, hand them on at once. A share that fails is handed
 * to `onShareFailed` with the connection and its rejected value, whatever became of the
 * caller. While the caller is mounted, `pending` is whether the act is still running, `error`
 * its last refusal, and `owed` makes the act again on the connection already made, `null` where
 * none is running or was refused. `C` is the connector as the finisher knows it: a dialog's,
 * always named; a redirected sign-in's, `null` where no page of the Studio awaited it.
 */
export function useFinishFlow<C>(
  onFinished: (answer: FlowAnswer, connectorId: C) => void,
  onShareFailed: (failure: ConnectionActFailure) => void,
) {
  const api = useApi();
  const queryClient = useQueryClient();
  const share = useMutation({
    mutationFn: (made: { readonly answer: FlowAnswer; readonly connectorId: C }) =>
      api.shareConnection(made.answer.connectionId),
    onSuccess: (_record, { answer, connectorId }) => {
      refreshConnection(queryClient, answer.connectionId);
      onFinished(answer, connectorId);
    },
    onError: (error, { answer }) => {
      onShareFailed({ id: answer.connectionId, error });
    },
  });
  const { mutate, variables } = share;
  const finish = useCallback(
    (answer: FlowAnswer, connectorId: C, pendingAct: PendingAct | null) => {
      if (pendingAct?.kind === 'share') mutate({ answer, connectorId });
      else onFinished(answer, connectorId);
    },
    [mutate, onFinished],
  );
  const owed =
    (share.isPending || share.isError) && variables !== undefined
      ? () => {
          mutate(variables);
        }
      : null;
  return { finish, owed, pending: share.isPending, error: share.error };
}
