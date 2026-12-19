/**
 * The filterable, paginated runs table over the runs index (`GET /api/runs`), newest
 * first. Its page is the caller's scope: the caller's own rows whole, every other row
 * it may read as its facts alone. A row that carries a trace drills into it via the
 * URL. Export CSV downloads the same filters' rows (`GET /api/runs/export`); a failed
 * export shows its error's text under the button until the filters change.
 */
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  ScrollRegion,
  Skeleton,
  Table,
  TBody,
  TH,
  THead,
  TR,
  useAppNavigate,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { FilterBar } from './FilterBar';
import { mergeSearch, type ObservabilitySearch } from './filters';
import { RUN_COLUMNS, RunRow } from './RunRow';
import { RunsPagination } from './RunsPagination';
import { useRunsExport } from './useRunsExport';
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
            isFetchNextPageError={query.isFetchNextPageError}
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
    // re-read is the page's line and a failed Load-more RunsPagination's retry.
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  return <LoadedRuns runs={runs} search={search} onOpen={onOpen} />;
}

export function RunsTable({ search }: { readonly search: ObservabilitySearch }): ReactNode {
  const navigate = useAppNavigate();
  const runs = useRunsListing(search);
  const { query, filter } = runs;
  const { failureText, exportCsv } = useRunsExport(filter);
  useRegisterRefreshableRead(query);

  const openTrace = (traceId: string): void => {
    navigate('observability', mergeSearch(search, { trace: traceId }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
      <FilterBar search={search} />

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
        <Button onClick={() => void query.refetch()} disabled={query.isFetching}>
          {query.isFetching ? 'Refreshing…' : 'Refresh'}
        </Button>
        <Button onClick={exportCsv}>Export CSV</Button>
      </div>
      {failureText !== null ? <ErrorState message={failureText} /> : null}

      <RunsResult runs={runs} search={search} onOpen={openTrace} />
    </div>
  );
}
