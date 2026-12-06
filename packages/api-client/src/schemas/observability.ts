/** Run metrics, listing, span and trace response schemas. */
import type { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

// `byModelAvailable` is `false` when the by-model sub-query faulted, so an empty breakdown is
// distinguishable from an unavailable one.
export const dashboardMetrics = openapi.metricsResult;
export type DashboardMetrics = z.infer<typeof dashboardMetrics>;

/** One runs-index row as the caller reads it (`GET /api/runs`). */
export const run = openapi.runView;
export type Run = z.infer<typeof run>;

/** A run's outcome as the runs index records it. */
export const runOutcome = openapi.runView.shape.outcome;
export type RunOutcome = z.infer<typeof runOutcome>;

export const runsPage = openapi.runsPage;

/** The neutral span kinds the monitoring backend maps its own observation types onto. */
export const spanKind = openapi.spanOutlineView.shape.kind.unwrap().unwrap();
export type SpanKind = z.infer<typeof spanKind>;

/** One span of a run without its input and output: the light span-tree row. */
export const runSpanOutline = openapi.spanOutlineView;
export type RunSpanOutline = z.infer<typeof runSpanOutline>;

export const runSpan = openapi.spanView;
export type RunSpan = z.infer<typeof runSpan>;

/** A run's span tree (`GET /api/observability/runs/{trace}/trace/outline`). */
export const runTraceOutline = openapi.runTraceOutlineView;
export type RunTraceOutline = z.infer<typeof runTraceOutline>;

export const runTrace = openapi.runTraceView;
export type RunTrace = z.infer<typeof runTrace>;

/** What the monitoring backend serves (`GET /api/observability/capabilities`): the metrics measures and dimensions. */
export const observabilityCapabilities = openapi.observabilityCapabilities;
export type ObservabilityCapabilities = z.infer<typeof observabilityCapabilities>;

/** One span field's value with every record reference resolved. */
export const resolvedSpanValue = openapi.resolvedSpanValue;
export type ResolvedSpanValue = z.infer<typeof resolvedSpanValue>;
