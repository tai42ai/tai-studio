/**
 * The wait after an install, until this Studio lists the connector the install added,
 * which it then hands on.
 *
 * The wait checks every 2 s and on "Check again". It gives up loudly at once when
 * the reload converged and a check made after it still misses, and otherwise after
 * {@link INSTALL_SETTLE_TIMEOUT_MS}; a wait that gave up checks no more until
 * "Check again" starts it over.
 */
import type { ListedConnector } from '@tai42/api-client';
import {
  Button,
  errorMessage,
  ErrorState,
  Spinner,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import {
  type QueryFunction,
  type QueryKey,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { connectorsKey } from './keys';

/** How long the wait holds for the installed connector to show before it gives up. */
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

export function ConnectorWait({
  name,
  connectorId,
  converged,
  onReady,
  onClose,
}: {
  /** What was installed, as the person reads it. */
  readonly name: string;
  readonly connectorId: string;
  /** Whether the install's reload reached every worker. */
  readonly converged: boolean;
  /** The connector, once this Studio lists it. */
  readonly onReady: (connector: ListedConnector) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const [handedOn, setHandedOn] = useState(false);
  const { query, found, settle } = useSettle(
    {
      queryKey: connectorsKey,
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
