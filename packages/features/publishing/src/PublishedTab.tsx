/**
 * The Published tab: the publications in the caller's reach under their filters, the two ways to
 * make one where the caller may, and the dialogs of a row's acts. While publishing is off its note
 * stands in place of all of it.
 */
import { apiRoutes, type PublicationListing, type PublishingFacts } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  isFeatureDisabled,
  OutsideAccessNote,
  type PageProps,
  publicationKindLabel,
  publicationsQuery,
  publishingQuery,
  Skeleton,
  Stack,
  useApi,
  useCanWrite,
  useOpenDialog,
  useRegisterRefreshableReads,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import type { PublicationAct } from './PublicationActDialog';
import { PublicationsTable } from './PublicationsTable';
import { type PublishedDialog, PublishedDialogs } from './PublishedDialogs';
import { PublishedFilterRow } from './PublishedFilterRow';
import { usePublishedFilter } from './use-published-filter';

type PublishingSearch = PageProps<'publishing'>['search'];

function CreateControls({
  onOpen,
}: {
  readonly onOpen: (dialog: PublishedDialog) => void;
}): ReactNode {
  const canPublish = useCanWrite(apiRoutes.post_api_publications_name_versions.path);
  const canCreate = useCanWrite(apiRoutes.post_api_publications.path);
  if (!canPublish && !canCreate) {
    return (
      <OutsideAccessNote>
        Publishing is outside your access — it needs write access to publications.
      </OutsideAccessNote>
    );
  }
  return (
    <div className="tai-row">
      {canPublish ? (
        <Button
          type="button"
          variant="primary"
          onClick={() => {
            onOpen({ act: 'publish' });
          }}
        >
          Publish…
        </Button>
      ) : null}
      {canCreate ? (
        <Button
          type="button"
          onClick={() => {
            onOpen({ act: 'create' });
          }}
        >
          New publication…
        </Button>
      ) : null}
    </div>
  );
}

/** The publications under their filters. */
function FilteredPublications({
  publications,
  publishing,
  search,
  onAct,
}: {
  readonly publications: PublicationListing['items'];
  readonly publishing: UseQueryResult<PublishingFacts>;
  readonly search: PublishingSearch;
  readonly onAct: (act: PublicationAct) => void;
}): ReactNode {
  useRegisterRefreshableReads([publishing]);
  const filter = usePublishedFilter(search);
  const shown = publications.filter(filter.matches);
  return (
    <>
      <PublishedFilterRow filter={filter} publishing={publishing} />
      <Card>
        {shown.length === 0 ? (
          <EmptyState
            title="No publications match these filters."
            action={
              <Button type="button" onClick={filter.clear}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <PublicationsTable
            publications={shown}
            kindLabel={(kind) => publicationKindLabel(kind, publishing.data?.kinds ?? [])}
            search={search}
            onAct={onAct}
          />
        )}
      </Card>
    </>
  );
}

function PublishedList({
  search,
  onOpen,
}: {
  readonly search: PublishingSearch;
  readonly onOpen: (dialog: PublishedDialog) => void;
}): ReactNode {
  const api = useApi();
  const list = useQuery(publicationsQuery(api));
  const publishing = useQuery(publishingQuery(api));
  // Either read can be the first to answer that publishing went off.
  const offRefusal = [list.error, publishing.error].find(isFeatureDisabled);
  useRegisterRefreshableReads(offRefusal === undefined ? [list] : []);
  if (offRefusal !== undefined) {
    return <FeatureDisabled feature="Publishing" message={featureDisabledMessage(offRefusal)} />;
  }
  if (list.isPending) {
    return (
      <div className="tai-stack tai-stack-2" data-testid="publications-loading">
        <Skeleton height={40} />
        <Skeleton height={40} />
        <Skeleton height={40} />
      </div>
    );
  }
  if (list.isLoadingError) {
    return <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />;
  }
  const publications = list.data.items;
  return (
    <>
      <CreateControls onOpen={onOpen} />
      {publications.length === 0 ? (
        <Card>
          <EmptyState
            title="No publications yet."
            description="Upload a file or folder, publish one from Storage or from a session, or create a publication here and publish into it later."
          />
        </Card>
      ) : (
        <FilteredPublications
          publications={publications}
          publishing={publishing}
          search={search}
          onAct={onOpen}
        />
      )}
    </>
  );
}

export interface PublishedTabProps {
  readonly search: PublishingSearch;
  /** The page's write line, told of a refused write once the dialog that would show it is gone. */
  readonly writeEnds: WriteLineEnds;
}

export function PublishedTab({ search, writeEnds }: PublishedTabProps): ReactNode {
  const dialogs = useOpenDialog<PublishedDialog>();
  return (
    <Stack>
      <PublishedList
        search={search}
        onOpen={(dialog) => {
          writeEnds.opened();
          dialogs.open(dialog);
        }}
      />
      <PublishedDialogs dialogs={dialogs} writeEnds={writeEnds} />
    </Stack>
  );
}
