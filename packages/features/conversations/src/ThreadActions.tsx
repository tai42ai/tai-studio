/**
 * The destructive per-thread actions on the transcript surface.
 *
 * - DELETE THREAD (every thread): forget this one thread — its transcript records
 *   and the agent's checkpoint memory of it — so a later message on the same address
 *   starts fresh. Uses the route the thread is open under; the `thread_id` rides the
 *   query value the client encodes once.
 * - ERASE PERSON (only a thread whose transcript names a person): the GDPR
 *   right-to-erasure action, with a WIDE blast radius — it erases the person ENTIRELY,
 *   forgetting their aggregated thread and checkpoint, their person row, and every
 *   address→person link, across EVERY route they ever wrote under. The person is the
 *   transcript's served `person_id`, read off the same cached pages the transcript pane
 *   shows; a transcript that reads 404 (every record pruned) names no one, so the action
 *   is not offered there — erasure stays reachable through its API door and the CLI.
 *
 * Both are guarded by a confirm with plainly truthful copy that runs its act itself, and
 * both leave the (now-forgotten) thread on success — the transcript it named no longer
 * exists — by navigating back to the route's thread list. A failure shows in its confirm
 * while that is open, and under the actions once it is not.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  Button,
  Card,
  useApi,
  useAppNavigate,
  useCanWrite,
  useOpenDialog,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { DeleteThreadDialog } from './DeleteThreadDialog';
import { ErasePersonDialog } from './ErasePersonDialog';
import { transcriptQueryOptions } from './Transcript';

type ActionDialog =
  { readonly kind: 'thread' } | { readonly kind: 'person'; readonly personId: string };

/** A failure of an act whose confirm was no longer open when it ended. */
interface ActionFailure {
  readonly error: unknown;
  readonly scope: 'delete thread' | 'erase person';
}

export function ThreadActions({
  route,
  threadId,
  q,
}: {
  readonly route: string;
  readonly threadId: string;
  /** The transcript filter the pane reads with, so this read shares its cache entry. */
  readonly q: string | undefined;
}): ReactNode {
  const api = useApi();
  const navigate = useAppNavigate();
  const queryClient = useQueryClient();

  const transcript = useInfiniteQuery(transcriptQueryOptions(api, route, threadId, q));
  const personId = transcript.data?.pages[0]?.person_id ?? null;

  // Both destructive actions ride templated DELETE doors — the thread delete on
  // `/api/conversations/{route_name}/thread`, the person erasure on
  // `/api/conversations/persons/{person_id}`. Each gates on its template path with
  // `DELETE`, which the projection lists when the caller's grant admits it (projection ⊆
  // gate; fail closed until ready+granted).
  const canDeleteThread = useCanWrite(
    apiRoutes.delete_api_conversations_route_name_thread.path,
    'DELETE',
  );
  const canErasePerson = useCanWrite(
    apiRoutes.delete_api_conversations_persons_person_id.path,
    'DELETE',
  );

  const dialogs = useOpenDialog<ActionDialog>();
  const { dialog } = dialogs;
  const [failure, setFailure] = useState<ActionFailure | null>(null);

  const open = (next: ActionDialog): void => {
    setFailure(null);
    dialogs.open(next);
  };

  // On success the thread this pane reads is gone: leave it for the route's list,
  // then let the invalidations refill that list without this thread.
  const leaveToList = (): void => {
    navigate('conversations', { route });
  };

  const threadDeleted = (which: ActionDialog): void => {
    dialogs.close(which);
    leaveToList();
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'threads', route] });
    void queryClient.invalidateQueries({
      queryKey: ['conversations', 'transcript', route, threadId],
    });
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'failed-messages'] });
  };

  const personErased = (which: ActionDialog): void => {
    dialogs.close(which);
    leaveToList();
    // A person spans routes: every thread listing and transcript may have changed,
    // so invalidate the whole thread/transcript space, not just this route's.
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'threads'] });
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'transcript'] });
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'failed-messages'] });
  };

  // A failure while its confirm is open shows there; once the confirm is gone, under the
  // actions.
  const failureAfterClose = (which: ActionDialog, scope: ActionFailure['scope']) =>
    dialogs.failureOfDialogAct(which, (error: unknown) => {
      setFailure({ error, scope });
    });

  // Erase-person is reachable only when the transcript names a person AND its door is
  // granted; the whole card holds nothing else, so it never renders empty.
  const showErasePerson = personId !== null && canErasePerson;
  if (!canDeleteThread && !showErasePerson) return null;

  return (
    <Card>
      <div className="tai-stack tai-stack-3">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 'var(--tai-space-3)',
          }}
        >
          {canDeleteThread ? (
            <Button
              variant="danger"
              aria-label={`Delete thread ${threadId}`}
              onClick={() => {
                open({ kind: 'thread' });
              }}
            >
              Delete thread
            </Button>
          ) : null}
          {showErasePerson ? (
            <Button
              variant="danger"
              aria-label={`Erase person ${personId}`}
              onClick={() => {
                open({ kind: 'person', personId });
              }}
            >
              Erase person (GDPR)
            </Button>
          ) : null}
        </div>
        {failure !== null ? <WriteFailure error={failure.error} scope={failure.scope} /> : null}
      </div>

      {dialog?.kind === 'thread' ? (
        <DeleteThreadDialog
          key={dialogs.key}
          route={route}
          threadId={threadId}
          onDeleted={() => {
            threadDeleted(dialog);
          }}
          onFailed={failureAfterClose(dialog, 'delete thread')}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}

      {dialog?.kind === 'person' ? (
        <ErasePersonDialog
          key={dialogs.key}
          personId={dialog.personId}
          onErased={() => {
            personErased(dialog);
          }}
          onFailed={failureAfterClose(dialog, 'erase person')}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </Card>
  );
}
