/**
 * The thread delete's confirm. Where the thread's address goes to a session the delete
 * is that session's close: the plain delete's refused close — a turn running or waiting,
 * or open work, its `409` coded `close_refused` — becomes the confirm's line, verbatim,
 * over "Close with force", which deletes with `force`. A confirm opened on a refused close
 * already answered starts at that line. Any other failure shows in the confirm while it is
 * open. Every failure, a refused close among them, reaches its host through `onFailed`, which
 * shows it once the confirm is gone.
 */
import { type ApiError, isCloseRefusal } from '@tai42/api-client';
import { ConfirmWriteDialog, errorMessage, useApi } from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

const DELETE_LINE =
  'Delete this thread? This forgets its transcript on every route it spans. Where a route targets an agent, the thread’s current session there is closed. Other sessions are not touched, and any other memory of the conversation may stay. It cannot be undone.';

/** The plain delete's refused close, which the confirm turns into the forced close. */
function refusedForForce(error: unknown, force: boolean | undefined): error is ApiError {
  return force === false && isCloseRefusal(error);
}

export function DeleteThreadDialog({
  route,
  threadId,
  refusal = null,
  onDeleted,
  onFailed,
  onClose,
}: {
  readonly route: string;
  readonly threadId: string;
  /** The plain delete's refused-close text where it has already been answered. */
  readonly refusal?: string | null;
  readonly onDeleted: () => void;
  /** Every failure of the delete; the host shows it only once the confirm is gone. */
  readonly onFailed: (error: unknown) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const [forceLine, setForceLine] = useState<string | null>(refusal);
  const deleteThread = useMutation({
    mutationFn: (force: boolean) => api.deleteConversationThread(route, threadId, { force }),
    onError: (error, force) => {
      if (refusedForForce(error, force)) setForceLine(error.message);
      onFailed(error);
    },
    onSuccess: onDeleted,
  });
  const failed =
    deleteThread.isError && !refusedForForce(deleteThread.error, deleteThread.variables);
  return (
    <ConfirmWriteDialog
      title="Delete thread"
      confirmLabel={forceLine === null ? 'Delete thread' : 'Close with force'}
      pendingLabel={forceLine === null ? 'Deleting' : 'Closing'}
      write={{
        ...deleteThread,
        error: failed ? errorMessage(deleteThread.error) : null,
        mutate: () => {
          deleteThread.mutate(forceLine !== null);
        },
      }}
      scope="delete thread"
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>{forceLine ?? DELETE_LINE}</p>
    </ConfirmWriteDialog>
  );
}
