/**
 * The Connections screen's model, pure: which connections each part lists, the
 * record a service's Connect opens Reconnect over, the shared connection a share
 * replaces, the marketplace listings an administrator may install and connect, and
 * the names a row shows.
 */
import type { ConnectionView, ConnectorView, MarketplaceSearchRow } from '@tai42/api-client';

import type { ConnectSubject } from './use-connect-flow';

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
 * connection. A `one` connector with a private connection of the caller's listed
 * reconnects it: the one whose `holds_slot` is `true` where one does, else any of
 * them. A `many` connector always connects anew.
 */
export function reconnectTargetOf(
  connector: ConnectorView,
  yours: readonly ConnectionView[],
): ConnectionView | null {
  if (connector.cardinality !== 'one') return null;
  const own = yours.filter((connection) => connection.connector_id === connector.id);
  return own.find((connection) => connection.holds_slot === true) ?? own[0] ?? null;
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
 * The listed shared connection a share of a `one` connector's connection replaces,
 * or `null` where the share replaces none the screen lists.
 */
export function replacedSharedOf(
  connector: ConnectorView | undefined,
  connectorId: string,
  shared: readonly ConnectionView[],
  sharingId: string | null,
): ConnectionView | null {
  if (connector?.cardinality !== 'one') return null;
  return (
    shared.find(
      (connection) =>
        connection.connector_id === connectorId && connection.connection_id !== sharingId,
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

/** The connectors by id. */
export function connectorsById(
  connectors: readonly ConnectorView[],
): ReadonlyMap<string, ConnectorView> {
  return new Map(connectors.map((connector) => [connector.id, connector]));
}

/**
 * Who acts: where access control is on, the acting principal's id (`null` for a
 * session acting as no principal, or before the session is read); where it is off,
 * no identity is checked.
 */
export type Acting =
  { readonly checked: false } | { readonly checked: true; readonly principal: string | null };

/** Whether the acting principal owns `connection`: every act on it but the read is the owner's. */
export function ownsConnection(connection: ConnectionView, acting: Acting): boolean {
  return !acting.checked || connection.owner === acting.principal;
}
