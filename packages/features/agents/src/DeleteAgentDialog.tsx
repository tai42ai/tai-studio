/**
 * The agent's delete, behind a confirm. A template with open sessions is not deleted: the
 * server's refusal shows in the dialog. A delete that lands drops the template's reads and
 * hands back to the page.
 */
import { ConfirmDialog, useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { agentsListKey, agentTemplateKey, agentVersionsKey, myLimitsKey } from './keys';

export interface DeleteAgentDialogProps {
  readonly name: string;
  readonly onClose: () => void;
  /** Told each refusal, for the page's seat once the dialog is gone. */
  readonly onFailed: (error: unknown) => void;
  /** Called once the delete has landed. */
  readonly onDeleted: () => void;
}

export function DeleteAgentDialog({
  name,
  onClose,
  onFailed,
  onDeleted,
}: DeleteAgentDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.deleteAgent(name),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: agentTemplateKey(name) });
      queryClient.removeQueries({ queryKey: agentVersionsKey(name) });
      void queryClient.invalidateQueries({ queryKey: agentsListKey });
      void queryClient.invalidateQueries({ queryKey: myLimitsKey });
      onDeleted();
    },
    onError: onFailed,
  });
  return (
    <ConfirmDialog
      title={`Delete ${name}?`}
      confirmLabel="Delete agent"
      pendingLabel="Deleting"
      isPending={remove.isPending}
      failure={{ error: remove.error, scope: `Delete ${name}` }}
      onConfirm={() => {
        remove.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>Nobody can open a session from it afterwards.</p>
    </ConfirmDialog>
  );
}
