/** The Storage list: the ids from the list door explored through
 * {@link ResourceExplorer} (each stored file with its visibility), the `?q=` filter
 * commit, and the per-directory delete. */
import {
  Card,
  errorMessage,
  ErrorState,
  type RouteSearch,
  Skeleton,
  storedFilesQuery,
  useApi,
  useAppNavigate,
  useLeaveWhereStillOn,
  useOpenDialog,
  useRegisterRefreshableRead,
  useSearchCommit,
  useSearchDraft,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { templateNamesKey } from './keys';
import { ResourceExplorer } from './resource-views';
import { DeleteDirDialog } from './storage-dialogs';
import { SEARCH_LABEL } from './storage-view';
import type { StorageDoor } from './use-storage-doors';

const liesUnder = (id: string, dir: string): boolean => id.startsWith(`${dir}/`);

export function ResourceBrowser({
  door,
  deleteDoor,
  canUpload,
  selected,
  committedQuery,
  onIdsLoaded,
  lineEnds,
}: {
  readonly door: StorageDoor;
  /** The door a folder's delete goes through; `null` where none is offered. */
  readonly deleteDoor: StorageDoor | null;
  /** Whether the page offers Upload. */
  readonly canUpload: boolean;
  readonly selected: string | undefined;
  /** The committed `?q=` value from the URL (`''` when the param is absent). */
  readonly committedQuery: string;
  /** Receives the loaded ids, for the upload conflict pre-check. */
  readonly onIdsLoaded: (ids: readonly string[]) => void;
  /** The page's line of a refusal that lands once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const navigate = useAppNavigate();
  const files = useQuery({ ...storedFilesQuery(api), enabled: door === 'storage' });
  const templates = useQuery({
    queryKey: templateNamesKey,
    queryFn: ({ signal }: { readonly signal: AbortSignal }) => api.listTemplates(signal),
    enabled: door === 'templates',
  });
  const resources = door === 'storage' ? files : templates;
  useRegisterRefreshableRead(resources);
  const fileRows = useMemo(
    () => (files.data === undefined ? undefined : new Map(files.data.map((row) => [row.id, row]))),
    [files.data],
  );
  const ids = useMemo(
    () => (door === 'storage' ? fileRows && [...fileRows.keys()] : templates.data),
    [door, fileRows, templates.data],
  );
  useEffect(() => {
    if (ids !== undefined) onIdsLoaded(ids);
  }, [ids, onIdsLoaded]);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const deleting = useOpenDialog<{ readonly dir: string }>();
  const { dialog: deleteDialog } = deleting;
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
  if (resources.isLoadingError) {
    body = (
      <ErrorState
        message={errorMessage(resources.error)}
        onRetry={() => void resources.refetch()}
      />
    );
  } else if (resources.isPending || ids === undefined) {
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
        fileRows={door === 'storage' ? fileRows : undefined}
        selected={selected}
        preserveQuery={preserveQuery}
        currentFolderId={currentFolderId}
        onNavigate={setCurrentFolderId}
        query={query}
        onQueryChange={setQuery}
        onOpen={(id) => {
          navigate('storage', { id, q: preserveQuery });
        }}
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
