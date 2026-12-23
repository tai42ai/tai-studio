/**
 * Install and connect's Install step: read the listing's detail, install it in place
 * through the marketplace's install form, report the reload, then wait until this
 * Studio lists the connector the listing ships, and hand that connector on.
 */
import {
  type ConnectorView,
  type MarketplaceInstallResult,
  type MarketplaceSearchRow,
  summarizeFleetFanout,
} from '@tai42/api-client';
import {
  errorMessage,
  ErrorState,
  FleetOutcomeReport,
  marketplacePluginKey,
  PluginInstallPanel,
  Spinner,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { ConnectorWait } from './connector-wait';
import { type ReloadShort, reloadShortOf } from './reload-outcome';
import { connectorIdOf } from './services';
import { listingName } from './services-panel';
import type { InstallRefusal } from './use-connection-acts';

export function InstallStep({
  listing,
  onReady,
  onDone,
  onFailed,
  onReloadShort,
  onClose,
}: {
  readonly listing: MarketplaceSearchRow;
  /** The installed listing's connector, once this Studio lists it, and the reload its install ran. */
  readonly onReady: (connector: ConnectorView, reload: MarketplaceInstallResult['reload']) => void;
  /** The install went through, whatever became of this step. */
  readonly onDone: () => void;
  /** The install's refusal, whatever became of this step; the step shows it itself while mounted. */
  readonly onFailed: (refusal: InstallRefusal) => void;
  /**
   * The install went through with a reload that did not reach every worker, whatever became
   * of this step; the step reports it itself while mounted.
   */
  readonly onReloadShort: (short: ReloadShort) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const name = listingName(listing);
  const detail = useQuery({
    queryKey: marketplacePluginKey(listing.ref),
    queryFn: ({ signal }) => api.getMarketplacePlugin(listing.namespace, listing.name, signal),
  });
  const [installed, setInstalled] = useState<MarketplaceInstallResult | null>(null);
  const connectorId = connectorIdOf(listing);
  useRegisterRefreshableRead(detail);

  if (installed === null) {
    if (detail.isLoadingError) {
      return (
        <ErrorState
          message={errorMessage(detail.error)}
          onRetry={() => {
            void detail.refetch();
          }}
        />
      );
    }
    if (detail.data === undefined) return <Spinner label={`Reading ${name}`} />;
    const data = detail.data;
    return (
      <PluginInstallPanel
        refValue={listing.ref}
        version={data.latest?.version ?? null}
        detail={data}
        onInstalled={(result) => {
          setInstalled(result);
          void queryClient.invalidateQueries();
          onDone();
          const short = reloadShortOf('install', name, result.reload);
          if (short !== null) onReloadShort(short);
        }}
        onFailed={(error) => {
          onFailed({ name, error });
        }}
        onDismiss={onClose}
      />
    );
  }

  const { reload } = installed;
  const summary = summarizeFleetFanout(reload);
  const converged = summary?.status === 'converged' && reload.awaiting_respawn.length === 0;
  return (
    <div className="tai-stack">
      <FleetOutcomeReport summary={summary} recycle={reload.recycle} scope="install" />
      {connectorId === null ? (
        <ErrorState message={`${name} was installed, but its listing names no connector.`} />
      ) : (
        <ConnectorWait
          name={name}
          connectorId={connectorId}
          converged={converged}
          onReady={(connector) => {
            onReady(connector, reload);
          }}
          onClose={onClose}
        />
      )}
    </div>
  );
}
