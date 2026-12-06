/**
 * The paginated runs-index read behind the tracing table: an infinite query over
 * `listRuns` keyed on the URL filter, plus the flattened item list. The pages are the
 * server's keyset: each later page is read after the `next_cursor` of the page before.
 * The filter's window is resolved against the clock once per listing, by its first
 * page, and every later page reuses it; a refetch starts again from the first page and
 * resolves afresh.
 */
import type { ApiClient, Run, RunsQuery } from '@tai42/api-client';
import { useApi } from '@tai42/studio-sdk';
import {
  type InfiniteData,
  useInfiniteQuery,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query';

import { type ObservabilitySearch, type RunsFilter, runsFilter, runsQuery } from './filters';
import { runsKey } from './keys';

type RunsIndexPage = Awaited<ReturnType<ApiClient['listRuns']>>;

/** One fetched page with the window it was read under. */
interface RunPage extends RunsIndexPage {
  readonly window: RunsQuery;
}

interface RunPageParam {
  /** The window the first page resolved; `null` on the first page itself. */
  readonly window: RunsQuery | null;
  /** The prior page's `next_cursor`; absent on the first page. */
  readonly cursor?: string;
}

const FIRST_PAGE: RunPageParam = { window: null };

export interface RunsListing {
  readonly query: UseInfiniteQueryResult<InfiniteData<RunPage>>;
  readonly items: Run[];
  readonly filter: RunsFilter;
}

export function useRunsListing(search: ObservabilitySearch): RunsListing {
  const api = useApi();
  const filter = runsFilter(search);
  const query = useInfiniteQuery({
    queryKey: runsKey(filter),
    queryFn: async ({ pageParam, signal }): Promise<RunPage> => {
      const window = pageParam.window ?? runsQuery(filter, new Date());
      const page = await api.listRuns({ ...window, cursor: pageParam.cursor }, signal);
      return { ...page, window };
    },
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (last): RunPageParam | undefined =>
      last.next_cursor === null ? undefined : { window: last.window, cursor: last.next_cursor },
  });
  const items: Run[] = query.data?.pages.flatMap((page) => page.items) ?? [];
  return { query, items, filter };
}
