/**
 * The revoke confirmation dialog: deletes a key after the user confirms,
 * immediately stopping it from authenticating.
 */
import { ConfirmDialog, useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { tokensPayloadKey } from './keys';

export function RevokeKeyDialog({
  userId,
  onFailed,
  onClose,
}: {
  readonly userId: string;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => api.revokeApiKey(userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tokensPayloadKey });
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope: 'revoke API key', about: `revoke the API key of ${userId}` });
    },
  });
  return (
    <ConfirmDialog
      title="Revoke API key"
      confirmLabel="Revoke"
      pendingLabel="Revoking"
      isPending={mutation.isPending}
      failure={{ error: mutation.error, scope: 'revoke API key' }}
      onConfirm={() => {
        mutation.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Revoke the key for <strong>{userId}</strong>? This immediately stops it authenticating.
      </p>
    </ConfirmDialog>
  );
}
