/** Run metrics, the runs index, trace and export sub-client. */
import { apiRoutes, buildPath } from '../generated/api-routes';
import { apiDownload } from '../http';
import type { RunOutcome } from '../schemas';
import * as s from '../schemas';
import type { Transport } from './transport';

/** The observability-metrics window + bucket size (GET query params). */
export interface MetricsQuery {
  readonly from?: string;
  readonly to?: string;
  readonly granularity?: string;
}

/** The runs index filter (`GET /api/runs`), shared by `listRuns` and the `exportRuns` download. */
export interface RunsQuery {
  readonly preset?: string;
  readonly version?: number;
  readonly principal?: string;
  readonly session?: string;
  readonly interaction?: string;
  readonly outcome?: RunOutcome;
  readonly from?: string;
  readonly to?: string;
}

/**
 * One page of the runs index; `cursor` is the prior page's `next_cursor`, absent for the
 * first page.
 */
export interface RunsPageQuery extends RunsQuery {
  readonly cursor?: string;
  readonly page_size?: number;
}

export function observabilityClient(t: Transport) {
  const { config, req } = t;
  return {
    // The monitoring-backend dashboard rollups (`GET /api/observability/metrics`),
    // a JSON aggregate distinct from any raw process-metrics text endpoint.
    getObservabilityMetrics: (params: MetricsQuery = {}, signal?: AbortSignal) =>
      req(apiRoutes.get_api_observability_metrics.path, s.dashboardMetrics, {
        query: { from: params.from, to: params.to, granularity: params.granularity },
        signal,
      }),
    listRuns: (params: RunsPageQuery = {}, signal?: AbortSignal) =>
      req(apiRoutes.get_api_runs.path, s.runsPage, { query: { ...params }, signal }),
    // What the monitoring backend serves: the metrics measures and dimensions.
    getObservabilityCapabilities: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_observability_capabilities.path, s.observabilityCapabilities, {
        signal,
      }),
    getRunTrace: (traceId: string, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_observability_runs_trace_id_trace.path, { trace_id: traceId }),
        s.runTrace,
        { signal },
      ),
    // The run's span tree without span inputs/outputs.
    getRunTraceOutline: (traceId: string, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_observability_runs_trace_id_trace_outline.path, {
          trace_id: traceId,
        }),
        s.runTraceOutline,
        {
          signal,
        },
      ),
    // One span field with every record reference resolved; `pointer` is an RFC 6901
    // JSON pointer into the field's value (omitted or empty = the whole value).
    getResolvedSpanValue: (
      traceId: string,
      spanId: string,
      field: 'input' | 'output',
      options: { readonly pointer?: string } = {},
      signal?: AbortSignal,
    ) =>
      req(
        buildPath(apiRoutes.get_api_observability_runs_trace_id_spans_span_id_resolved.path, {
          trace_id: traceId,
          span_id: spanId,
        }),
        s.resolvedSpanValue,
        { query: { field, pointer: options.pointer === '' ? undefined : options.pointer }, signal },
      ),
    exportTrace: (
      traceId: string,
      options: { readonly resolve?: boolean } = {},
      signal?: AbortSignal,
    ): Promise<Blob> =>
      apiDownload(
        config,
        buildPath(apiRoutes.get_api_observability_runs_trace_id_trace_export.path, {
          trace_id: traceId,
        }),
        {
          query: { resolve: options.resolve ? 'true' : undefined },
          signal,
        },
      ),
    exportRuns: (
      params: RunsQuery & { format: 'csv' | 'json' },
      signal?: AbortSignal,
    ): Promise<Blob> =>
      apiDownload(config, apiRoutes.get_api_runs_export.path, { query: { ...params }, signal }),
  };
}
