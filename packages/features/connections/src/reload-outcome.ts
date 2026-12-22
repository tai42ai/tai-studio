/** What the reload an install or an uninstall ran leaves to say. */
import {
  type FleetReportSummary,
  type MarketplaceInstallResult,
  summarizeFleetFanout,
} from '@tai42/api-client';
import { type ActEnd, type ActFailure, hasFleetOutcome } from '@tai42/studio-sdk';

type Reload = MarketplaceInstallResult['reload'];

/** A change whose write runs a reload, as the reports of that write name it. */
export type ReloadingChange = 'install' | 'add server' | 'remove server';

/** A change that went through whose reload did not reach every worker; `service` is what it changed. */
export interface ReloadShort {
  readonly kind: 'reload-short';
  readonly act: ReloadingChange;
  readonly service: string;
  readonly reload: Reload;
}

/**
 * The ends of an act whose write may run a reload: the act's own, gone through or refused with
 * `F`, and its reload's where one ran and fell short.
 */
export interface ReloadingActEnds<F> {
  readonly act: ActEnd<void, F>;
  readonly reload: ActFailure<ReloadShort>;
}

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

/** What `act` on `service`, gone through, leaves to say of the `reload` it ran; null for nothing. */
export function reloadShortOf(
  act: ReloadingChange,
  service: string,
  reload: Reload | null,
): ReloadShort | null {
  const unsettled = unsettledReload(reload);
  return unsettled === null ? null : { kind: 'reload-short', act, service, reload: unsettled };
}
