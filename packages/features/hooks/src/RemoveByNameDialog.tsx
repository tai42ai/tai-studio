/**
 * The confirm of a removal by name. Owns the mutation: a confirm removes the row and, on
 * success, invalidates its list and closes; a refused removal keeps the dialog open with a
 * loud error. Mounted fresh per open, so no prior row's error leaks in.
 */
import { ConfirmWriteDialog, useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

/** What the dialog's host gives it, whichever row it removes. */
export interface RemoveDialogProps {
  readonly name: string;
  /** Told each refusal, for the host's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function RemoveByNameDialog({
  name,
  onFailed,
  onClose,
  scope,
  title,
  confirmLabel,
  pendingLabel,
  listKeyRoot,
  remove,
  children,
}: RemoveDialogProps & {
  /** The act, as its failure names it. */
  readonly scope: string;
  readonly title: string;
  readonly confirmLabel: string;
  readonly pendingLabel: string;
  /** The first part of the query keys the removed row's lists are read under. */
  readonly listKeyRoot: string;
  readonly remove: (api: ReturnType<typeof useApi>) => Promise<unknown>;
  readonly children: ReactNode;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => remove(api),
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === listKeyRoot });
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope, about: `${scope} ${name}` });
    },
  });

  return (
    <ConfirmWriteDialog
      title={title}
      confirmLabel={confirmLabel}
      pendingLabel={pendingLabel}
      write={mutation}
      scope={scope}
      onClose={onClose}
    >
      {children}
    </ConfirmWriteDialog>
  );
}
