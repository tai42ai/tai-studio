/** The plugin-detail state machine: the detail/installed/advisory reads, the
 * open dialog, and how the last action ended. Each action's write runs inside its
 * dialog; the host hears back here. */
import type { MarketplaceInstallResult, MarketplaceUninstallResult } from '@tai42/api-client';
import {
  featureDisabledMessage,
  installedMarketplacePluginsKey,
  isFeatureDisabled,
  marketplacePluginKey,
  useApi,
  useOpenDialog,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { marketplaceAdvisoriesKey } from './keys';
import type { ActionDialog, ActionRefusal, ActionResult, ActiveAction } from './plugin-detail-data';

/**
 * The host side of every action: each success records the receipt and invalidates the
 * whole query cache — a pip install/uninstall + reload can stale ANY server-derived
 * read. A failure is said here only where its dialog is gone; the store-off refusal
 * message reads the last failure, wherever it landed.
 */
function usePluginActions() {
  const queryClient = useQueryClient();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [refusal, setRefusal] = useState<ActionRefusal | null>(null);

  const landed = (receipt: ActionResult): void => {
    setFailure(null);
    setResult(receipt);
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
      });
    },
    onFailed: setFailure,
    /** A refusal whose dialog is gone; the store's own is the store-off message. */
    onRefusedAfterClose: (refused: ActionRefusal) => {
      if (!isFeatureDisabled(refused.error)) setRefusal(refused);
    },
    /** Forget the failure a dialog recorded, on its close. */
    resetFailure: () => {
      setFailure(null);
    },
    clearRefusal: () => {
      setRefusal(null);
    },
    result,
    refusal,
    storeRefusalMessage,
  };
}

export function usePluginDetail(refValue: string) {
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

  const actions = usePluginActions();

  return {
    slash,
    detailQuery,
    installedQuery,
    advisoriesQuery,
    actions,
    dialogs,
    openAction: (kind: ActiveAction): void => {
      actions.clearRefusal();
      dialogs.open({ kind });
    },
  };
}
