/**
 * Display formatters. Where a value may be missing it reads as the placeholder, never as "NaN",
 * "null" or a misleading "0"; zero is a real value (a run can genuinely cost $0).
 */
import { formatInstant } from './format-instant';

export const EMPTY_PLACEHOLDER = '—';

function isMissing(value: number | null | undefined): value is null | undefined {
  return value === null || value === undefined || Number.isNaN(value);
}

/** "840ms" under a second, "1.2s" from there up. */
export function formatLatencyMs(value: number | null | undefined): string {
  if (isMissing(value)) return EMPTY_PLACEHOLDER;
  if (value < 1000) return `${String(Math.round(value))}ms`;
  return `${(value / 1000).toFixed(1)}s`;
}

/** "$0.0042" under a cent, "$0.840" under a dollar, "$12.40" from there up. */
export function formatCost(value: number | null | undefined): string {
  if (isMissing(value)) return EMPTY_PLACEHOLDER;
  if (value === 0) return '$0';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  if (value < 1) return `$${value.toFixed(3)}`;
  return `$${value.toFixed(2)}`;
}

/** A whole count, grouped in the viewer's locale. */
export function formatTokenCount(value: number | null | undefined): string {
  if (isMissing(value)) return EMPTY_PLACEHOLDER;
  return value.toLocaleString();
}

/** An ISO-8601 instant in the viewer's locale; an unparseable value is shown verbatim. */
export function formatTimestamp(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return EMPTY_PLACEHOLDER;
  return formatInstant(value);
}

/** A size in bytes: "5 B", "1.5 KB", "2.0 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
