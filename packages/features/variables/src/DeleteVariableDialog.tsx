/** The confirm of a variable's delete; a refused one keeps it open with the server's text. */
import {
  ConfirmWriteDialog,
  readAgain,
  useApi,
  variablesKey,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const SCOPE = 'delete variable';

export interface DeleteVariableDialogProps {
  readonly name: string;
  /** Told each refusal, for the host's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function DeleteVariableDialog({
  name,
  onFailed,
  onClose,
}: DeleteVariableDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => api.deleteVariable(name),
    onSuccess: () => {
      void readAgain(queryClient, variablesKey);
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope: SCOPE, about: `${SCOPE} ${name}` });
    },
  });
  return (
    <ConfirmWriteDialog
      title={`Delete ${name}`}
      confirmLabel="Delete"
      pendingLabel="Deleting"
      onClose={onClose}
      write={mutation}
      scope={SCOPE}
    >
      <p style={{ margin: 0 }}>{`Code tools that read ${name} fail at their next call.`}</p>
    </ConfirmWriteDialog>
  );
}
