/**
 * The agent's delete, behind a confirm. A template with open sessions is not deleted: the
 * server's refusal shows in the dialog. A delete that lands returns to the explorer.
 */
import { ConfirmDialog, useApi, useAppNavigate } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { agentsListKey, agentTemplateKey, agentVersionsKey, myLimitsKey } from './keys';

export interface DeleteAgentDialogProps {
  readonly name: string;
  readonly onClose: () => void;
}

export function DeleteAgentDialog({ name, onClose }: DeleteAgentDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useAppNavigate();
  const remove = useMutation({
    mutationFn: () => api.deleteAgent(name),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: agentTemplateKey(name) });
      queryClient.removeQueries({ queryKey: agentVersionsKey(name) });
      void queryClient.invalidateQueries({ queryKey: agentsListKey });
      void queryClient.invalidateQueries({ queryKey: myLimitsKey });
      navigate('agents', {}, { replace: true });
    },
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
      <p style={{ margin: 0 }}>
        The agent leaves your list; its version history is kept. An agent with open sessions is not
        deleted.
      </p>
    </ConfirmDialog>
  );
}
