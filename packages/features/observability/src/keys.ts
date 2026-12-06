/**
 * TanStack Query keys for the observability surfaces. Each key embeds the exact
 * params it queries with, so a filter/tab/granularity change is a new cache entry
 * (and a re-fetch) rather than a stale render.
 */
import type { MetricsQuery } from '@tai42/api-client';

import type { RunsFilter } from './filters';

export const metricsKey = (params: MetricsQuery) => ['observability', 'metrics', params] as const;

export const runsKey = (filter: RunsFilter) => ['observability', 'runs', filter] as const;

export const traceKey = (traceId: string) => ['observability', 'trace', traceId] as const;

export const resolvedKey = (traceId: string, spanId: string, field: 'input' | 'output') =>
  ['observability', 'resolved', traceId, spanId, field] as const;
