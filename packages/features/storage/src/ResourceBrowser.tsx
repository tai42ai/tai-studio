/** The Storage list: the ids of the {@link StoredList} explored through
 * {@link ResourceExplorer} (each stored file with its visibility), the `?q=` filter
 * commit, and each folder's acts: its publish and its delete. */
import {
  Card,
  errorMessage,
  ErrorState,
  type RouteSearch,
  Skeleton,
  useAppNavigate,
  useLeaveWhereStillOn,
  useOpenDialog,
  useRegisterRefreshableRead,
  useSearchCommit,
  useSearchDraft,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { type ReactNode, useCallback, useRef, useState } from 'react';

import { liesUnder } from './folders';
import { PublishStoredDialog } from './PublishStored';
import { ResourceExplorer } from './resource-views';
import { DeleteDirDialog } from './storage-dialogs';
import { SEARCH_LABEL } from './storage-view';
import type { StorageDoor } from './use-storage-doors';
import type { StoredList } from './use-stored-list';

export function ResourceBrowser({
  list,
  deleteDoor,
  canPublish,
  canUpload,
  selected,
  committedQuery,
  lineEnds,
}: {
  readonly list: StoredList;
  /** The door a folder's delete goes through; `null` where none is offered. */
  readonly deleteDoor: StorageDoor | null;
  /** Whether a folder's Publish… is offered. */
  readonly canPublish: boolean;
  /** Whether the page offers Upload. */
  readonly canUpload: boolean;
  readonly selected: string | undefined;
  /** The committed `?q=` value from the URL (`''` when the param is absent). */
  readonly committedQuery: string;
  /** The page's line of a refusal that lands once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const navigate = useAppNavigate();
  const { read, ids, fileRows } = list;
  useRegisterRefreshableRead(read);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const deleting = useOpenDialog<{ readonly dir: string }>();
  const { dialog: deleteDialog } = deleting;
  const publishing = useOpenDialog<{ readonly dir: string }>();
  const { dialog: publishDialog } = publishing;
  const leaveDeletedDir = useLeaveWhereStillOn(
    selected ?? null,
    () => {
      navigate('storage');
    },
    liesUnder,
  );

  // The live filter draft; a filter arriving from the URL (deep-link, browser
  // back/forward) re-seeds it, so the box never states a filter the list is not showing.
  const [query, setQuery] = useSearchDraft(committedQuery);

  const containerRef = useRef<HTMLDivElement>(null);
  const buildSearch = useCallback(
    (q: string | undefined): RouteSearch<'storage'> => ({ id: selected, q }),
    [selected],
  );
  useSearchCommit({
    token: 'storage',
    containerRef,
    searchLabel: SEARCH_LABEL,
    committedValue: committedQuery,
    draft: query,
    buildSearch,
    containerMissingError: 'Storage browser container ref did not attach.',
  });
  const preserveQuery = query.trim() === '' ? undefined : query.trim();

  let body: ReactNode;
  if (read.isLoadingError) {
    body = <ErrorState message={errorMessage(read.error)} onRetry={() => void read.refetch()} />;
  } else if (ids === undefined) {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
        <Skeleton height={32} />
        <Skeleton height={32} />
        <Skeleton height={32} />
      </div>
    );
  } else {
    body = (
      <ResourceExplorer
        ids={ids}
        canUpload={canUpload}
        fileRows={fileRows}
        selected={selected}
        preserveQuery={preserveQuery}
        currentFolderId={currentFolderId}
        onNavigate={setCurrentFolderId}
        query={query}
        onQueryChange={setQuery}
        onOpen={(id) => {
          navigate('storage', { id, q: preserveQuery });
        }}
        onPublishDir={
          canPublish
            ? (dir) => {
                lineEnds.opened();
                publishing.open({ dir });
              }
            : null
        }
        onDeleteDir={
          deleteDoor === null
            ? null
            : (dir) => {
                lineEnds.opened();
                deleting.open({ dir });
              }
        }
      />
    );
  }

  return (
    <Card>
      <div
        ref={containerRef}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}
      >
        <h2 className="tai-card-title">All resources</h2>
        {body}
      </div>
      {publishDialog !== null ? (
        <PublishStoredDialog
          key={publishing.key}
          stored={publishDialog.dir}
          onFailed={publishing.failureOfDialogAct(publishDialog, lineEnds.failed)}
          onClose={() => {
            publishing.close(publishDialog);
          }}
        />
      ) : null}
      {deleteDialog !== null && deleteDoor !== null ? (
        <DeleteDirDialog
          key={deleting.key}
          dir={deleteDialog.dir}
          door={deleteDoor}
          onDeleted={() => {
            deleting.close(deleteDialog);
            leaveDeletedDir(deleteDialog.dir);
          }}
          onFailed={deleting.failureOfDialogAct(deleteDialog, lineEnds.failed)}
          onClose={() => {
            deleting.close(deleteDialog);
          }}
        />
      ) : null}
    </Card>
  );
}
