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
 * Finish a flow: make its pending act, then hand the answer to `onFinished`; with
 * none, hand it on at once. A share that fails is handed to `onShareFailed` with the
 * connection and its rejected value, whatever became of the caller. `pending` is whether the act is still
 * running and `error` its last refusal, while the caller is mounted.
 */
export function useFinishFlow(
  onFinished: (answer: FlowAnswer) => void,
  onShareFailed: (failure: ConnectionActFailure) => void,
) {
  const api = useApi();
  const queryClient = useQueryClient();
  const share = useMutation({
    mutationFn: (answer: FlowAnswer) => api.shareConnection(answer.connectionId),
    onSuccess: (_record, answer) => {
      refreshConnection(queryClient, answer.connectionId);
      onFinished(answer);
    },
    onError: (error, answer) => {
      onShareFailed({ id: answer.connectionId, error });
    },
  });
  const { mutate } = share;
  const finish = useCallback(
    (answer: FlowAnswer, pendingAct: PendingAct | null) => {
      if (pendingAct?.kind === 'share') mutate(answer);
      else onFinished(answer);
    },
    [mutate, onFinished],
  );
  return { finish, pending: share.isPending, error: share.error };
}
