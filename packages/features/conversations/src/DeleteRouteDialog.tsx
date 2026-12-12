/**
 * The route delete's confirm: deleting a route drops its routing row and reclaims the
 * thread indexes it owned, so it asks first and shows a refusal in the dialog; every
 * refusal is told to `onFailed`, for the host's seat once the dialog is gone.
 */
import { ConfirmDialog, errorMessage, useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { conversationRoutesKey } from './keys';

export function DeleteRouteDialog({
  routeName,
  onClose,
  onFailed,
}: {
  readonly routeName: string;
  readonly onClose: () => void;
  readonly onFailed: (error: unknown) => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const deleteMutation = useMutation({
    mutationFn: () => api.deleteConversationRoute(routeName),
    onSuccess: () => {
      onClose();
      void queryClient.invalidateQueries({ queryKey: conversationRoutesKey });
    },
    onError: (error) => {
      onFailed(error);
    },
  });
  return (
    <ConfirmDialog
      title="Delete route"
      confirmLabel="Delete route"
      pendingLabel="Deleting"
      isPending={deleteMutation.isPending}
      failure={{
        error: deleteMutation.isError ? errorMessage(deleteMutation.error) : null,
        scope: 'delete route',
      }}
      onConfirm={() => {
        deleteMutation.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Delete the route <strong>{routeName}</strong>? This drops the routing row and forgets the
        threads it owned. It cannot be undone.
      </p>
    </ConfirmDialog>
  );
}
