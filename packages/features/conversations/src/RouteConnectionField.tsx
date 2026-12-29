/**
 * The route form's "Connection" field: the account a route answers from, on a channel whose
 * accounts are connected with a connector. It picks among the connections of that connector
 * the caller reads that are not revoked and name an account, and keeps a stored connection
 * the list does not offer as one flagged option.
 */
import type { ConnectionView, ListedConnector } from '@tai42/api-client';
import {
  AppLink,
  Badge,
  CONNECTION_STATE_LABEL,
  connectorNounOf,
  detailFactsOf,
  errorMessage,
  ErrorState,
  Field,
  isForbiddenError,
  Select,
  type SelectOption,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { type ReactNode, useId } from 'react';

import type { RoutePickers } from './use-route-pickers';

const FORBIDDEN_NOTE =
  'This session cannot list connections. Picking one needs read access to GET /api/connections; ask an administrator to grant it.';

/** The account a route answers from: a connection and the identity it answers as. */
export interface RouteAccount {
  readonly connection_id: string;
  readonly our_identity: string;
}

export interface RouteConnectionFieldProps {
  readonly channel: string;
  readonly connectorId: string;
  readonly connections: RoutePickers['connections'];
  /** The connectors read, for what a connection is called and its details' labels. */
  readonly connectors: RoutePickers['connectors'];
  /** The picked or stored account, `undefined` while there is none. */
  readonly value: RouteAccount | undefined;
  readonly onPick: (account: RouteAccount) => void;
  readonly error: string | undefined;
}

function optionLabel(
  identity: string,
  connection: ConnectionView,
  connector: ListedConnector | null,
): string {
  return [
    identity,
    ...detailFactsOf(connection, connector).map((fact) => `${fact.label}: ${fact.value}`),
    CONNECTION_STATE_LABEL[connection.state],
  ].join(' · ');
}

interface PickableAccount extends RouteAccount {
  readonly label: string;
}

function pickableAccounts(
  connections: readonly ConnectionView[],
  connectorId: string,
  connector: ListedConnector | null,
): PickableAccount[] {
  return connections.flatMap((connection) => {
    const { account_identity: identity, connection_id } = connection;
    if (connection.connector_id !== connectorId || connection.state === 'revoked') return [];
    if (identity === null) return [];
    const label = optionLabel(identity, connection, connector);
    return [{ connection_id, our_identity: identity, label }];
  });
}

function useAccountReads({
  connections,
  connectors,
}: Pick<RouteConnectionFieldProps, 'connections' | 'connectors'>) {
  const refused = connections.isError && isForbiddenError(connections.error);
  const connectorsRefused = connectors.isError && isForbiddenError(connectors.error);
  useRegisterRefreshableRead({
    isRefetchError: connections.isRefetchError && !refused,
    error: connections.error,
    refetch: connections.refetch,
  });
  useRegisterRefreshableRead({
    isRefetchError: connectors.isRefetchError && !connectorsRefused,
    error: connectors.error,
    refetch: connectors.refetch,
  });
  const failed =
    connections.isLoadingError && !refused
      ? connections
      : connectors.isLoadingError && !connectorsRefused
        ? connectors
        : undefined;
  const pending = connections.isPending || connectors.isPending;
  const listed = refused || pending ? undefined : connections.data?.items;
  return { refused, failed, pending, listed };
}

function EmptyNote({ nouns, channel }: { readonly nouns: string; readonly channel: string }) {
  return (
    <p role="status" className="tai-muted" style={{ margin: 0 }}>
      You have no {nouns} on {channel}. Connect one on the{' '}
      <AppLink to="connectors" className="tai-link">
        Connectors screen
      </AppLink>
      .
    </p>
  );
}

/** The options: a stored account the list does not offer, flagged once it loaded, then the list. */
function accountOptions(
  stored: RouteAccount | undefined,
  unlisted: boolean,
  accounts: readonly PickableAccount[],
): SelectOption[] {
  const options = accounts.map(({ connection_id, label }) => ({ value: connection_id, label }));
  if (stored === undefined || options.some(({ value }) => value === stored.connection_id)) {
    return options;
  }
  const label = unlisted ? `${stored.our_identity} (not available)` : stored.our_identity;
  return [{ value: stored.connection_id, label }, ...options];
}

/** The stored account the loaded list does not offer: the flag, and why it is not offered. */
function UnlistedNote({ id, identity }: { readonly id: string; readonly identity: string }) {
  return (
    <p id={id} className="tai-field-hint" style={{ margin: 0 }}>
      <Badge variant="warning">not available</Badge>{' '}
      {`${identity} is not one you can pick: it is revoked, gone, or another person's.`}
    </p>
  );
}

/** What the loaded list offers for the picked connector, and whether it lacks the stored account. */
function accountList(
  connections: readonly ConnectionView[],
  connectorId: string,
  connector: ListedConnector | null,
  stored: RouteAccount | undefined,
) {
  const accounts = pickableAccounts(connections, connectorId, connector);
  const unlisted =
    stored !== undefined &&
    !accounts.some(({ connection_id }) => connection_id === stored.connection_id);
  return { accounts, unlisted, empty: accounts.length === 0 };
}

/** The list before it is known, or where the session may not read it. */
const NO_LIST = { accounts: [], unlisted: false, empty: false } as const;

export function RouteConnectionField({
  channel,
  connectorId,
  connections,
  connectors,
  value,
  onPick,
  error,
}: RouteConnectionFieldProps): ReactNode {
  const unlistedId = useId();
  const { refused, failed, pending, listed } = useAccountReads({ connections, connectors });
  const connector = connectors.data?.connectors.find(({ id }) => id === connectorId) ?? null;
  const noun = connectorNounOf(connector);
  const description = `The ${noun.one} this route answers from: one of yours, or one shared with everyone.`;
  if (failed !== undefined) {
    return (
      <Field label="Connection" description={description} error={error} group>
        <ErrorState message={errorMessage(failed.error)} onRetry={() => void failed.refetch()} />
      </Field>
    );
  }
  const { accounts, unlisted, empty } =
    listed === undefined ? NO_LIST : accountList(listed, connectorId, connector, value);
  const options = accountOptions(value, unlisted, accounts);
  return (
    <Field label="Connection" description={description} error={error}>
      <Select
        options={options}
        value={value?.connection_id ?? ''}
        placeholder={pending ? 'Loading connections…' : 'Select a connection'}
        disabled={pending || options.length === 0}
        onValueChange={(next) => {
          const picked = accounts.find(({ connection_id }) => connection_id === next);
          if (picked === undefined) return;
          onPick({ connection_id: next, our_identity: picked.our_identity });
        }}
        aria-describedby={unlisted ? unlistedId : undefined}
      />
      {value === undefined ? null : (
        <p className="tai-muted" style={{ margin: 0 }}>
          Our identity: {value.our_identity}
        </p>
      )}
      {unlisted && value !== undefined ? (
        <UnlistedNote id={unlistedId} identity={value.our_identity} />
      ) : null}
      {empty ? <EmptyNote nouns={noun.many} channel={channel} /> : null}
      {refused ? (
        <p role="status" className="tai-muted" style={{ margin: 0 }}>
          {FORBIDDEN_NOTE}
        </p>
      ) : null}
    </Field>
  );
}
