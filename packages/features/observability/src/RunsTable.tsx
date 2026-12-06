/**
 * The filterable, paginated runs table over the runs index (`GET /api/runs`), newest
 * first. Its page is the caller's scope: the caller's own rows whole, every other row
 * it may read as its facts alone. A row that carries a trace drills into it via the
 * URL. Export CSV downloads the same filters' rows (`GET /api/runs/export`); an export
 * the server refuses shows the server's text beside the button.
 */
import {
  Button,
  Card,
  downloadBlob,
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
  useApi,
  useAppNavigate,
} from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { FilterBar } from './FilterBar';
import { mergeSearch, narrowsRuns, type ObservabilitySearch, runsQuery } from './filters';
import { RUN_COLUMNS, RunRow } from './RunRow';
import { RunsPagination } from './RunsPagination';
import { type RunsListing, useRunsListing } from './useRunsListing';

/** What an empty page of the caller's scope reads. */
export const NO_RUNS_TEXT = 'No runs you may read.';

/** What a page the caller's own filter left empty reads. */
export const NO_MATCHING_RUNS_TEXT = 'No runs match the current filters.';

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
  onOpen,
}: {
  readonly runs: RunsListing;
  readonly onOpen: (traceId: string) => void;
}): ReactNode {
  const { query, items, filter } = runs;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
      {query.isError && !query.isFetchNextPageError ? (
        // A background refetch failed while pages are retained (a Load-more failure
        // gets its own retry in RunsPagination, so it is excluded here).
        <div
          role="alert"
          style={{ display: 'flex', alignItems: 'center', gap: 'var(--tai-space-2)' }}
        >
          <span style={{ color: 'var(--tai-color-err-text)' }}>
            Could not refresh runs: {errorMessage(query.error)}
          </span>
          <Button onClick={() => void query.refetch()}>Retry</Button>
        </div>
      ) : null}
      {items.length === 0 ? (
        <EmptyState
          title="No runs"
          description={narrowsRuns(filter) ? NO_MATCHING_RUNS_TEXT : NO_RUNS_TEXT}
        />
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
                  <RunRow key={run.runId ?? `facts-${String(index)}`} run={run} onOpen={onOpen} />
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
  onOpen,
}: {
  readonly runs: RunsListing;
  readonly onOpen: (traceId: string) => void;
}): ReactNode {
  const { query } = runs;
  if (query.isPending) return <LoadingRows />;
  if (query.isLoadingError) {
    // Only the INITIAL-load failure (no pages retained) blanks the table.
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  return <LoadedRuns runs={runs} onOpen={onOpen} />;
}

export function RunsTable({ search }: { readonly search: ObservabilitySearch }): ReactNode {
  const api = useApi();
  const navigate = useAppNavigate();
  const [exportError, setExportError] = useState<string | null>(null);
  const runs = useRunsListing(search);
  const { query, filter } = runs;

  const openTrace = (traceId: string): void => {
    navigate('observability', mergeSearch(search, { trace: traceId }));
  };

  const onExport = (): void => {
    setExportError(null);
    api
      .exportRuns({ ...runsQuery(filter, new Date()), format: 'csv' })
      .then((blob) => {
        downloadBlob(blob, 'runs.csv');
      })
      .catch((error: unknown) => {
        setExportError(errorMessage(error));
      });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
      <FilterBar search={search} disabled={query.isPending} />

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
        <Button onClick={() => void query.refetch()} disabled={query.isFetching}>
          {query.isFetching ? 'Refreshing…' : 'Refresh'}
        </Button>
        <Button onClick={onExport}>Export CSV</Button>
      </div>
      {exportError !== null ? <ErrorState message={exportError} /> : null}

      <RunsResult runs={runs} onOpen={openTrace} />
    </div>
  );
}
