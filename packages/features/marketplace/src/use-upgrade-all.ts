/**
 * The marketplace page's "Upgrade all": the page holds the run, so its per-plugin results and
 * its refusal outlive the Installed tab, and a second run is not offered while one is running.
 */
import type { MarketplaceUpgradeAllResult } from '@tai42/api-client';
import { useApi } from '@tai42/studio-sdk';
import { useMutation, type UseMutationResult, useQueryClient } from '@tanstack/react-query';

export type UpgradeAll = UseMutationResult<MarketplaceUpgradeAllResult, Error, void>;

export function useUpgradeAll(): UpgradeAll {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.upgradeAllMarketplacePlugins(),
    onSettled: () => {
      // The app pip-upgraded plugins and reloaded, and a run that ends in an error may
      // have landed its changes before it: tools, agents, extensions,
      // the manifest — ANY server-derived cache — may now be stale. Invalidate
      // the whole cache rather than a hand-picked subset.
      void queryClient.invalidateQueries();
    },
  });
}
