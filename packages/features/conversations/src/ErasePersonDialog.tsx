/**
 * The person erasure's confirm. It runs the erasure itself and shows its pending state
 * and its failure while it is open; how the erasure ended reaches its host whatever
 * became of the confirm.
 */
import { ConfirmDialog, errorMessage, useApi } from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export function ErasePersonDialog({
  personId,
  onErased,
  onFailed,
  onClose,
}: {
  readonly personId: string;
  readonly onErased: () => void;
  readonly onFailed: (error: unknown) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const erasePerson = useMutation({
    mutationFn: () => api.deleteConversationPerson(personId),
    onSuccess: onErased,
    onError: (error) => {
      onFailed(error);
    },
  });
  return (
    <ConfirmDialog
      title="Erase person"
      confirmLabel="Erase person"
      pendingLabel="Erasing"
      isPending={erasePerson.isPending}
      failure={{
        error: erasePerson.isError ? errorMessage(erasePerson.error) : null,
        scope: 'erase person',
      }}
      onConfirm={() => {
        erasePerson.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Erase this person entirely? This is a GDPR right-to-erasure action. It forgets the
        person&rsquo;s aggregated conversation and the agent&rsquo;s memory of it, deletes their
        person record, and removes every channel address linked to them &mdash; across{' '}
        <strong>every route</strong> they have ever written under. It cannot be undone.
      </p>
    </ConfirmDialog>
  );
}
