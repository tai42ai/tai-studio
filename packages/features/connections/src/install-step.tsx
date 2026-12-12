/**
 * Install and connect's Install step: read the listing's detail, install it in place
 * through the marketplace's install form, report the reload, then wait until this
 * Studio lists the connector the listing ships, and hand that connector on.
 *
 * The wait checks every 2 s and on "Check again". It gives up loudly at once when
 * the reload converged and a check made after it still misses, and otherwise after
 * {@link INSTALL_SETTLE_TIMEOUT_MS}; a wait that gave up checks no more until
 * "Check again" starts it over.
 */
import {
  type ConnectorView,
  type MarketplaceInstallResult,
  type MarketplaceSearchRow,
  summarizeFleetFanout,
} from '@tai42/api-client';
import {
  Button,
  errorMessage,
  ErrorState,
  FleetOutcomeReport,
  marketplacePluginKey,
  PluginInstallPanel,
  Spinner,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import {
  type QueryFunction,
  type QueryKey,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { CONNECTORS_KEY } from './keys';
import { listingName } from './services-panel';

/** How long the step waits for the installed connector to show before it gives up. */
export const INSTALL_SETTLE_TIMEOUT_MS = 60_000;

const SETTLE_POLL_MS = 2_000;

interface Settle {
  readonly gaveUp: boolean;
  readonly checkNow: () => void;
  readonly restart: () => void;
}

interface SettleRead<T> {
  readonly queryKey: QueryKey;
  readonly queryFn: QueryFunction<T>;
  /** Whether a read shows what the install added. */
  readonly isFound: (data: T) => boolean;
}

/**
 * The wait: its read and its clock. The read polls until it finds what the install
 * added or the wait gives up; a check is a refetch this hook started, so "a check
 * made after the reload" never counts a read that answered before it.
 */
function useSettle<T>(
  { queryKey, queryFn, isFound }: SettleRead<T>,
  converged: boolean,
): { readonly query: UseQueryResult<T>; readonly found: boolean; readonly settle: Settle } {
  const [checked, setChecked] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [round, setRound] = useState(0);
  const roundRef = useRef(0);
  const over = timedOut || (converged && checked);
  const query = useQuery({
    queryKey,
    queryFn,
    refetchInterval: ({ state }) =>
      over || (state.data !== undefined && isFound(state.data)) ? false : SETTLE_POLL_MS,
  });
  const found = query.data !== undefined && isFound(query.data);
  const { refetch } = query;

  const checkNow = useCallback((): void => {
    const started = roundRef.current;
    void refetch().then(() => {
      if (roundRef.current === started) setChecked(true);
    });
  }, [refetch]);

  useEffect(() => {
    checkNow();
  }, [checkNow, round]);

  useEffect(() => {
    if (found) return undefined;
    const timer = setTimeout(() => {
      setTimedOut(true);
    }, INSTALL_SETTLE_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [found, round]);

  useEffect(
    () => () => {
      roundRef.current += 1;
    },
    [],
  );

  const restart = useCallback((): void => {
    roundRef.current += 1;
    setChecked(false);
    setTimedOut(false);
    setRound((n) => n + 1);
  }, []);

  return { query, found, settle: { gaveUp: !found && over, checkNow, restart } };
}

function WaitView({
  name,
  missing,
  query,
  settle,
  onClose,
}: {
  name: string;
  missing: string;
  query: UseQueryResult;
  settle: Settle;
  onClose: () => void;
}): ReactNode {
  useRegisterRefreshableRead(query);
  const readFailure = query.isLoadingError ? (
    <ErrorState message={errorMessage(query.error)} />
  ) : null;
  if (settle.gaveUp) {
    return (
      <>
        {readFailure}
        <ErrorState
          message={`${name} was installed, but this server does not list ${missing} yet.`}
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
          <Button onClick={settle.restart}>Check again</Button>
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      {readFailure}
      <Spinner label={`Waiting for the workers to load ${name}…`} />
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button onClick={settle.checkNow}>Check again</Button>
      </div>
    </>
  );
}

function ConnectorWait({
  name,
  connectorId,
  converged,
  onReady,
  onClose,
}: {
  readonly name: string;
  readonly connectorId: string;
  readonly converged: boolean;
  readonly onReady: (connector: ConnectorView) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const [handedOn, setHandedOn] = useState(false);
  const { query, found, settle } = useSettle(
    {
      queryKey: CONNECTORS_KEY,
      queryFn: ({ signal }) => api.listConnectors(signal),
      isFound: (data) => data.connectors.some((connector) => connector.id === connectorId),
    },
    converged,
  );
  const connector = query.data?.connectors.find((candidate) => candidate.id === connectorId);
  useEffect(() => {
    if (connector !== undefined && !handedOn) {
      setHandedOn(true);
      onReady(connector);
    }
  }, [connector, handedOn, onReady]);

  if (found) return null;
  return (
    <WaitView name={name} missing={connectorId} query={query} settle={settle} onClose={onClose} />
  );
}

export function InstallStep({
  listing,
  onReady,
  onFailed,
  onClose,
}: {
  readonly listing: MarketplaceSearchRow;
  /** The installed listing's connector, once this Studio lists it. */
  readonly onReady: (connector: ConnectorView) => void;
  /** The install's refusal, whatever became of this step; the step shows it itself while mounted. */
  readonly onFailed: (error: unknown) => void;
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
  const connectorId = listing.connectors[0]?.connector ?? null;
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
        }}
        onFailed={onFailed}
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
          onReady={onReady}
          onClose={onClose}
        />
      )}
    </div>
  );
}
