/**
 * The reads and writes of a publish dialog, the same wherever it opens. The SDK holds no query
 * client, so the opener hands its own `useQuery` and query client.
 */
import type { Publication } from '@tai42/api-client';

import { useApi } from '../../hooks/useApi';
import type { QueryReads } from '../../read-again';
import {
  myLimitsQuery,
  publicationQuery,
  publicationsQuery,
  publishingQuery,
  readAgainAfterPublicationWrite,
} from '../../shared-reads';
import type { PublishDialogProps, PublishRead } from './publish-dialog-props';

/** TanStack's `useQuery`, as far as a shared read needs it. */
export type UseSharedRead = <T>(options: {
  readonly queryKey: readonly unknown[];
  readonly queryFn: (context: { readonly signal: AbortSignal }) => Promise<T>;
}) => PublishRead<T>;

/** What a publish dialog is handed beside its title, its source, its close and its refusals' end. */
export type PublishCalls = Pick<
  PublishDialogProps,
  'publishing' | 'publications' | 'limits' | 'usePublication' | 'publish' | 'goLive' | 'onLanded'
>;

export function usePublishCalls(useQuery: UseSharedRead, queryClient: QueryReads): PublishCalls {
  const api = useApi();
  function usePublication(name: string): PublishRead<Publication> {
    return useQuery(publicationQuery(api, name));
  }
  return {
    publishing: useQuery(publishingQuery(api)),
    publications: useQuery(publicationsQuery(api)),
    limits: useQuery(myLimitsQuery(api)),
    usePublication,
    publish: (name, body) => api.publishVersion(name, body),
    goLive: (name, version) => api.goLive(name, { version }),
    onLanded: (name) => readAgainAfterPublicationWrite(queryClient, name),
  };
}
