/** The plugin detail's action state, its pure version-status tiers and what an uninstall revokes. */
import type {
  ConnectionView,
  ConnectorView,
  ListedConnector,
  MarketplaceInstallResult,
  MarketplaceUninstallResult,
} from '@tai42/api-client';
import {
  type CapabilityState,
  countedNoun,
  othersToldNote,
  standingConnectionsOf,
} from '@tai42/studio-sdk';

/** The writes the detail offers, each run from its own dialog. */
export type ActiveAction = 'install' | 'update' | 'uninstall';

/** The dialog the detail holds open. */
export interface ActionDialog {
  readonly kind: ActiveAction;
}

/** The last completed action's receipt, rendered as an inline success line. */
export interface ActionResult {
  readonly verb: string;
  // The write the receipt's fleet report names, as a failure of the same write names it.
  readonly write: ActiveAction;
  readonly ref: string;
  readonly version: string | null;
  readonly notes: readonly string[];
  readonly advisories: MarketplaceInstallResult['advisories'];
  // The routes the install/update mounted — what was opened where. Empty for an
  // uninstall and for a plugin that registers none.
  readonly routes: MarketplaceInstallResult['routes'];
  // The config reload the action ran; `null` for an uninstall that removed no
  // manifest entry.
  readonly reload: MarketplaceInstallResult['reload'] | null;
  // The connectors an uninstall ended; empty for an install and an update.
  readonly connectorsEnded: MarketplaceUninstallResult['connectors_ended'];
}

/** The listed connectors the plugin `name` ships: a connector's source names its plugin bare, with no namespace. */
export function connectorsOfPlugin(
  connectors: readonly ListedConnector[],
  name: string,
): ConnectorView[] {
  return connectors.filter(
    (connector): connector is ConnectorView =>
      connector.source.kind === 'marketplace' && connector.source.plugin === name,
  );
}

/** What an uninstall says of the connections it revokes, a line per connector of `shipped` that has one. */
export function revokeLines(
  state: CapabilityState,
  shipped: readonly ConnectorView[],
  connections: readonly ConnectionView[],
): string[] {
  return shipped.flatMap((connector) => {
    const { total, others } = standingConnectionsOf(state, connector, connections);
    if (total === 0) return [];
    return [
      `This revokes ${countedNoun(total, connector.noun)} of ${connector.display_name}${othersToldNote(others)}.`,
    ];
  });
}

/**
 * Map a version's lifecycle status to a badge tier: published is a success,
 * scan_failed / killed are terminal failures (danger), and pending / validating
 * are in-progress states (warning, not a failure). Any unknown status falls back
 * to neutral.
 */
export function versionStatusVariant(status: string): string {
  switch (status) {
    case 'published':
      return 'success';
    case 'scan_failed':
    case 'killed':
      return 'danger';
    case 'pending':
    case 'validating':
      return 'warning';
    default:
      return 'neutral';
  }
}
