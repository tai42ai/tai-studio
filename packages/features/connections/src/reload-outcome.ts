/** What the reload an install or an uninstall ran leaves to say. */
import {
  type FleetReportSummary,
  isFleetReportFailure,
  type MarketplaceInstallResult,
  summarizeFleetFanout,
} from '@tai42/api-client';

export interface ReloadOutcome {
  readonly summary: FleetReportSummary | null;
  /** Every worker runs the change and the config store released its write: nothing is left to report. */
  readonly settled: boolean;
}

export function reloadOutcome(reload: MarketplaceInstallResult['reload']): ReloadOutcome {
  const summary = summarizeFleetFanout(reload);
  return {
    summary,
    settled: !isFleetReportFailure(summary) && reload.awaiting_respawn.length === 0,
  };
}
