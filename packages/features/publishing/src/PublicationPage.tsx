/**
 * One publication's page, in the place of the list that opened it. It opens on the publication
 * and the deployment's publishing facts; while publishing is off the note stands in the cards'
 * place. Leaving unsaved settings asks first. A write refused once what sent it is gone is said
 * on the host's line, `refusalLine` while this page stands.
 */
import type { Publication, PublishingFacts } from '@tai42/api-client';
import {
  AppLink,
  ArrowLeftIcon,
  Badge,
  DirtyGuardBoundary,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  FeatureDisabled,
  featureDisabledMessage,
  isFeatureDisabled,
  PageHeader,
  publicationKindLabel,
  publicationQuery,
  publishingQuery,
  type RouteSearch,
  type RouteToken,
  Skeleton,
  Stack,
  useApi,
  useOpenDialog,
  WriteFailure,
  type WriteFailureProps,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ReactNode, Ref } from 'react';

import { type PublicationAct, PublicationActDialog } from './PublicationActDialog';
import { PublicationCards } from './PublicationCards';
import { usePublicationMoves } from './use-publication-moves';

/** The list the page's way back leads to. */
export interface PublicationsPlace<T extends RouteToken> {
  readonly label: string;
  readonly to: T;
  readonly search: RouteSearch<T>;
}

export interface PublicationPageProps<T extends RouteToken> {
  readonly name: string;
  readonly back: PublicationsPlace<T>;
  readonly titleRef?: Ref<HTMLHeadingElement>;
  /** Told the new name once a rename landed, to open the page under it. */
  readonly onRenamed: (newName: string) => void;
  /** Told once a delete landed, to leave the page. */
  readonly onDeleted: () => void;
  /** The host's line of a write refused once what sent it is gone. */
  readonly lineEnds: WriteLineEnds;
  /** That line, on this page. */
  readonly refusalLine: WriteFailureProps | null;
}

function usePublicationReads(name: string, moves: ReturnType<typeof usePublicationMoves>) {
  const api = useApi();
  const publication = useQuery({
    ...publicationQuery(api, name),
    enabled: moves.leaving === null,
    // Through a rename the cards stay on what the old name held until the new one is read.
    ...(moves.arrived || moves.leaving === 'rename' ? { placeholderData: keepPreviousData } : {}),
  });
  const publishing = useQuery(publishingQuery(api));
  return { publication, publishing };
}

type PublicationReads = ReturnType<typeof usePublicationReads>;

function Badges({
  publication: { kind, enabled },
  publishing,
}: {
  readonly publication: Publication;
  readonly publishing: PublishingFacts;
}): ReactNode {
  return (
    <span className="tai-row">
      <Badge>{publicationKindLabel(kind, publishing.kinds)}</Badge>
      {enabled ? null : <Badge variant="warning">Disabled by an administrator</Badge>}
    </span>
  );
}

/** What stands in the cards' place while a read they open on has no answer. */
function Unread({ reads }: { readonly reads: PublicationReads }): ReactNode {
  const failed = [reads.publication, reads.publishing].filter((read) => read.isLoadingError);
  if (failed[0] === undefined) {
    return (
      <Stack>
        <Skeleton height={120} />
        <Skeleton height={120} />
        <Skeleton height={120} />
      </Stack>
    );
  }
  return (
    <ErrorState
      message={errorMessage(failed[0].error)}
      onRetry={() => {
        for (const read of failed) void read.refetch();
      }}
    />
  );
}

/** The server's refusal of a read while publishing is off, or `null`. */
function offRefusalOf({ publication, publishing }: PublicationReads): Error | null {
  const errors = [publication.error, publishing.error];
  return errors.find((error) => isFeatureDisabled(error)) ?? null;
}

export function PublicationPage<T extends RouteToken>({
  name,
  back,
  titleRef,
  onRenamed,
  onDeleted,
  lineEnds,
  refusalLine,
}: PublicationPageProps<T>): ReactNode {
  const moves = usePublicationMoves({ name, onRenamed, onDeleted });
  const reads = usePublicationReads(name, moves);
  const { publication, publishing } = reads;
  const off = offRefusalOf(reads);
  const dialogs = useOpenDialog<PublicationAct>();
  const { dialog } = dialogs;
  const opened =
    moves.leaving === 'delete' || publication.data === undefined || publishing.data === undefined
      ? null
      : { publication: { ...publication.data, name }, publishing: publishing.data };

  return (
    <DirtyGuardBoundary>
      <Stack>
        <div>
          <AppLink to={back.to} search={back.search} className="tai-btn tai-btn-ghost">
            <ArrowLeftIcon />
            {back.label}
          </AppLink>
        </div>
        <PageHeader
          eyebrow="Publishing"
          title={name}
          titleRef={titleRef}
          description={opened === null ? undefined : <Badges {...opened} />}
        />
        {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
        {off === null ? (
          <FailedRefreshBoundary noun={name} reads={[publication, publishing]}>
            {opened === null ? (
              <Unread reads={reads} />
            ) : (
              <PublicationCards
                key={moves.cardsKey}
                {...opened}
                moving={moves.leaving === 'rename'}
                onAct={(act) => {
                  lineEnds.opened();
                  dialogs.open({ act, publication: opened.publication });
                }}
                lineEnds={lineEnds}
              />
            )}
          </FailedRefreshBoundary>
        ) : (
          <FeatureDisabled feature="Publishing" message={featureDisabledMessage(off)} />
        )}
      </Stack>
      {dialog === null ? null : (
        <PublicationActDialog
          key={dialogs.key}
          dialog={dialog}
          onRenamed={moves.renamed}
          onDeleted={moves.deleted}
          onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      )}
    </DirtyGuardBoundary>
  );
}
