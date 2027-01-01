/**
 * One stored object's detail, read through the entry door: its id, content type,
 * size and kind, its content (text and documents), the render preview (text on the
 * templates doors), and the actions row (Download, Share…, Publish…, Delete). The actions row
 * needs only the id, so it renders whatever the entry read answers: an object the
 * server refuses to show keeps its Download, Publish… and Delete. A stored file shows its
 * visibility by its id; its Share… and Delete are its owner's alone.
 */
import { ApiError, type StoredEntry, type TemplateEntry } from '@tai42/api-client';
import {
  AppLink,
  Badge,
  Button,
  Card,
  CodeBlock,
  downloadBlob,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  formatBytes,
  isFeatureDisabled,
  OutsideAccessNote,
  OwnershipBadges,
  Skeleton,
  useApi,
  useAppNavigate,
  useLeaveWhereStillOn,
  useOpenDialog,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactNode, type Ref, useId } from 'react';

import { storageEntryKey } from './keys';
import { PublishStoredDialog } from './PublishStored';
import { RenderPreview } from './RenderPreview';
import { DeleteResourceDialog } from './storage-dialogs';
import { basename } from './storage-view';
import {
  storedFileActs,
  StoredFileShareAction,
  useStoredFileOwnership,
} from './stored-file-ownership';
import type { StorageDoors } from './use-storage-doors';

type Entry = StoredEntry | TemplateEntry;

const KIND_LABEL: Record<Entry['kind'], string> = {
  text: 'Text',
  document: 'Document',
  binary: 'Binary',
};

/** A retry can succeed only after a network failure or a server fault (5xx). */
function retriable(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500;
}

function EntryBody({
  entry,
  doors,
}: {
  readonly entry: Entry;
  readonly doors: StorageDoors;
}): ReactNode {
  const schemaError = 'schema_error' in entry ? entry.schema_error : null;
  return (
    <>
      <p className="tai-muted" style={{ margin: 0 }}>
        {entry.content_type ?? 'unknown type'} · {formatBytes(entry.size)}{' '}
        <Badge variant="neutral">{KIND_LABEL[entry.kind]}</Badge>
      </p>
      {entry.kind === 'binary' ? (
        <p style={{ margin: 0 }}>Binary object: no text preview.</p>
      ) : (
        <section className="tai-stack tai-stack-2">
          <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Content</h3>
          <CodeBlock code={entry.content} language="content" />
          {entry.kind === 'document' ? (
            <p className="tai-muted" style={{ margin: 0 }}>
              Extracted text; this object is not a template.
            </p>
          ) : null}
        </section>
      )}
      {entry.kind === 'text' && schemaError !== null ? <ErrorState message={schemaError} /> : null}
      {entry.kind === 'text' ? (
        doors.render ? (
          <RenderPreview templateId={entry.id} blocked={schemaError !== null} />
        ) : doors.templatesMounted ? (
          <OutsideAccessNote>
            Render preview is outside your access — it needs the templates write grant.
          </OutsideAccessNote>
        ) : null
      ) : null}
    </>
  );
}

function EntryRead({
  id,
  doors,
  filter,
}: {
  readonly id: string;
  readonly doors: StorageDoors;
  readonly filter: string | undefined;
}): ReactNode {
  const api = useApi();
  const door = doors.entry;
  const entry = useQuery({
    queryKey: storageEntryKey(id),
    queryFn: ({ signal }): Promise<Entry> =>
      door === 'storage' ? api.readStorageResource(id, signal) : api.getTemplate(id),
    enabled: door !== null,
  });
  // An OFF loader and a missing object keep their own states; any other failed re-read is the
  // page's line.
  const kinded =
    isFeatureDisabled(entry.error) ||
    (entry.error instanceof ApiError && entry.error.status === 404);
  useRegisterRefreshableRead({
    isRefetchError: entry.isRefetchError && !kinded,
    error: entry.error,
    refetch: entry.refetch,
  });
  if (door === null) {
    return (
      <OutsideAccessNote>
        Opening a stored object needs the storage read grant or the templates write grant.
      </OutsideAccessNote>
    );
  }
  if (entry.isPending) return <Skeleton height={160} />;
  if (entry.isLoadingError || kinded) {
    const error = entry.error;
    if (isFeatureDisabled(error)) {
      return <FeatureDisabled feature="File loading" message={featureDisabledMessage(error)} />;
    }
    if (error instanceof ApiError && error.status === 404) {
      return (
        <>
          <ErrorState message={`Resource ${id} not found.`} />
          <AppLink to="storage" search={{ q: filter }} className="tai-link">
            Back to all resources
          </AppLink>
        </>
      );
    }
    return (
      <ErrorState
        message={errorMessage(error)}
        onRetry={retriable(error) ? () => void entry.refetch() : undefined}
      />
    );
  }
  return <EntryBody entry={entry.data} doors={doors} />;
}

export function StorageDetail({
  id,
  doors,
  filter,
  headingRef,
  lineEnds,
}: {
  readonly id: string;
  /** The page's line of a refusal that lands once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
  readonly doors: StorageDoors;
  /** The active `?q=`, kept by the links that clear the selection. */
  readonly filter: string | undefined;
  readonly headingRef: Ref<HTMLHeadingElement>;
}): ReactNode {
  const api = useApi();
  const navigate = useAppNavigate();
  const headingId = useId();
  const deleting = useOpenDialog<{ readonly kind: 'delete' }>();
  const { dialog: deleteDialog } = deleting;
  const publishing = useOpenDialog<{ readonly kind: 'publish' }>();
  const { dialog: publishDialog } = publishing;
  const leaveDeleted = useLeaveWhereStillOn(id, () => {
    navigate('storage', { q: filter });
  });
  const ownership = useStoredFileOwnership(id, doors.list === 'storage');
  const download = useMutation({
    mutationFn: async () => {
      const blob = await api.downloadStorageResource(id);
      downloadBlob(blob, basename(id));
    },
  });
  const { shareRow, deleteDoor } = storedFileActs(ownership, doors);

  return (
    <Card>
      <section aria-labelledby={headingId} className="tai-stack">
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="tai-card-title tai-mono"
          style={{ overflowWrap: 'anywhere' }}
        >
          {id}
        </h2>
        {ownership.kind !== 'known' ? null : (
          <span className="tai-row">
            <OwnershipBadges
              sharedWith={ownership.row.shared_with}
              enabled={ownership.row.enabled}
            />
          </span>
        )}
        <EntryRead id={id} doors={doors} filter={filter} />
        {doors.download || shareRow !== null || doors.publish || deleteDoor !== null ? (
          <div style={{ display: 'flex', gap: 'var(--tai-space-2)', flexWrap: 'wrap' }}>
            {doors.download ? (
              <Button
                aria-label={download.isPending ? undefined : `Download ${id}`}
                pending={download.isPending}
                pendingLabel="Downloading"
                onClick={() => {
                  download.mutate();
                }}
              >
                Download
              </Button>
            ) : null}
            {shareRow !== null ? <StoredFileShareAction row={shareRow} ends={lineEnds} /> : null}
            {doors.publish ? (
              <Button
                aria-label={`Publish ${id}`}
                onClick={() => {
                  lineEnds.opened();
                  publishing.open({ kind: 'publish' });
                }}
              >
                Publish…
              </Button>
            ) : null}
            {deleteDoor !== null ? (
              <Button
                variant="ghost"
                aria-label={`Delete ${id}`}
                onClick={() => {
                  lineEnds.opened();
                  deleting.open({ kind: 'delete' });
                }}
              >
                Delete
              </Button>
            ) : null}
          </div>
        ) : null}
        {download.isError ? <ErrorState message={errorMessage(download.error)} /> : null}
      </section>
      {publishDialog !== null ? (
        <PublishStoredDialog
          key={publishing.key}
          stored={id}
          onFailed={publishing.failureOfDialogAct(publishDialog, lineEnds.failed)}
          onClose={() => {
            publishing.close(publishDialog);
          }}
        />
      ) : null}
      {deleteDialog !== null && deleteDoor !== null ? (
        <DeleteResourceDialog
          key={deleting.key}
          id={id}
          door={deleteDoor}
          onDeleted={() => {
            deleting.close(deleteDialog);
            leaveDeleted(id);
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
