/** The files panel: the session's workspace, one directory at a time, what is put into it and what is published of it. */
import type { schemas } from '@tai42/api-client';
import {
  Button,
  Card,
  errorMessage,
  ErrorState,
  Skeleton,
  Spinner,
  Stack,
  useFocusReturnOnLeave,
  useOpenDialog,
  useRegisterRefreshableReads,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { type ReactNode, useId, useRef } from 'react';

import type { DetailReads } from '../reads/use-detail-reads';
import { stateRow } from '../state/state-table';
import { SANDBOX_OFF, SANDBOX_STARTING } from '../state/state-text';
import { EntriesTable } from './EntriesTable';
import { PathBreadcrumb } from './PathBreadcrumb';
import { PublishFromSession } from './PublishFromSession';
import { UploadActs } from './UploadActs';
import { UploadList } from './UploadList';
import type { WorkspaceFiles } from './use-workspace-files';
import { useWorkspaceListing, type WorkspaceListingRead } from './use-workspace-listing';

export interface FilesPanelProps extends Pick<DetailReads, 'kinds'> {
  readonly session: schemas.Session;
  readonly files: WorkspaceFiles;
  /** Whether the caller may put a file into the workspace. */
  readonly uploadGranted: boolean;
  /** Whether the caller may write publications. */
  readonly publishGranted: boolean;
  /** The page's line of a publish refused once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}

function Line({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <p className="tai-muted" style={{ margin: 0 }}>
      {children}
    </p>
  );
}

function Waiting({ children }: { readonly children: string }): ReactNode {
  return (
    <div role="status" className="tai-row">
      <Spinner label="" />
      <span>{children}</span>
    </div>
  );
}

/** A workspace whose sandbox is down: what `children` says of it, over the act that lists it. */
function Down({
  onList,
  children,
}: {
  readonly onList: () => void;
  readonly children: string;
}): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <div ref={root}>
      <Stack gap={2}>
        <Line>{children}</Line>
        <div>
          <Button type="button" onClick={onList}>
            List files
          </Button>
        </div>
      </Stack>
    </div>
  );
}

/** Publish the open directory. */
function PublishAct({ onPublish }: { readonly onPublish: () => void }): ReactNode {
  const root = useRef<HTMLButtonElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <Button ref={root} type="button" onClick={onPublish}>
      Publish…
    </Button>
  );
}

interface PanelBodyProps {
  readonly sessionId: string;
  readonly files: WorkspaceFiles;
  readonly listing: WorkspaceListingRead;
  readonly onPublish: ((path: string) => void) | undefined;
}

function PanelBody({ sessionId, files, listing, onPublish }: PanelBodyProps): ReactNode {
  const { view, read, ask } = listing;
  switch (view.is) {
    case 'removed':
      return <Line>The workspace was removed with the close.</Line>;
    case 'opening':
      return <Line>The workspace is being prepared.</Line>;
    case 'starting':
      return <Waiting>{`${SANDBOX_STARTING}…`}</Waiting>;
    case 'asleep':
      return (
        <Down
          onList={() => {
            ask('asleep');
          }}
        >
          The workspace is asleep. Listing it wakes the sandbox.
        </Down>
      );
    case 'off':
      return (
        <Down
          onList={() => {
            ask('off');
          }}
        >
          {`${SANDBOX_OFF}. Listing the workspace starts it.`}
        </Down>
      );
    case 'waking':
      return <Waiting>Waking the sandbox…</Waiting>;
    case 'loading':
      return <Skeleton height={120} />;
    case 'failed':
      return <ErrorState message={errorMessage(view.error)} onRetry={() => void read.refetch()} />;
    case 'listing':
      if (view.entries.length === 0) return <Line>This folder is empty.</Line>;
      return (
        <EntriesTable
          key={files.path}
          sessionId={sessionId}
          folder={files.path}
          entries={view.entries}
          onOpen={files.open}
          onPublish={onPublish}
        />
      );
  }
}

export function FilesPanel({
  session,
  kinds,
  files,
  uploadGranted,
  publishGranted,
  lineEnds,
}: FilesPanelProps): ReactNode {
  const { body, uploads: takesUploads } = stateRow(session.state).files(session.compute);
  const uploads = takesUploads && uploadGranted;
  const publishes = publishGranted && body !== 'opening' && body !== 'removed';
  const publishing = useOpenDialog<{ readonly path: string }>();
  const { dialog: publishDialog } = publishing;
  const openPublish = (path: string): void => {
    lineEnds.opened();
    publishing.open({ path });
  };
  const listing = useWorkspaceListing(session.id, files.path, body);
  useRegisterRefreshableReads(listing.view.is === 'listing' ? [listing.read] : []);
  const skillsLineId = useId();
  const skillsPath = kinds.data?.items.find(({ name }) => name === session.kind)?.skills_path;
  return (
    <Card>
      <Stack gap={3}>
        <h2 className="tai-label" style={{ margin: 0 }}>
          Workspace
        </h2>
        <div className="tai-row" style={{ justifyContent: 'space-between' }}>
          <PathBreadcrumb path={files.path} onOpen={files.open} />
          <div className="tai-row">
            {uploads ? (
              <UploadActs files={files} skillsPath={skillsPath} skillsLineId={skillsLineId} />
            ) : null}
            <Button
              type="button"
              aria-disabled={!listing.reading}
              onClick={() => void listing.read.refetch()}
            >
              Refresh
            </Button>
            {publishes ? (
              <PublishAct
                onPublish={() => {
                  openPublish(files.path);
                }}
              />
            ) : null}
          </div>
        </div>
        {uploads && skillsPath !== undefined ? (
          <p id={skillsLineId} className="tai-muted" style={{ margin: 0 }}>
            Upload skills takes the folder that holds your skills and puts what it holds in{' '}
            <span className="tai-mono">{skillsPath}</span>.
          </p>
        ) : null}
        <UploadList uploads={files.uploads} onRetry={uploads ? files.retry : undefined} />
        <PanelBody
          sessionId={session.id}
          files={files}
          listing={listing}
          onPublish={publishes ? openPublish : undefined}
        />
        {publishDialog === null ? null : (
          <PublishFromSession
            key={publishing.key}
            sessionId={session.id}
            path={publishDialog.path}
            onFailed={publishing.failureOfDialogAct(publishDialog, lineEnds.failed)}
            onClose={() => {
              publishing.close(publishDialog);
            }}
          />
        )}
      </Stack>
    </Card>
  );
}
