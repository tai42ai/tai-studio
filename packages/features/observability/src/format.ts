import { formatCost, formatLatencyMs, formatTokenCount } from '@tai42/studio-sdk';

/** A short numeric label for a chart axis/tooltip, keyed by the plotted metric. */
export function formatMetricValue(metric: string, value: number): string {
  switch (metric) {
    case 'cost':
      return formatCost(value);
    case 'avgLatencyMs':
      return formatLatencyMs(value);
    case 'totalTokens':
    case 'runs':
    default:
      return formatTokenCount(value);
  }
}
