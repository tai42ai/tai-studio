/**
 * The confirm of a publication's delete; a refused one keeps it open with the server's text. A
 * landed one drops the publication's own reads and reads again what it changes.
 */
import {
  ConfirmDialog,
  publicationKey,
  readAgainAfterPublicationWrite,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export interface DeletePublicationDialogProps {
  readonly name: string;
  /** Called once the delete landed, before the dialog closes. */
  readonly onDeleted?: () => void;
  /** Told each refusal, for the host's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function DeletePublicationDialog({
  name,
  onDeleted,
  onFailed,
  onClose,
}: DeletePublicationDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const scope = 'delete publication';
  const remove = useMutation({
    mutationFn: () => api.deletePublication(name),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: publicationKey(name) });
      void readAgainAfterPublicationWrite(queryClient, name);
      onDeleted?.();
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope, about: `${scope} ${name}` });
    },
  });
  return (
    <ConfirmDialog
      title={`Delete ${name}?`}
      confirmLabel="Delete publication"
      pendingLabel="Deleting"
      cancelLabel="Keep it"
      isPending={remove.isPending}
      failure={{ error: remove.error, scope }}
      onConfirm={() => {
        remove.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Its address stops answering; its versions and files are removed, and an app&apos;s sandboxes
        with them.
      </p>
    </ConfirmDialog>
  );
}
