/**
 * The confirm that deletes one thing of the page, holding the delete write and its failure
 * while it is open; every refusal is told to `onFailed`, for the host's seat once the confirm
 * is gone. A delete that went through closes it and reads the thing's list again.
 */
import type { ApiClient } from '@tai42/api-client';
import { ConfirmWriteDialog, errorMessage, useApi } from '@tai42/studio-sdk';
import { type QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

/** How a delete's confirm leaves, and where its refusals go. */
export interface DeleteDialogEnds {
  readonly onClose: () => void;
  readonly onFailed: (error: unknown) => void;
}

export function DeleteDialog({
  noun,
  remove,
  listKey,
  children,
  onClose,
  onFailed,
}: DeleteDialogEnds & {
  /** What is deleted, as the confirm names it. */
  readonly noun: string;
  readonly remove: (api: ApiClient) => Promise<unknown>;
  readonly listKey: QueryKey;
  /** What the delete loses. */
  readonly children: ReactNode;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const deletion = useMutation({
    mutationFn: () => remove(api),
    onSuccess: () => {
      onClose();
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
    onError: (error) => {
      onFailed(error);
    },
  });
  const act = `Delete ${noun}`;
  return (
    <ConfirmWriteDialog
      title={act}
      confirmLabel={act}
      pendingLabel="Deleting"
      write={{
        ...deletion,
        error: deletion.isError ? errorMessage(deletion.error) : null,
      }}
      scope={`delete ${noun}`}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>{children}</p>
    </ConfirmWriteDialog>
  );
}
