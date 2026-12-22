/** What the reload an install or an uninstall ran leaves to say. */
import {
  type FleetReportSummary,
  type MarketplaceInstallResult,
  summarizeFleetFanout,
} from '@tai42/api-client';
import { hasFleetOutcome } from '@tai42/studio-sdk';

type Reload = MarketplaceInstallResult['reload'];

export interface ReloadOutcome {
  readonly summary: FleetReportSummary | null;
  /** Every worker runs the change and the config store released its write: nothing is left to report. */
  readonly settled: boolean;
}

export function reloadOutcome(reload: Reload): ReloadOutcome {
  const summary = summarizeFleetFanout(reload);
  return {
    summary,
    settled: !hasFleetOutcome(summary, null),
  };
}

/** The reload a change ran where it leaves something to say; null where none ran, or it settled. */
export function unsettledReload(reload: Reload | null): Reload | null {
  return reload !== null && !reloadOutcome(reload).settled ? reload : null;
}
