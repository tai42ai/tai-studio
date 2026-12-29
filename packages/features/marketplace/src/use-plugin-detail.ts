/** The plugin-detail state machine: the detail/installed/advisory reads, the
 * open dialog, and what a landed action leaves. Each action's write runs inside its
 * dialog; the host hears back here. */
import type { MarketplaceInstallResult, MarketplaceUninstallResult } from '@tai42/api-client';
import {
  connectionsKey,
  connectorsKey,
  featureDisabledMessage,
  installedMarketplacePluginsKey,
  isFeatureDisabled,
  marketplacePluginKey,
  type RefreshableRead,
  useApi,
  useCapabilities,
  useOpenDialog,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { marketplaceAdvisoriesKey } from './keys';
import {
  type ActionDialog,
  type ActionResult,
  type ActiveAction,
  connectorsOfPlugin,
  revokeLines,
} from './plugin-detail-data';
import type { ActionEnds } from './use-action-ends';

/**
 * The host side of every action: each success hands the page its receipt and invalidates the
 * whole query cache — a pip install/uninstall + reload can stale ANY server-derived
 * read. The store-off refusal message reads the last failure, wherever it landed.
 */
function usePluginActions(ends: ActionEnds) {
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<unknown>(null);

  const landed = (receipt: ActionResult): void => {
    setFailure(null);
    ends.landed(receipt);
    void queryClient.invalidateQueries();
  };
  const onInstallSuccess = (
    receipt: MarketplaceInstallResult,
    verb: string,
    write: ActionResult['write'],
  ): void => {
    landed({
      verb,
      write,
      ref: receipt.ref,
      version: receipt.version,
      notes: receipt.notes,
      advisories: receipt.advisories,
      routes: receipt.routes,
      reload: receipt.reload,
      connectorsEnded: [],
    });
  };

  // The marketplace install store is unconfigured: an install/update/uninstall
  // answered with a 501 `marketplace-not-configured`. The muted OFF note replaces the
  // write buttons; browse/detail reads never need the store, so they stay untouched.
  const storeRefusalMessage = isFeatureDisabled(failure) ? featureDisabledMessage(failure) : null;

  return {
    onInstalled: (receipt: MarketplaceInstallResult) => {
      onInstallSuccess(receipt, 'Installed', 'install');
    },
    onUpdated: (receipt: MarketplaceInstallResult) => {
      onInstallSuccess(receipt, 'Updated', 'update');
    },
    onUninstalled: (receipt: MarketplaceUninstallResult) => {
      landed({
        verb: 'Uninstalled',
        write: 'uninstall',
        ref: receipt.ref,
        version: null,
        notes: receipt.notes,
        advisories: [],
        routes: [],
        reload: receipt.reload,
        connectorsEnded: receipt.connectors_ended,
      });
    },
    onFailed: setFailure,
    /** Forget the failure a dialog recorded, on its close. */
    resetFailure: () => {
      setFailure(null);
    },
    storeRefusalMessage,
  };
}

/** What the uninstall of a plugin revokes, as its confirm reads it. */
export interface UninstallEnds {
  /** A line per connector of the plugin with a connection to revoke; `null` until they are read. */
  readonly lines: readonly string[] | null;
  /** The opening read that failed, `null` while none has. */
  readonly failed: RefreshableRead | null;
  readonly reads: readonly RefreshableRead[];
}

/** Reads what the uninstall of the plugin `name` revokes; the connections only where it ships a connector. */
export function useUninstallEnds(name: string): UninstallEnds {
  const api = useApi();
  const { state } = useCapabilities();
  const connectors = useQuery({
    queryKey: connectorsKey,
    queryFn: ({ signal }) => api.listConnectors(signal),
  });
  const shipped =
    connectors.data === undefined ? null : connectorsOfPlugin(connectors.data.connectors, name);
  const shipsOne = shipped !== null && shipped.length > 0;
  const connections = useQuery({
    queryKey: connectionsKey,
    queryFn: ({ signal }) => api.listConnections(signal),
    enabled: shipsOne,
  });
  const reads = shipsOne ? [connectors, connections] : [connectors];

  let lines: readonly string[] | null = null;
  if (shipped !== null && !shipsOne) lines = [];
  else if (shipped !== null && connections.data !== undefined) {
    lines = revokeLines(state, shipped, connections.data.items);
  }
  return { lines, failed: reads.find((read) => read.isLoadingError) ?? null, reads };
}

export function usePluginDetail(refValue: string, ends: ActionEnds) {
  const api = useApi();
  const dialogs = useOpenDialog<ActionDialog>();

  const slash = refValue.indexOf('/');
  const namespace = slash >= 0 ? refValue.slice(0, slash) : '';
  const name = slash >= 0 ? refValue.slice(slash + 1) : '';

  const detailQuery = useQuery({
    queryKey: marketplacePluginKey(refValue),
    queryFn: ({ signal }) => api.getMarketplacePlugin(namespace, name, signal),
    enabled: slash >= 0,
  });
  const installedQuery = useQuery({
    queryKey: installedMarketplacePluginsKey,
    queryFn: ({ signal }) => api.listInstalledMarketplacePlugins(signal),
    enabled: slash >= 0,
  });
  const advisoriesQuery = useQuery({
    queryKey: marketplaceAdvisoriesKey,
    queryFn: ({ signal }) => api.getMarketplaceAdvisories(signal),
    enabled: slash >= 0,
  });

  const actions = usePluginActions(ends);

  return {
    slash,
    name,
    detailQuery,
    installedQuery,
    advisoriesQuery,
    actions,
    dialogs,
    openAction: (kind: ActiveAction): void => {
      ends.lineEnds.opened();
      dialogs.open({ kind });
    },
  };
}
