/**
 * The delete confirm for a registered hook. Owns the unregister mutation: a confirm
 * calls `api.unregisterHook` and, on success, invalidates the hooks list and closes;
 * a rejected removal keeps the dialog open with a loud error.
 */
import { ConfirmDialog, useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { HOOKS_KEY_ROOT } from './keys';

const SCOPE = 'delete hook';

export interface DeleteHookDialogProps {
  readonly name: string;
  /** Told each refusal, for the host's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function DeleteHookDialog({ name, onFailed, onClose }: DeleteHookDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => api.unregisterHook(name),
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === HOOKS_KEY_ROOT });
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope: SCOPE, about: `${SCOPE} ${name}` });
    },
  });

  return (
    <ConfirmDialog
      title="Delete hook"
      confirmLabel="Delete hook"
      pendingLabel="Deleting"
      onConfirm={() => {
        mutation.mutate();
      }}
      onClose={onClose}
      isPending={mutation.isPending}
      failure={{ error: mutation.isError ? mutation.error : null, scope: SCOPE }}
    >
      <p style={{ margin: 0 }}>Unregister the hook &ldquo;{name}&rdquo;? This cannot be undone.</p>
    </ConfirmDialog>
  );
}
