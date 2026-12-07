/**
 * The thread delete's confirm. Where the thread's address goes to a session the delete
 * is that session's close: the plain delete's `409` — a turn running or waiting, or
 * open work — becomes the confirm's line, verbatim, over "Close with force", which
 * deletes with `force`. A confirm opened on a `409` already answered starts at that line.
 */
import { ApiError } from '@tai42/api-client';
import { ConfirmDialog, errorMessage, useApi } from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

const DELETE_LINE =
  'Delete this thread? This forgets its transcript and the agent’s memory of the conversation, so a later message on the same address starts fresh. It cannot be undone.';

/** A plain delete's refusal the forced close may pass: its `409`. */
export function isCloseRefusal(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 409;
}

/** The plain delete's `409`, which the confirm turns into the forced close. */
function refusedForForce(error: unknown, force: boolean | undefined): error is ApiError {
  return force === false && isCloseRefusal(error);
}

export function DeleteThreadDialog({
  route,
  threadId,
  refusal = null,
  onDeleted,
  onClose,
}: {
  readonly route: string;
  readonly threadId: string;
  /** The plain delete's `409` text where it has already been answered. */
  readonly refusal?: string | null;
  readonly onDeleted: () => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const [forceLine, setForceLine] = useState<string | null>(refusal);
  const deleteThread = useMutation({
    mutationFn: (force: boolean) => api.deleteConversationThread(route, threadId, force),
    onError: (error, force) => {
      if (refusedForForce(error, force)) setForceLine(error.message);
    },
    onSuccess: onDeleted,
  });
  const failed =
    deleteThread.isError && !refusedForForce(deleteThread.error, deleteThread.variables);
  return (
    <ConfirmDialog
      title="Delete thread"
      confirmLabel={forceLine === null ? 'Delete thread' : 'Close with force'}
      pendingLabel={forceLine === null ? 'Deleting' : 'Closing'}
      isPending={deleteThread.isPending}
      failure={{ error: failed ? errorMessage(deleteThread.error) : null, scope: 'delete thread' }}
      onConfirm={() => {
        deleteThread.mutate(forceLine !== null);
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>{forceLine ?? DELETE_LINE}</p>
    </ConfirmDialog>
  );
}
