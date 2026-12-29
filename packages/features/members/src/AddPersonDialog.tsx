/**
 * The Members page's "Add a person": the create dialog over a `human`, with its roles read. A
 * landed create closes the dialog and reads the directory again; a completion it owes is
 * handed back with the server's text and that read.
 */
import {
  CreatePrincipalDialog,
  type OwedEnd,
  readAgainAfterPrincipalCreated,
  rolesQuery,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export function AddPersonDialog({
  onOwed,
  onFailed,
  onClose,
}: {
  readonly onOwed: OwedEnd;
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const roles = useQuery(rolesQuery(api));
  return (
    <CreatePrincipalDialog
      title="Add a person"
      description="A person added here has a principal and a role before any sign-in: how they sign in is their accounts provider's; their API keys are minted on the API keys tab."
      kind="human"
      roles={roles}
      onCreated={(principal) => {
        onClose();
        void readAgainAfterPrincipalCreated(queryClient, principal);
      }}
      onOwed={(text) => {
        onClose();
        onOwed(text, readAgainAfterPrincipalCreated(queryClient, { kind: 'human' }));
      }}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}
