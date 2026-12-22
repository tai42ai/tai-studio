/** Whether a config change's fleet outcome holds anything to report. */
import type { FleetReportSummary } from '@tai42/api-client';

import type { RecycleRollSectionProps } from './recycle-roll';

/**
 * Whether the change left a worker unconverged, a write span unreleased or a worker awaiting a
 * respawn, or ran a roll. A door that keeps a report only while it says something asks this.
 */
export function hasFleetOutcome(
  summary: FleetReportSummary | null,
  recycle: RecycleRollSectionProps['roll'] | null,
): boolean {
  if (recycle !== null) return true;
  if (summary === null) return false;
  return (
    summary.status !== 'converged' ||
    summary.spanReleaseError !== null ||
    summary.awaiting.length > 0
  );
}
