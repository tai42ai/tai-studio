/**
 * The paginated runs-index read behind the tracing table: an infinite query over
 * `listRuns` keyed on the URL filter, plus the flattened item list. The first page
 * resolves the filter's window against the clock and every later page reuses that
 * window, so the pages of one listing never shift under each other; a refetch starts
 * again from the first page and resolves afresh.
 */
import type { ApiClient, Run, RunsQuery as RunsIndexQuery } from '@tai42/api-client';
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
  readonly window: RunsIndexQuery;
}

interface RunPageParam {
  readonly page: number;
  /** The window the first page resolved; `null` on the first page itself. */
  readonly window: RunsIndexQuery | null;
}

const FIRST_PAGE: RunPageParam = { page: 1, window: null };

export interface RunsQuery {
  readonly query: UseInfiniteQueryResult<InfiniteData<RunPage>>;
  readonly items: Run[];
  readonly filter: RunsFilter;
}

export function useRunsQuery(search: ObservabilitySearch): RunsQuery {
  const api = useApi();
  const filter = runsFilter(search);
  const query = useInfiniteQuery({
    queryKey: runsKey(filter),
    queryFn: async ({ pageParam, signal }): Promise<RunPage> => {
      const window = pageParam.window ?? runsQuery(filter, new Date());
      const page = await api.listRuns({ ...window, page: pageParam.page }, signal);
      return { ...page, window };
    },
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (last): RunPageParam | undefined =>
      last.nextPage === null ? undefined : { page: last.nextPage, window: last.window },
  });
  const items: Run[] = query.data?.pages.flatMap((page) => page.items) ?? [];
  return { query, items, filter };
}
