/** The Storage list's ExplorerView wiring: each file row opens the object's detail
 * (`?id=`), carries no actions and, for a stored file, its visibility; a folder row
 * carries its publish and its delete. */
import type { StoredFileRow } from '@tai42/api-client';
import {
  AppLink,
  Button,
  Card,
  type ExplorerColumn,
  ExplorerView,
  type Folder,
  OwnershipBadges,
  ownsRecord,
  TD,
  useCapabilities,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { deriveFolders, parentPrefix } from './folders';
import { basename, emptyStatesOf, SEARCH_LABEL, STORAGE_VIEW_SURFACE } from './storage-view';

/** The resource table's column; folder rows span the table. */
const RESOURCE_COLUMN: ExplorerColumn = { key: 'resource', header: 'Resource' };

/** A stored file's columns: its id and its visibility. */
const FILE_COLUMNS: ExplorerColumn[] = [
  RESOURCE_COLUMN,
  { key: 'visibility', header: 'Visibility' },
];

function FileBadges({ row }: { readonly row: StoredFileRow | undefined }): ReactNode {
  return row === undefined ? null : (
    <OwnershipBadges sharedWith={row.shared_with} enabled={row.enabled} />
  );
}

function ResourceLink({
  id,
  selected,
  preserveQuery,
  children,
}: {
  readonly id: string;
  readonly selected: boolean;
  readonly preserveQuery: string | undefined;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <AppLink
      to="storage"
      search={{ id, q: preserveQuery }}
      aria-label={`Open ${id}`}
      aria-current={selected ? 'page' : undefined}
      className="tai-nav-item"
    >
      {children}
    </AppLink>
  );
}

/** The acts of the folder `dir`, each drawn where it is offered. */
function FolderActions({
  dir,
  onPublish,
  onDelete,
}: {
  readonly dir: string;
  readonly onPublish: ((dir: string) => void) | null;
  readonly onDelete: ((dir: string) => void) | null;
}): ReactNode {
  if (onPublish === null && onDelete === null) return null;
  return (
    <div className="tai-row">
      {onPublish !== null ? (
        <Button
          variant="ghost"
          aria-label={`Publish ${dir}`}
          onClick={() => {
            onPublish(dir);
          }}
        >
          Publish…
        </Button>
      ) : null}
      {onDelete !== null ? (
        <Button
          variant="ghost"
          aria-label={`Delete files under ${dir}`}
          onClick={() => {
            onDelete(dir);
          }}
        >
          Delete
        </Button>
      ) : null}
    </div>
  );
}

/** The resource id list explored through the shared {@link ExplorerView}: path-shaped
 * ids fold into virtual folders. A folder carries Publish… where the page offers it, and
 * the delete-directory action for its own prefix when the caller reaches a delete door and
 * owns a file under it. The templates door names no owner, so there every folder carries
 * the delete. */
export function ResourceExplorer({
  ids,
  fileRows,
  selected,
  preserveQuery,
  currentFolderId,
  onNavigate,
  query,
  onQueryChange,
  onOpen,
  onPublishDir,
  onDeleteDir,
  canUpload,
}: {
  readonly ids: readonly string[];
  /** The stored files' rows by id, on the storage door; the templates door has none. */
  readonly fileRows: ReadonlyMap<string, StoredFileRow> | undefined;
  readonly selected: string | undefined;
  readonly preserveQuery: string | undefined;
  readonly currentFolderId: string | null;
  readonly onNavigate: (id: string | null) => void;
  readonly query: string;
  readonly onQueryChange: (q: string) => void;
  readonly onOpen: (id: string) => void;
  readonly onPublishDir: ((dir: string) => void) | null;
  readonly onDeleteDir: ((dir: string) => void) | null;
  /** Whether the page offers Upload. */
  readonly canUpload: boolean;
}): ReactNode {
  const { state } = useCapabilities();
  const ownFolderIds =
    fileRows === undefined
      ? null
      : new Set(
          deriveFolders(
            [...fileRows.values()]
              .filter((row) => ownsRecord(state, row.owner))
              .map((row) => row.id),
          ).map((folder) => folder.id),
        );

  const renderRow = (id: string): ReactNode => (
    <>
      <TD className="tai-table-id" style={{ overflowWrap: 'anywhere' }}>
        <ResourceLink id={id} selected={id === selected} preserveQuery={preserveQuery}>
          <span className="tai-mono">{id}</span>
        </ResourceLink>
      </TD>
      {fileRows === undefined ? null : (
        <TD>
          <FileBadges row={fileRows.get(id)} />
        </TD>
      )}
    </>
  );

  const renderCard = (id: string): ReactNode => {
    const name = basename(id);
    return (
      <Card interactive>
        <ResourceLink id={id} selected={id === selected} preserveQuery={preserveQuery}>
          <span style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ overflowWrap: 'anywhere' }}>{name}</span>
            {name !== id ? (
              <span className="tai-muted tai-mono" style={{ overflowWrap: 'anywhere' }}>
                {id}
              </span>
            ) : null}
          </span>
        </ResourceLink>
        {fileRows === undefined ? null : (
          <span className="tai-row">
            <FileBadges row={fileRows.get(id)} />
          </span>
        )}
      </Card>
    );
  };

  const holdsOwnFile = (folder: Folder): boolean =>
    ownFolderIds === null || ownFolderIds.has(folder.id);

  const renderFolderActions = (folder: Folder): ReactNode => (
    <FolderActions
      dir={folder.id}
      onPublish={onPublishDir}
      onDelete={holdsOwnFile(folder) ? onDeleteDir : null}
    />
  );

  return (
    <ExplorerView<string>
      items={ids}
      getItemKey={(id) => id}
      getFolderId={(id) => parentPrefix(id)}
      folders={deriveFolders(ids)}
      currentFolderId={currentFolderId}
      onNavigate={onNavigate}
      selectedItemKey={selected}
      rootLabel="All resources"
      viewSurface={STORAGE_VIEW_SURFACE}
      label="Resources"
      columns={fileRows === undefined ? [RESOURCE_COLUMN] : FILE_COLUMNS}
      renderRow={renderRow}
      renderCard={renderCard}
      onOpenItem={onOpen}
      search={{
        value: query,
        onChange: onQueryChange,
        texts: (id) => [id],
        label: SEARCH_LABEL,
        placeholder: 'Substring of the resource id',
      }}
      renderFolderActions={renderFolderActions}
      emptyStates={emptyStatesOf(canUpload)}
    />
  );
}
