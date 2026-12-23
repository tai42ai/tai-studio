/**
 * The Connections screen's model, pure: which connections each part lists, the
 * record a service's Connect opens Reconnect over, the shared connection a share
 * replaces, the marketplace listings an administrator may install and connect,
 * whether a Connect may be offered, whether an installed service carries a connector, and
 * the names a row shows.
 */
import {
  apiRoutes,
  type ConnectionView,
  type ConnectorView,
  type MarketplaceSearchRow,
} from '@tai42/api-client';
import {
  type CapabilityState,
  coversOwnerAct,
  coversWrite,
  ownConnectionOf,
} from '@tai42/studio-sdk';

import type { ConnectSubject } from './use-connect-flow';
import type { ReadState } from './use-connections-reads';

/** The connections of each part: the caller's private ones, and the deployment's shared ones. */
export interface ConnectionParts {
  readonly yours: readonly ConnectionView[];
  readonly shared: readonly ConnectionView[];
}

/** Each connection in the one part its `visibility` names, in read order. */
export function partitionConnections(connections: readonly ConnectionView[]): ConnectionParts {
  return {
    yours: connections.filter((connection) => connection.visibility === 'private'),
    shared: connections.filter((connection) => connection.visibility === 'shared'),
  };
}

/**
 * The record a Connect of `connector` reconnects, or `null` where it makes a new
 * connection. A `one` connector reconnects the caller's own connection of it, where
 * they have one. A `many` connector always connects anew.
 */
export function reconnectTargetOf(
  connector: ConnectorView,
  yours: readonly ConnectionView[],
): ConnectionView | null {
  if (connector.cardinality !== 'one') return null;
  return ownConnectionOf(yours, connector.id);
}

/**
 * The subject a Connect of `connector` opens: Reconnect over {@link reconnectTargetOf}'s
 * record where there is one, so the person is never sent to a connect the server refuses.
 */
export function connectSubjectOf(
  connector: ConnectorView,
  yours: readonly ConnectionView[],
): ConnectSubject {
  const record = reconnectTargetOf(connector, yours);
  return record === null
    ? { mode: 'connect', connector }
    : { mode: 'reconnect', connector, connection: record };
}

/**
 * Whether the session may be offered `subject`: its access reaches the route the subject's
 * dialog sends, Reconnect being the connection's owner's alone.
 */
export function mayOffer(state: CapabilityState, subject: ConnectSubject): boolean {
  if (subject.mode === 'reconnect') {
    return coversOwnerAct(
      state,
      subject.connection.owner,
      apiRoutes.post_api_connections_connection_id_reconnect,
    );
  }
  const { path, method } = apiRoutes.post_api_connections_start;
  return coversWrite(state, path, method);
}

/**
 * The listed shared connection a share of a `one` connector's connection replaces,
 * or `null` where the share replaces none the screen lists.
 */
export function replacedSharedOf(
  connector: ConnectorView,
  shared: readonly ConnectionView[],
  sharingId: string | null,
): ConnectionView | null {
  if (connector.cardinality !== 'one') return null;
  return (
    shared.find(
      (connection) =>
        connection.connector_id === connector.id && connection.connection_id !== sharingId,
    ) ?? null
  );
}

/**
 * The marketplace listings an administrator may install and connect: each listing
 * whose latest version ships a connector and which is not installed.
 */
export function connectableListings(
  listings: readonly MarketplaceSearchRow[],
  installedRefs: ReadonlySet<string>,
): MarketplaceSearchRow[] {
  return listings.filter(
    (listing) => listing.connectors.length > 0 && !installedRefs.has(listing.ref),
  );
}

/** The connector Install and connect connects of `listing`: the first it names; `null` where it names none. */
export function connectorIdOf(listing: MarketplaceSearchRow): string | null {
  return listing.connectors[0]?.connector ?? null;
}

/** The service name a connection's row shows: its connector's, else the connector id. */
export function serviceNameOf(
  connection: ConnectionView,
  connectors: ReadonlyMap<string, ConnectorView>,
): string {
  return connectors.get(connection.connector_id)?.display_name ?? connection.connector_id;
}

/** The way's label a row shows beside the service, where the connector declares several ways. */
export function wayLabelOf(
  connection: ConnectionView,
  connectors: ReadonlyMap<string, ConnectorView>,
): string | null {
  const connector = connectors.get(connection.connector_id);
  if (connector === undefined || connector.ways.length < 2) return null;
  return connector.ways.find((way) => way.id === connection.way)?.label ?? connection.way;
}

/**
 * Whether an installed service carries a connector, as the Services read says:
 * `carried`, with the connector; `uncarried`, the read answered without it; `unknown`,
 * the read has not answered (loading, failed or refused).
 */
export type Carriage =
  | { readonly status: 'carried'; readonly connector: ConnectorView }
  | { readonly status: 'uncarried' }
  | { readonly status: 'unknown' };

/** Each connector id's {@link Carriage}, read from the Services read. */
export function carriageOf(
  services: ReadState<readonly ConnectorView[]>,
): (connectorId: string) => Carriage {
  if (services.status !== 'ready') return () => ({ status: 'unknown' });
  const carried = connectorsById(services.data);
  return (connectorId) => {
    const connector = carried.get(connectorId);
    return connector === undefined ? { status: 'uncarried' } : { status: 'carried', connector };
  };
}

/** The connectors by id. */
export function connectorsById(
  connectors: readonly ConnectorView[],
): ReadonlyMap<string, ConnectorView> {
  return new Map(connectors.map((connector) => [connector.id, connector]));
}
