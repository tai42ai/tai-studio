/**
 * Per-run trace explorer — the two-pane master/detail over one trace fetched
 * via `getRunTrace`. A summary bar (status, duration, cost, tokens, span count, and
 * the two downloads: the trace as recorded, and the trace with every record
 * reference resolved) sits above the {@link TraceWaterfall} (span tree + timeline, left) and the
 * {@link SpanDetail} (the selected span, right); the first error span — else the
 * first root — is auto-selected on open.
 *
 * Every span/trace string renders as ESCAPED text through DS components, so a
 * payload containing markup can never become an HTML sink. A trace the server answers
 * `404` for (not the caller's, or not there) renders a dedicated "not available" state
 * carrying the server's text — never a retry-forever error — while a trace with no
 * spans still shows its summary and empty waterfall.
 */
import { ApiError, type RunTrace } from '@tai42/api-client';
import {
  ArrowLeftIcon,
  Badge,
  Button,
  Card,
  Checkbox,
  downloadBlob,
  EmptyState,
  errorMessage,
  ErrorState,
  formatCost,
  formatLatencyMs,
  formatTokenCount,
  Skeleton,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, type Ref, useMemo, useState } from 'react';

import { traceKey } from './keys';
import {
  isReadNotServed,
  isReadNotSupported,
  ReadNotServedNotice,
  ReadNotSupported,
} from './read-support';
import { SpanDetail } from './SpanDetail';
import { buildTree, defaultSelectedId, traceTotals } from './trace-tree';
import { TraceWaterfall } from './TraceWaterfall';

/** True when the failure is a 404 — a trace the caller may not read or that does not exist. Retrying is futile. */
function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

const summaryBarStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-3)',
  flexWrap: 'wrap',
  padding: 'var(--tai-space-3) var(--tai-space-4)',
  borderBottom: '1px solid var(--tai-color-border)',
};

const paneRowStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'stretch',
  minHeight: '24rem',
};

const leftPaneStyle: CSSProperties = {
  flex: '1 1 22rem',
  minWidth: '18rem',
  borderRight: '1px solid var(--tai-color-border)',
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
};

const rightPaneStyle: CSSProperties = {
  flex: '1 1 20rem',
  minWidth: '16rem',
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
};

function SummaryStat({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}): ReactNode {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <span style={{ fontSize: 'var(--tai-text-xs)', color: 'var(--tai-color-text-muted)' }}>
        {label}
      </span>
      <span style={{ fontSize: 'var(--tai-text-sm)', color: 'var(--tai-color-text)' }}>
        {value}
      </span>
    </div>
  );
}

function Loaded({
  trace,
  traceId,
}: {
  readonly trace: RunTrace;
  readonly traceId: string;
}): ReactNode {
  const api = useApi();
  const [exporting, setExporting] = useState<'recorded' | 'resolved' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  // DEBUG spans (e.g. no-op fan-in stand-downs) are hidden by default so they do
  // not read as real work; the toggle reveals them without touching the raw data.
  const [showDebug, setShowDebug] = useState(false);

  const tree = useMemo(
    () => buildTree(trace.spans, { includeDebug: showDebug }),
    [trace.spans, showDebug],
  );
  // Totals read the whole trace, not the view — deliberately independent of
  // `tree` so no summary number moves when the debug toggle flips.
  const totals = useMemo(() => traceTotals(trace), [trace]);

  // Default selection (first error, else first root), re-applied whenever the
  // trace changes — derived during render, keyed by traceId — so switching runs
  // resets the selection instead of stranding the previous trace's span id.
  const [seenTrace, setSeenTrace] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  if (seenTrace !== traceId) {
    setSeenTrace(traceId);
    setSelectedId(defaultSelectedId(tree));
  }

  const selectedSpan = selectedId !== null ? (tree.byId.get(selectedId)?.span ?? null) : null;

  const onExport = (resolve: boolean): void => {
    setExporting(resolve ? 'resolved' : 'recorded');
    setExportError(null);
    (resolve ? api.exportTrace(traceId, { resolve: true }) : api.exportTrace(traceId))
      .then((blob) => {
        downloadBlob(blob, resolve ? `trace-${traceId}-resolved.json` : `trace-${traceId}.json`);
      })
      .catch((error: unknown) => {
        setExportError(errorMessage(error));
      })
      .finally(() => {
        setExporting(null);
      });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
      {exportError !== null ? <ErrorState message={exportError} /> : null}

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <div style={summaryBarStyle} data-testid="trace-summary">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--tai-space-4)',
              flexWrap: 'wrap',
            }}
          >
            {totals.status === 'error' ? (
              <Badge variant="danger">error</Badge>
            ) : (
              <Badge>no errors</Badge>
            )}
            <SummaryStat label="Duration" value={formatLatencyMs(totals.durationMs)} />
            <SummaryStat label="Cost" value={formatCost(totals.totalCost)} />
            <SummaryStat label="Tokens" value={formatTokenCount(totals.totalTokens)} />
            <SummaryStat label="Spans" value={String(totals.spanCount)} />
            {trace.tags.length > 0 ? (
              <div style={{ display: 'flex', gap: 'var(--tai-space-1)', flexWrap: 'wrap' }}>
                {trace.tags.map((tag) => (
                  <Badge key={tag}>{tag}</Badge>
                ))}
              </div>
            ) : null}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--tai-space-3)' }}>
            <Checkbox label="Show debug" checked={showDebug} onCheckedChange={setShowDebug} />
            <Button
              onClick={() => {
                onExport(false);
              }}
              disabled={exporting !== null}
              pending={exporting === 'recorded'}
              pendingLabel="Exporting"
            >
              Export trace
            </Button>
            <Button
              onClick={() => {
                onExport(true);
              }}
              disabled={exporting !== null}
              pending={exporting === 'resolved'}
              pendingLabel="Exporting"
            >
              Download resolved
            </Button>
          </div>
        </div>

        {tree.roots.length === 0 ? (
          <p
            style={{
              margin: 0,
              padding: 'var(--tai-space-4)',
              color: 'var(--tai-color-text-muted)',
            }}
          >
            This trace has no recorded spans.
          </p>
        ) : (
          <div style={paneRowStyle}>
            <div style={leftPaneStyle}>
              <TraceWaterfall tree={tree} selectedId={selectedId} onSelect={setSelectedId} />
            </div>
            <div style={rightPaneStyle}>
              <SpanDetail span={selectedSpan} traceId={traceId} />
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

export function TraceView({
  traceId,
  onBack,
  regionRef,
}: {
  readonly traceId: string;
  readonly onBack: () => void;
  /** The view whole, which takes the keyboard focus where the trace is opened on the page. */
  readonly regionRef?: Ref<HTMLElement>;
}): ReactNode {
  const api = useApi();
  const query = useQuery({
    queryKey: traceKey(traceId),
    queryFn: ({ signal }) => api.getRunTrace(traceId, signal),
  });
  // A refusal by kind keeps its own state; any other failed re-read is the page's line.
  const kinded =
    isReadNotSupported(query.error) || isReadNotServed(query.error) || isNotFound(query.error);
  useRegisterRefreshableRead({
    isRefetchError: query.isRefetchError && !kinded,
    error: query.error,
    refetch: query.refetch,
  });

  return (
    <section
      ref={regionRef}
      tabIndex={-1}
      aria-label="Trace"
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}
    >
      <div>
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeftIcon />
          Back to runs
        </Button>
      </div>
      {query.isPending ? (
        <Skeleton height={320} />
      ) : query.isLoadingError || kinded ? (
        isReadNotSupported(query.error) ? (
          <ReadNotSupported />
        ) : isReadNotServed(query.error) ? (
          <ReadNotServedNotice message={errorMessage(query.error)} />
        ) : isNotFound(query.error) ? (
          <EmptyState title="Trace not available" description={errorMessage(query.error)} />
        ) : (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        )
      ) : (
        <Loaded trace={query.data} traceId={traceId} />
      )}
    </section>
  );
}
