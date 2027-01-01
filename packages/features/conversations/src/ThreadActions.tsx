/**
 * The destructive per-thread actions on the transcript surface.
 *
 * - DELETE THREAD (every thread): forget this one thread's transcript on every route it
 *   spans, closing its current session on a route that targets an agent. Uses the route
 *   the thread is open under; the `thread_id` rides the query value the client encodes once.
 *   No read says whose session the thread has, so a delete over another person's session is
 *   offered and the server refuses it.
 * - ERASE PERSON (only a thread whose transcript names a person): the GDPR
 *   right-to-erasure action, with a WIDE blast radius — it erases the person ENTIRELY,
 *   forgetting their aggregated thread, their person row, and every address→person link,
 *   across EVERY route they ever wrote under. The person is the
 *   transcript's served `person_id`, read off the same cached pages the transcript pane
 *   shows; a transcript that reads 404 (every record pruned) names no one, so the action
 *   is not offered there — erasure stays reachable through its API door and the CLI.
 *
 * Both are guarded by a confirm with plainly truthful copy that runs its act itself; the
 * acts' ends are the page's, so an act that ends after the person left this thread still
 * lands. A failure shows in its confirm while that is open; under the actions while the
 * person is on this thread; on the page's line once they are not.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  Button,
  Card,
  heldDialog,
  useApi,
  useCanWrite,
  useOpenDialog,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { DeleteThreadDialog } from './DeleteThreadDialog';
import { ErasePersonDialog } from './ErasePersonDialog';
import type { ThreadActEnds, ThreadActFailure } from './thread-act-ends';
import { transcriptQueryOptions } from './Transcript';
import { shownUnder } from './write-line';

type ActionDialog =
  { readonly kind: 'thread' } | { readonly kind: 'person'; readonly personId: string };

export function ThreadActions({
  route,
  threadId,
  q,
  ends,
}: {
  readonly route: string;
  readonly threadId: string;
  /** The transcript filter the pane reads with, so this read shares its cache entry. */
  readonly q: string | undefined;
  /** The page's ends of the acts, which outlive this pane. */
  readonly ends: ThreadActEnds;
}): ReactNode {
  const api = useApi();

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
  const held = heldDialog(dialogs, ends.failed);
  const at = { route, thread: threadId };
  const failure = shownUnder(ends.line, at, 'actions') ? ends.line : null;

  const open = (next: ActionDialog): void => {
    ends.opened();
    dialogs.open(next);
  };

  // A failure while its confirm is open shows there; once the confirm is gone, it is the
  // page's, which places it.
  const failureAfterClose = (scope: ThreadActFailure['scope'], about: string) => (error: unknown) =>
    held?.onFailed({ at, scope, about, error });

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

      {held?.dialog.kind === 'thread' ? (
        <DeleteThreadDialog
          key={held.key}
          route={route}
          threadId={threadId}
          onDeleted={() => {
            held.onClose();
            ends.deleted(at);
          }}
          onFailed={failureAfterClose('delete thread', `delete thread ${threadId}`)}
          onClose={held.onClose}
        />
      ) : null}

      {held?.dialog.kind === 'person' ? (
        <ErasePersonDialog
          key={held.key}
          personId={held.dialog.personId}
          onErased={() => {
            held.onClose();
            ends.erased(at);
          }}
          onFailed={failureAfterClose('erase person', `erase person ${held.dialog.personId}`)}
          onClose={held.onClose}
        />
      ) : null}
    </Card>
  );
}
