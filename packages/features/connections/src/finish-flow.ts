/**
 * What a flow still has to do once its connection is made — the share where Install
 * and connect's "Everyone" was chosen — and the one act that does it. The dialog calls
 * it when its sign-in completes in the popup; the Connections page calls it when a
 * blocked popup's redirect returns with the act the redirect stash carried.
 */
import { useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { FlowAnswer } from './connect-outcome';
import { CONNECTIONS_KEY } from './keys';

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
 * none, hand it on at once. A failed share leaves `shareError` for the caller to show.
 */
export function useFinishFlow(onFinished: (answer: FlowAnswer) => void) {
  const api = useApi();
  const queryClient = useQueryClient();
  const share = useMutation({
    mutationFn: (answer: FlowAnswer) => api.shareConnection(answer.connectionId),
    onSuccess: (_record, answer) => {
      void queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      onFinished(answer);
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
  return { finish, shareError: share.isError ? share.error : null };
}
