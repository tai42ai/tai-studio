/** A publication's versions, newest first, and its owner's acts on them: a publish and a go live. */
import { apiRoutes, type Publication, type PublicationVersion } from '@tai42/api-client';
import {
  Button,
  Card,
  coversOwnerAct,
  EmptyState,
  errorMessage,
  ErrorState,
  GoLiveDialog,
  goLiveRefusalLine,
  readAgainAfterPublicationWrite,
  Skeleton,
  useApi,
  useCapabilities,
  useOpenDialog,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { publicationVersionsKey } from './keys';
import { PublishHere } from './PublishHere';
import { VersionsTable } from './VersionsTable';

/** The next step of a publication with no files, by its kind. */
const FIRST_PUBLISH = {
  files: 'Upload a file or folder, publish from Storage or from a session, or ask an agent to.',
  app: 'Publish a folder of a session as this app, or ask an agent to.',
};

interface GoingLive {
  readonly act: 'go-live';
  readonly version: number;
}

type OpenDialog = { readonly act: 'publish' } | GoingLive;

export interface VersionsCardProps {
  readonly publication: Publication;
  /** The page's line of a publish or a go live refused once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}

/** The versions as they are read: loading, failed, none with files, or the table. */
function Versions({
  name,
  isApp,
  onGoLive,
}: {
  readonly name: string;
  readonly isApp: boolean;
  readonly onGoLive: ((version: number) => void) | undefined;
}): ReactNode {
  const api = useApi();
  const versions = useQuery({
    queryKey: publicationVersionsKey(name),
    queryFn: ({ signal }) => api.listPublicationVersions(name, signal),
  });
  useRegisterRefreshableRead(versions);
  if (versions.isPending) return <Skeleton height={96} />;
  if (versions.isLoadingError) {
    return (
      <ErrorState message={errorMessage(versions.error)} onRetry={() => void versions.refetch()} />
    );
  }
  if (versions.data.every(({ body }) => body.files === null)) {
    return (
      <EmptyState
        title="Nothing published yet."
        description={isApp ? FIRST_PUBLISH.app : FIRST_PUBLISH.files}
      />
    );
  }
  return <VersionsTable versions={newestFirst(versions.data)} isApp={isApp} onGoLive={onGoLive} />;
}

function newestFirst(versions: readonly PublicationVersion[]): PublicationVersion[] {
  return [...versions].sort((a, b) => b.version - a.version);
}

export function VersionsCard({ publication, lineEnds }: VersionsCardProps): ReactNode {
  const { name, kind, owner } = publication;
  const api = useApi();
  const queryClient = useQueryClient();
  const { state } = useCapabilities();
  const dialogs = useOpenDialog<OpenDialog>();
  const { dialog } = dialogs;
  const open = (next: OpenDialog): void => {
    lineEnds.opened();
    dialogs.open(next);
  };
  const goLive = useMutation({
    mutationFn: ({ version }: GoingLive) => api.goLive(name, { version }),
    onError: (error, confirm) => {
      dialogs.failureOfDialogAct(
        confirm,
        lineEnds.failed,
      )(goLiveRefusalLine(error, name, confirm.version));
    },
    // A go live that answered an error may still have landed.
    onSettled: () => {
      void readAgainAfterPublicationWrite(queryClient, name);
    },
  });
  const canPublish = coversOwnerAct(state, owner, apiRoutes.post_api_publications_name_versions);
  const canGoLive = coversOwnerAct(state, owner, apiRoutes.post_api_publications_name_live);
  const isApp = kind === 'app';

  return (
    <Card>
      <div className="tai-stack">
        <div className="tai-row" style={{ justifyContent: 'space-between' }}>
          <h2 className="tai-card-title">Versions</h2>
          {canPublish ? (
            <Button
              type="button"
              onClick={() => {
                open({ act: 'publish' });
              }}
            >
              Publish…
            </Button>
          ) : null}
        </div>
        <Versions
          name={name}
          isApp={isApp}
          onGoLive={
            canGoLive
              ? (version) => {
                  open({ act: 'go-live', version });
                }
              : undefined
          }
        />
      </div>
      {dialog?.act === 'publish' ? (
        <PublishHere
          key={dialogs.key}
          publication={name}
          onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
      {dialog?.act === 'go-live' ? (
        <GoLiveDialog
          key={dialogs.key}
          kind={kind}
          version={dialog.version}
          goLive={() => goLive.mutateAsync(dialog)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </Card>
  );
}
