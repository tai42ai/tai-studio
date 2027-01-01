/**
 * The Publishing screen: the publication the address names, else the publications in the caller's
 * reach and the domain they stand under, each in a tab. The page holds one line for a write the
 * server refused once what sent it is gone, said under the header of the view the person is on.
 */
import {
  DirtyGuardBoundary,
  FailedRefreshBoundary,
  PageHeader,
  type PageProps,
  Stack,
  Tabs,
  useAppNavigate,
  useDetailFocus,
  useWriteLine,
  WriteFailure,
  type WriteFailureProps,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import type { ReactNode, Ref } from 'react';

import { DomainTab } from './DomainTab';
import { PublicationPage } from './PublicationPage';
import { publicationLinkLabel } from './PublicationsTable';
import { PublishedTab } from './PublishedTab';
import { usePublishingDescription } from './use-publishing-description';

/** The link in the list that opens a publication. */
const linkTo = (name: string): string => `[aria-label="${CSS.escape(publicationLinkLabel(name))}"]`;

interface PublishingTabsProps extends PageProps<'publishing'> {
  /** Takes the focus back from a publication's page. */
  readonly listRef: Ref<HTMLDivElement>;
  readonly lineEnds: WriteLineEnds;
  readonly refusalLine: WriteFailureProps | null;
}

function PublishingTabs({
  search,
  listRef,
  lineEnds,
  refusalLine,
}: PublishingTabsProps): ReactNode {
  const navigate = useAppNavigate();
  const description = usePublishingDescription();
  return (
    <Stack gap={6} ref={listRef}>
      <PageHeader eyebrow="Doors" title="Publishing" description={description} />
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      <FailedRefreshBoundary noun="publishing">
        <DirtyGuardBoundary>
          <Tabs
            value={search.tab ?? 'published'}
            onValueChange={(next) => {
              // The filters are the Published tab's own.
              navigate('publishing', next === 'domain' ? { tab: next } : {});
            }}
            items={[
              {
                value: 'published',
                label: 'Published',
                content: <PublishedTab search={search} writeEnds={lineEnds} />,
              },
              { value: 'domain', label: 'Domain', content: <DomainTab lineEnds={lineEnds} /> },
            ]}
          />
        </DirtyGuardBoundary>
      </FailedRefreshBoundary>
    </Stack>
  );
}

export function PublishingPage({ search }: PageProps<'publishing'>): ReactNode {
  const { publication, ...list } = search;
  const navigate = useAppNavigate();
  const { listRef, detailRef } = useDetailFocus(publication, linkTo);
  const { ends: lineEnds, line: refusalLine } = useWriteLine(publication);
  if (publication === undefined) {
    return (
      <PublishingTabs
        search={search}
        listRef={listRef}
        lineEnds={lineEnds}
        refusalLine={refusalLine}
      />
    );
  }
  return (
    <PublicationPage
      name={publication}
      back={{ label: 'Back to publishing', to: 'publishing', search: list }}
      titleRef={detailRef}
      // The address left names nothing any more, so Back must not return to it.
      onRenamed={(newName) => {
        navigate('publishing', { ...list, publication: newName }, { replace: true });
      }}
      onDeleted={() => {
        navigate('publishing', list, { replace: true });
      }}
      lineEnds={lineEnds}
      refusalLine={refusalLine}
    />
  );
}
