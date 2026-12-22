/**
 * The `/storage` screen: one browse-and-inspect screen over the stored objects,
 * reached through the storage grant or the templates grant. Layers stack:
 *
 *  - the PROVIDER read (`getStorageInfo`): storage is dead by default (the skeleton
 *    ships no provider), so `present: false` renders a calm EmptyState and nothing
 *    else. When present it shows the provider class + module verbatim;
 *  - the DOORS ({@link useStorageDoors}): which API each action goes through, from
 *    the caller's access and the mounted surfaces;
 *  - the LIST ({@link ResourceBrowser}) selects an object (`?id=`), and the DETAIL
 *    ({@link StorageDetail}) shows it and holds every file action.
 *
 * Every server-supplied value renders as ESCAPED React text — never through an HTML
 * sink. Failures surface loudly through `ErrorState`; a server error is shown verbatim.
 */
import type { StorageInfo } from '@tai42/api-client';
import {
  AppLink,
  ArrowLeftIcon,
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  OutsideAccessNote,
  PageHeader,
  type PageProps,
  type RefreshableRead,
  Skeleton,
  useApi,
  useBreakpoint,
  useDetailFocus,
  useOpenDialog,
  useWriteLine,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { storageEntryRoot, storageInfoKey, templateNamesKey } from './keys';
import { ResourceBrowser } from './ResourceBrowser';
import { monoStyle } from './storage-view';
import { StorageDetail } from './StorageDetail';
import { UploadDialog } from './UploadDialog';
import { type StorageDoors, useStorageDoors } from './use-storage-doors';

/** The page header every Storage state shares. */
function StorageTitle({ actions }: { readonly actions?: ReactNode }): ReactNode {
  return <PageHeader eyebrow="Administration" title="Storage" actions={actions} />;
}

function ProviderCard({ info }: { readonly info: StorageInfo }): ReactNode {
  return (
    <Card>
      <dl
        style={{
          display: 'grid',
          gridTemplateColumns: 'auto 1fr',
          gap: 'var(--tai-space-2) var(--tai-space-4)',
          margin: 0,
        }}
      >
        <dt style={{ color: 'var(--tai-color-text-muted)' }}>Provider</dt>
        <dd style={{ margin: 0, ...monoStyle }}>{info.provider}</dd>
        <dt style={{ color: 'var(--tai-color-text-muted)' }}>Module</dt>
        <dd style={{ margin: 0, ...monoStyle }}>{info.module}</dd>
      </dl>
    </Card>
  );
}

function StorageBody({
  info,
  doors,
  search,
  onIdsLoaded,
  lineEnds,
}: {
  readonly info: StorageInfo;
  readonly doors: StorageDoors;
  readonly search: PageProps<'storage'>['search'];
  readonly onIdsLoaded: (ids: readonly string[]) => void;
  /** The page's line of a refusal that lands once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const { isSinglePane } = useBreakpoint();
  const selected = search.id;
  const { listRef, detailRef } = useDetailFocus(
    selected,
    (id) => `[aria-label="Open ${CSS.escape(id)}"]`,
  );
  const list = doors.list;
  if (list === null) {
    return (
      <>
        <ProviderCard info={info} />
        <Card>
          <EmptyState
            title="Storage is not served here"
            description="This deployment mounts neither the storage nor the templates doors, or your access reaches neither list."
          />
        </Card>
      </>
    );
  }
  const filter = search.q?.trim() ? search.q.trim() : undefined;
  return (
    <>
      <ProviderCard info={info} />
      <div className="tai-split" data-pane={selected !== undefined ? 'detail' : 'list'}>
        <div className="tai-split-list" ref={listRef}>
          <ResourceBrowser
            door={list}
            deleteDoor={doors.deleteDir}
            canUpload={doors.upload !== null}
            selected={selected}
            committedQuery={search.q ?? ''}
            onIdsLoaded={onIdsLoaded}
            lineEnds={lineEnds}
          />
        </div>
        <div className="tai-split-detail">
          {isSinglePane && selected !== undefined ? (
            <AppLink to="storage" search={{ q: filter }} className="tai-btn tai-btn-ghost">
              <ArrowLeftIcon />
              All resources
            </AppLink>
          ) : null}
          {selected !== undefined ? (
            <StorageDetail
              key={selected}
              id={selected}
              doors={doors}
              filter={filter}
              headingRef={detailRef}
              lineEnds={lineEnds}
            />
          ) : (
            <Card>
              <EmptyState
                title="No resource selected"
                description="Choose a resource from the list to view it."
              />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function StorageHeader({
  doors,
  existingIds,
  lineEnds,
}: {
  readonly doors: StorageDoors | null;
  readonly existingIds: readonly string[];
  /** The page's line of a refusal that lands once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const uploading = useOpenDialog<{ readonly kind: 'upload' }>();
  const { dialog: uploadDialog } = uploading;
  const clearCache = useMutation({
    mutationFn: () => api.clearTemplatesCache(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: templateNamesKey });
      void queryClient.invalidateQueries({ queryKey: storageEntryRoot });
    },
  });
  const upload = doors?.upload ?? null;
  const actions =
    upload !== null || doors?.clearCache === true ? (
      <>
        {doors?.clearCache === true ? (
          <>
            {clearCache.isSuccess ? (
              <span role="status" className="tai-muted">
                Template cache cleared.
              </span>
            ) : null}
            <Button
              onClick={() => {
                clearCache.mutate();
              }}
              pending={clearCache.isPending}
              pendingLabel="Clearing cache"
            >
              Clear cache
            </Button>
          </>
        ) : null}
        {upload !== null ? (
          <Button
            variant="primary"
            onClick={() => {
              lineEnds.opened();
              uploading.open({ kind: 'upload' });
            }}
          >
            Upload
          </Button>
        ) : null}
      </>
    ) : undefined;
  return (
    <>
      <StorageTitle actions={actions} />
      {clearCache.isError ? <ErrorState message={errorMessage(clearCache.error)} /> : null}
      {uploadDialog !== null && upload !== null ? (
        <UploadDialog
          key={uploading.key}
          door={upload}
          existingIds={existingIds}
          onFailed={uploading.failureOfDialogAct(uploadDialog, lineEnds.failed)}
          onClose={() => {
            uploading.close(uploadDialog);
          }}
        />
      ) : null}
    </>
  );
}

function PresentStorage({
  info,
  infoRead,
  search,
}: {
  readonly info: StorageInfo;
  /** The info read, said on the page's line when its re-read fails. */
  readonly infoRead: RefreshableRead;
  readonly search: PageProps<'storage'>['search'];
}): ReactNode {
  const doors = useStorageDoors(info.surfaces);
  const [existingIds, setExistingIds] = useState<readonly string[]>([]);
  // A write the server refused once its dialog is gone stands under the header, on the
  // resource the person is on when it lands.
  const { ends: lineEnds, line: refusalLine } = useWriteLine(search.id);
  return (
    <>
      <StorageHeader doors={doors} existingIds={existingIds} lineEnds={lineEnds} />
      {doors.list !== null && doors.upload === null ? (
        <OutsideAccessNote>Uploading is outside your access.</OutsideAccessNote>
      ) : null}
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      <FailedRefreshBoundary noun="storage" reads={[infoRead]}>
        <StorageBody
          info={info}
          doors={doors}
          search={search}
          onIdsLoaded={setExistingIds}
          lineEnds={lineEnds}
        />
      </FailedRefreshBoundary>
    </>
  );
}

export function StoragePage({ search }: PageProps<'storage'>): ReactNode {
  const api = useApi();
  const info = useQuery({
    queryKey: storageInfoKey,
    queryFn: ({ signal }) => api.getStorageInfo(signal),
  });

  let body: ReactNode;
  if (info.isPending) {
    body = (
      <>
        <StorageTitle />
        <Skeleton height={96} />
      </>
    );
  } else if (info.isLoadingError) {
    body = (
      <>
        <StorageTitle />
        <ErrorState message={errorMessage(info.error)} onRetry={() => void info.refetch()} />
      </>
    );
  } else if (!info.data.present) {
    body = (
      <>
        <StorageTitle />
        <FailedRefreshBoundary noun="storage" reads={[info]}>
          <Card>
            <EmptyState
              title="Storage needs a storage-provider plugin"
              description="No installed plugin exposes a storage provider. Install one to browse, upload, and manage stored objects."
              action={
                <AppLink
                  to="marketplace"
                  search={{ kind: 'storage' }}
                  className="tai-btn tai-btn-secondary"
                >
                  Browse marketplace
                </AppLink>
              }
            />
          </Card>
        </FailedRefreshBoundary>
      </>
    );
  } else {
    body = <PresentStorage info={info.data} infoRead={info} search={search} />;
  }

  return (
    <div className="tai-stack tai-stack-6" data-testid="storage-page">
      {body}
    </div>
  );
}
