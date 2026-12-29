/**
 * The two cards of a connector's connections on its detail: the caller's own, each with its
 * facts and acts, and the ones shared with the deployment.
 */
import type { ConnectionView, ListedConnector } from '@tai42/api-client';
import {
  Button,
  type CapabilityState,
  connectorNounOf,
  EmptyState,
  ownsRecord,
  Skeleton,
  useCapabilities,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ActButton } from './act-button';
import { ConnectionDetail, ConnectionHead, connectionNameOf } from './connection-detail';
import type { SubServicesEnds } from './connection-sub-services';
import { READ_REFUSED_LINE } from './connection-text';
import type { ConnectionWords } from './connection-words';
import { CONNECT_ANOTHER } from './connector-marks';
import { CardList, DetailCard } from './detail-card';
import { ReadFailure } from './read-failure';
import {
  mayListTools,
  mayOffer,
  ownConnectionsOf,
  sharedConnectionsOf,
  sharedSlotOf,
} from './services';
import { useIsConnectionsAdmin } from './use-connection-acts';
import type { ConnectionsReads, ReadState } from './use-connections-reads';
import type { ViewActEnds } from './use-connector-acts';
import type { RowOffer } from './use-row-offers';

export interface ConnectorConnectionsProps {
  readonly connector: ListedConnector;
  readonly reads: ConnectionsReads;
  readonly words: ConnectionWords;
  readonly offerOf: (connection: ConnectionView) => RowOffer;
  readonly ends: ViewActEnds;
  readonly subServices: SubServicesEnds;
  /** Opens the connect that makes a connection beside those there are, or the first. */
  readonly onConnect: () => void;
}

/** The connections read before it is there, or what stands in its place; `null` once it is. */
function waitingFor(state: ReadState<unknown>, many: string): ReactNode {
  switch (state.status) {
    case 'loading':
      return <Skeleton height={64} />;
    case 'refused':
      return (
        <EmptyState title={`Your ${many} are not available`} description={READ_REFUSED_LINE} />
      );
    case 'failed':
      return <ReadFailure lead={`Could not load your ${many}`} state={state} />;
    case 'ready':
      return null;
  }
}

/** What stands under the caller's own connections: the connect of one more, where one may be made. */
function moreLabel(
  connector: ListedConnector,
  own: readonly ConnectionView[],
  isAdmin: boolean,
): string | null {
  if (connector.cardinality === 'many') return CONNECT_ANOTHER;
  return isAdmin && own.every(({ visibility }) => visibility === 'shared')
    ? `Connect a private ${connector.noun.one}`
    : null;
}

export function YourConnectionsCard({
  connector,
  reads,
  words,
  offerOf,
  ends,
  subServices,
  onConnect,
}: ConnectorConnectionsProps): ReactNode {
  const { state } = useCapabilities();
  const isAdmin = useIsConnectionsAdmin();
  const { one, many } = connectorNounOf(connector);
  const noun = connector.cardinality === 'one' ? one : many;
  const mayConnect = mayOffer(state, { mode: 'connect', connector });
  let body: ReactNode;
  if (reads.connections.status !== 'ready') {
    body = waitingFor(reads.connections, many);
  } else {
    const own = ownConnectionsOf(state, reads.connections.data, connector.id);
    const types = reads.types.status === 'ready' ? reads.types.data : [];
    const label = own.length === 0 ? words.connect.act : moreLabel(connector, own, isAdmin);
    body = (
      <>
        {own.length === 0 ? (
          <p style={{ margin: 0 }}>{`You have no ${noun} for ${connector.display_name}.`}</p>
        ) : (
          <CardList>
            {own.map((connection) => (
              <li key={connection.connection_id}>
                <ConnectionDetail
                  connection={connection}
                  connector={connector}
                  words={words}
                  offer={offerOf(connection)}
                  mayList={mayListTools(state, connection, connector, types)}
                  ends={ends}
                  subServices={subServices}
                />
              </li>
            ))}
          </CardList>
        )}
        {mayConnect && label !== null ? (
          <div>
            <Button onClick={onConnect}>{label}</Button>
          </div>
        ) : null}
      </>
    );
  }
  return <DetailCard title={`Your ${noun}`}>{body}</DetailCard>;
}

/** A shared connection as anyone reads it; its owner's acts stand with their own. */
function SharedConnection({
  state,
  connection,
  connector,
  words,
}: {
  readonly state: CapabilityState;
  readonly connection: ConnectionView;
  readonly connector: ListedConnector;
  readonly words: ConnectionWords;
}): ReactNode {
  const { one } = connector.noun;
  const owned = ownsRecord(state, connection.owner);
  return (
    <div
      role="group"
      aria-label={connectionNameOf(connection, connector)}
      className="tai-stack tai-stack-2"
    >
      <ConnectionHead connection={connection} words={words} owned={owned} badge={false} />
      <span className="tai-muted">
        {`Shared by ${owned ? 'you' : connection.owner_display_name}`}
      </span>
      {!owned && connection.unavailable === null && connector.cardinality === 'one' ? (
        <span>{`Used when you have no ${one} of your own.`}</span>
      ) : null}
    </div>
  );
}

function SharedOne({
  connector,
  connections,
  words,
  offerOf,
}: Pick<ConnectorConnectionsProps, 'connector' | 'words' | 'offerOf'> & {
  readonly connections: readonly ConnectionView[];
}): ReactNode {
  const { state } = useCapabilities();
  const { one } = connector.noun;
  const shared = sharedSlotOf(connections, connector.id);
  const share = ownConnectionsOf(state, connections, connector.id)
    .filter((connection) => connection.holds_slot === true)
    .flatMap((connection) => offerOf(connection).items)
    .find(({ id }) => id === 'share');
  if (shared === null) {
    return (
      <>
        <p style={{ margin: 0 }}>{`No shared ${one}.`}</p>
        {share !== undefined ? (
          <div>
            <ActButton item={share} label="Share yours with everyone" />
          </div>
        ) : null}
      </>
    );
  }
  if (ownsRecord(state, shared.owner)) {
    return <p style={{ margin: 0 }}>{`Yours is the shared ${one}.`}</p>;
  }
  return <SharedConnection state={state} connection={shared} connector={connector} words={words} />;
}

function SharedMany({
  connector,
  connections,
  words,
}: Pick<ConnectorConnectionsProps, 'connector' | 'words'> & {
  readonly connections: readonly ConnectionView[];
}): ReactNode {
  const { state } = useCapabilities();
  const shared = sharedConnectionsOf(connections, connector.id);
  if (shared.length === 0) {
    return <p style={{ margin: 0 }}>{`No shared ${connector.noun.many}.`}</p>;
  }
  return (
    <CardList>
      {shared.map((connection) => (
        <li key={connection.connection_id}>
          <SharedConnection
            state={state}
            connection={connection}
            connector={connector}
            words={words}
          />
        </li>
      ))}
    </CardList>
  );
}

export function SharedConnectionsCard({
  connector,
  reads,
  words,
  offerOf,
}: Pick<ConnectorConnectionsProps, 'connector' | 'reads' | 'words' | 'offerOf'>): ReactNode {
  const { cardinality, noun } = connector;
  // The card above says why the connections are not there.
  if (reads.connections.status !== 'ready') return null;
  const connections = reads.connections.data;
  return (
    <DetailCard title={`Shared ${cardinality === 'one' ? noun.one : noun.many}`}>
      {cardinality === 'one' ? (
        <SharedOne
          connector={connector}
          connections={connections}
          words={words}
          offerOf={offerOf}
        />
      ) : (
        <SharedMany connector={connector} connections={connections} words={words} />
      )}
    </DetailCard>
  );
}
