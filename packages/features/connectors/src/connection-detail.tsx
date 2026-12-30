/**
 * One connection of a connector on its detail: its state and account, the facts its record
 * holds (no secret is present), its sub-services, its own settings and, as buttons, its acts.
 * Its sub-services are asked whether they answer as it opens.
 */
import type { ConnectionView, ListedConnector } from '@tai42/api-client';
import {
  AlertTriangleIcon,
  Badge,
  Button,
  detailFactsOf,
  errorMessage,
  ErrorState,
  formatTimestamp,
  useApi,
  useRegisterRefreshableRead,
  valueFactsOf,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { ActButton } from './act-button';
import { ConnectionSettings, connectionSettingsSchema } from './connection-settings';
import {
  ConnectionSubServices,
  picksSubServices,
  type SubServicesEnds,
} from './connection-sub-services';
import { notAvailableLine } from './connection-text';
import type { ConnectionWords } from './connection-words';
import { FactList, FactRow } from './fact-list';
import { connectionKey } from './keys';
import { StateBadge } from './state-badge';
import { useListToolsAct, useRowActsInFlight } from './use-connection-acts';
import type { ViewActEnds } from './use-connector-acts';
import { IN_FLIGHT_WORD, type RowOffer } from './use-row-offers';

/** The sub-services that did not answer the check the connection's own read makes. */
function Unreachable({
  connection,
  connector,
}: {
  readonly connection: ConnectionView;
  readonly connector: ListedConnector;
}): ReactNode {
  const api = useApi();
  const id = connection.connection_id;
  const read = useQuery({
    queryKey: connectionKey(id),
    queryFn: ({ signal }) => api.getConnection(id, signal),
  });
  useRegisterRefreshableRead(read);
  if (read.isLoadingError) {
    return (
      <ErrorState
        message={`Could not check the sub-services: ${errorMessage(read.error)}`}
        onRetry={() => {
          void read.refetch();
        }}
      />
    );
  }
  const unreachable = read.data?.unreachable_sub_services ?? [];
  if (unreachable.length === 0) return null;
  const names = unreachable.map(
    (sub) => connector.sub_services.find((each) => each.id === sub)?.display_name ?? sub,
  );
  return (
    <div role="status" className="tai-warn-state tai-stack tai-stack-2">
      <strong className="tai-status tai-status-warn">
        <AlertTriangleIcon />
        Some sub-services did not respond
      </strong>
      <p>{`These sub-services did not answer a reachability check: ${names.join(', ')}.`}</p>
    </div>
  );
}

/** The record's facts, each by its label. */
export function ConnectionFacts({
  connection,
  connector,
}: {
  readonly connection: ConnectionView;
  readonly connector: ListedConnector;
}): ReactNode {
  const { created_at: created, credential_written_at: written } = connection;
  const way =
    connector.ways.length > 1
      ? (connector.ways.find(({ id }) => id === connection.way)?.label ?? connection.way)
      : null;
  return (
    <FactList>
      {way !== null ? <FactRow label="Way">{way}</FactRow> : null}
      {detailFactsOf(connection, connector).map(({ key, label, value }) => (
        <FactRow key={`detail-${key}`} label={label}>
          {value}
        </FactRow>
      ))}
      {valueFactsOf(connection, connector).map(({ key, label, value }) => (
        <FactRow key={`value-${key}`} label={label}>
          {value}
        </FactRow>
      ))}
      {connection.kind === 'oauth' ? (
        <FactRow label="Scopes">
          {connection.granted_scopes.length > 0 ? connection.granted_scopes.join(', ') : 'None'}
        </FactRow>
      ) : null}
      <FactRow label="Connected">{formatTimestamp(created)}</FactRow>
      {written !== created ? (
        <FactRow label="Credential renewed">{formatTimestamp(written)}</FactRow>
      ) : null}
    </FactList>
  );
}

/** A connection's state, whose account it is, and why it is not available where it is not. */
export function ConnectionHead({
  connection,
  words,
  owned,
  badge,
}: {
  readonly connection: ConnectionView;
  readonly words: ConnectionWords;
  /** Whether the session owns it: its owner alone reads the vendor line. */
  readonly owned: boolean;
  /** Whether it says that it is shared. */
  readonly badge: boolean;
}): ReactNode {
  return (
    <>
      <div className="tai-row">
        <StateBadge connection={connection} words={words} showVendorLine={owned} />
        {badge && connection.visibility === 'shared' ? (
          <Badge variant="primary">Shared</Badge>
        ) : null}
        {connection.account_identity !== null ? (
          <strong style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            {connection.account_identity}
          </strong>
        ) : null}
      </div>
      {connection.unavailable !== null ? (
        <span className="tai-status tai-status-warn">
          {notAvailableLine(connection.unavailable)}
        </span>
      ) : null}
    </>
  );
}

/** How a connection of `connector` is told from its others. */
export function connectionNameOf(connection: ConnectionView, connector: ListedConnector): string {
  return (
    connection.account_identity ??
    `${connector.display_name}, connected ${formatTimestamp(connection.created_at)}`
  );
}

export function ConnectionDetail({
  connection,
  connector,
  words,
  offer,
  mayList,
  ends,
  subServices,
}: {
  readonly connection: ConnectionView;
  readonly connector: ListedConnector;
  readonly words: ConnectionWords;
  /** What the connection offers its owner. */
  readonly offer: RowOffer;
  /** Whether it may list its connector's tools again. */
  readonly mayList: boolean;
  readonly ends: Pick<ViewActEnds, 'listTools' | 'settings'>;
  readonly subServices: SubServicesEnds;
}): ReactNode {
  const listTools = useListToolsAct(ends.listTools);
  const flying = useRowActsInFlight()(connection.connection_id);
  // The boxes themselves stand here in place of the act that opens them.
  const acts = offer.items.filter(({ id }) => id !== 'sub-services');
  const available = connection.unavailable === null;
  const settingsSchema = connectionSettingsSchema(connector);
  return (
    <div
      role="group"
      aria-label={connectionNameOf(connection, connector)}
      className="tai-stack tai-stack-3"
    >
      <ConnectionHead connection={connection} words={words} owned badge />
      <ConnectionFacts connection={connection} connector={connector} />
      {available && connector.sub_services.length > 0 ? (
        <Unreachable connection={connection} connector={connector} />
      ) : null}
      {available && picksSubServices(connector) ? (
        <ConnectionSubServices connection={connection} connector={connector} ends={subServices} />
      ) : null}
      {available && settingsSchema !== null ? (
        <ConnectionSettings
          key={connection.connection_id}
          connection={connection}
          schema={settingsSchema}
          onStarted={subServices.onStarted}
          end={ends.settings}
        />
      ) : null}
      {acts.length > 0 || mayList ? (
        <div className="tai-row">
          {acts.map((item) => {
            const act = item.id === 'share' || item.id === 'unshare' ? item.id : null;
            return (
              <ActButton
                key={item.id}
                item={item}
                pending={act !== null && flying === act}
                pendingLabel={act === null ? undefined : IN_FLIGHT_WORD[act]}
              />
            );
          })}
          {mayList ? (
            <Button
              pending={listTools.isPending}
              pendingLabel="Listing"
              onClick={() => {
                subServices.onStarted();
                listTools.mutate(connection.connection_id);
              }}
            >
              List tools again
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
