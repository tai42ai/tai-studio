/**
 * The filterable, paginated runs table over the runs index (`GET /api/runs`), newest
 * first. Its page is the caller's scope: the caller's own rows whole, every other row
 * it may read as its facts alone. A row that carries a trace drills into it via the
 * URL. A failed re-read is said above the rows, which stay.
 */
import {
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  ScrollRegion,
  Skeleton,
  Table,
  TBody,
  TH,
  THead,
  TR,
  useAppNavigate,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { FilterBar } from './FilterBar';
import { mergeSearch, type ObservabilitySearch } from './filters';
import { RUN_COLUMNS, RunRow } from './RunRow';
import { RunsActs } from './RunsActs';
import { RunsPagination } from './RunsPagination';
import type { RunsExports } from './useRunsExports';
import { type RunsListing, useRunsListing } from './useRunsListing';

function LoadingRows(): ReactNode {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
      <Skeleton height={32} />
      <Skeleton height={32} />
      <Skeleton height={32} />
    </div>
  );
}

function LoadedRuns({
  runs,
  search,
  onOpen,
}: {
  readonly runs: RunsListing;
  readonly search: ObservabilitySearch;
  readonly onOpen: (traceId: string) => void;
}): ReactNode {
  const { query, items } = runs;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
      {items.length === 0 ? (
        // Every read carries a window, the default one included, so an empty page is
        // always a filtered one.
        <EmptyState title="No runs" description="No runs match the current filters." />
      ) : (
        <Card>
          <ScrollRegion label="Runs">
            <Table>
              <THead>
                <TR>
                  {RUN_COLUMNS.map(({ label, numeric }) => (
                    <TH key={label} numeric={numeric}>
                      {label}
                    </TH>
                  ))}
                </TR>
              </THead>
              <TBody>
                {items.map((run, index) => (
                  <RunRow
                    key={run.runId ?? `facts-${String(index)}`}
                    run={run}
                    search={search}
                    onOpen={onOpen}
                  />
                ))}
              </TBody>
            </Table>
          </ScrollRegion>
          <RunsPagination
            hasNextPage={query.hasNextPage}
            isFetchingNextPage={query.isFetchingNextPage}
            isFetchNextPageError={query.isFetchNextPageError && !query.isFetching}
            error={query.error}
            onFetchNext={() => void query.fetchNextPage()}
          />
        </Card>
      )}
    </div>
  );
}

function RunsResult({
  runs,
  search,
  onOpen,
}: {
  readonly runs: RunsListing;
  readonly search: ObservabilitySearch;
  readonly onOpen: (traceId: string) => void;
}): ReactNode {
  const { query } = runs;
  if (query.isPending) return <LoadingRows />;
  if (query.isLoadingError) {
    // Only the INITIAL-load failure (no pages retained) blanks the table; a failed
    // re-read is the line above the rows and a failed Load-more RunsPagination's retry.
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  return <LoadedRuns runs={runs} search={search} onOpen={onOpen} />;
}

export interface RunsTableProps {
  readonly search: ObservabilitySearch;
  readonly exports: RunsExports;
}

export function RunsTable({ search, exports }: RunsTableProps): ReactNode {
  const navigate = useAppNavigate();
  const runs = useRunsListing(search);
  const { query } = runs;
  // Until a read settles the query holds the error of the read before it, under the flag of
  // the one running: a failure is said once no read runs, so it is never said as another's.
  const refresh = {
    isRefetchError: query.isRefetchError && !query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };

  const openTrace = (traceId: string): void => {
    navigate('observability', mergeSearch(search, { trace: traceId }));
  };

  return (
    <div className="tai-stack">
      <FilterBar search={search} />
      <RunsActs
        exports={exports}
        refreshing={query.isFetching}
        onRefresh={() => void query.refetch()}
      />
      <FailedRefreshBoundary noun="runs" reads={[refresh]}>
        <RunsResult runs={runs} search={search} onOpen={openTrace} />
      </FailedRefreshBoundary>
    </div>
  );
}
