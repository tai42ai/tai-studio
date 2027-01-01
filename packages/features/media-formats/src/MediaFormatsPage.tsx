/** The Media formats page: which tool converts a file format, and where files are converted. */
import {
  FailedRefreshBoundary,
  OwedCompletionLine,
  PageHeader,
  type PageProps,
  Stack,
  useApi,
  useLiveRegion,
  useOwedCompletion,
  useWriteLine,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { ConversionsCard } from './ConversionsCard';
import { PlacesCard } from './PlacesCard';
import { conversionsQuery, mediaFormatsQuery } from './reads';

const DESCRIPTION = 'Which tool turns one file format into another, and where files are converted.';

export function MediaFormatsPage(_props: PageProps<'media-formats'>): ReactNode {
  const api = useApi();
  const formats = useQuery(mediaFormatsQuery(api));
  const conversions = useQuery(conversionsQuery(api));
  const { announce, region } = useLiveRegion('media-formats-announcer');
  // A save of a place's lines refused once its dialog is gone stands under the header.
  const { ends: lineEnds, line: refusalLine } = useWriteLine(null);
  // The text of a save of a place's lines that landed with its completion owed, until dismissed.
  const { say: sayOwed, line: owedLine } = useOwedCompletion();
  return (
    <Stack gap={6}>
      <PageHeader eyebrow="Capabilities" title="Media formats" description={DESCRIPTION} />
      {region}
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      <OwedCompletionLine {...owedLine} />
      <FailedRefreshBoundary noun="media formats" reads={[formats, conversions]}>
        <ConversionsCard
          list="everyone"
          formats={formats}
          conversions={conversions}
          announce={announce}
        />
        <ConversionsCard
          list="own"
          formats={formats}
          conversions={conversions}
          announce={announce}
        />
        <PlacesCard announce={announce} lineEnds={lineEnds} onOwed={sayOwed} />
      </FailedRefreshBoundary>
    </Stack>
  );
}
