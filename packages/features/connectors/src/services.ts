/**
 * The Connectors screen's model, pure: which connections are whose, which of them serves the
 * caller, the record a connector's Connect opens Reconnect over, the shared connection a share
 * replaces, the marketplace listings an administrator may install and connect, whether a
 * Connect may be offered, and the names a row shows.
 */
import {
  apiRoutes,
  type ConnectionView,
  type ConnectorTypeView,
  type ConnectorView,
  type ListedConnector,
  type MarketplaceSearchRow,
} from '@tai42/api-client';
import {
  type CapabilityState,
  coversOwnerAct,
  coversWrite,
  ownConnectionOf,
  ownsRecord,
} from '@tai42/studio-sdk';

import type { ConnectSubject } from './use-connect-flow';

/** A connector a person made, with whom it is shared. */
export type CustomConnector = ConnectorView & {
  readonly source: Extract<ConnectorView['source'], { kind: 'custom' }>;
};

/** Whether `connector` is one a person made, in the caller's reach. */
export function isCustom(connector: ListedConnector): connector is CustomConnector {
  return !('connectable' in connector) && connector.source.kind === 'custom';
}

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

/** The caller's own connections of the connector `connectorId`, private or shared by them, in read order. */
export function ownConnectionsOf(
  state: CapabilityState,
  connections: readonly ConnectionView[],
  connectorId: string,
): readonly ConnectionView[] {
  return connections.filter(
    (connection) => connection.connector_id === connectorId && ownsRecord(state, connection.owner),
  );
}

/** The connections of the connector `connectorId` shared with the deployment, in read order. */
export function sharedConnectionsOf(
  connections: readonly ConnectionView[],
  connectorId: string,
): readonly ConnectionView[] {
  return connections.filter(
    ({ connector_id: id, visibility }) => id === connectorId && visibility === 'shared',
  );
}

/** The connection the deployment shares for the `one` connector `connectorId`, or `null`. */
export function sharedSlotOf(
  connections: readonly ConnectionView[],
  connectorId: string,
): ConnectionView | null {
  return (
    sharedConnectionsOf(connections, connectorId).find(({ holds_slot: holds }) => holds === true) ??
    null
  );
}

/**
 * The record a Connect of `connector` reconnects, or `null` where it makes a new
 * connection. A `one` connector reconnects the caller's own connection of it among
 * `connections`, private or shared by them, where they have one. A `many` connector always
 * connects anew.
 */
export function reconnectTargetOf(
  state: CapabilityState,
  connector: ListedConnector,
  connections: readonly ConnectionView[],
): ConnectionView | null {
  if (connector.cardinality !== 'one') return null;
  return ownConnectionOf(state, connections, connector.id);
}

/**
 * The subject a Connect of `connector` opens: Reconnect over {@link reconnectTargetOf}'s
 * record where there is one, so the person is never sent to a connect the server refuses.
 */
export function connectSubjectOf(
  state: CapabilityState,
  connector: ListedConnector,
  connections: readonly ConnectionView[],
): ConnectSubject {
  const record = reconnectTargetOf(state, connector, connections);
  return record === null
    ? { mode: 'connect', connector }
    : { mode: 'reconnect', connector, connection: record };
}

/**
 * Whether the session may be offered a reconnect of `connection`: its owner's alone, where
 * their access reaches the route, and never of one unavailable to them.
 */
export function mayReconnect(state: CapabilityState, connection: ConnectionView): boolean {
  return (
    connection.unavailable === null &&
    coversOwnerAct(state, connection.owner, apiRoutes.post_api_connections_connection_id_reconnect)
  );
}

/** Whether the session may be offered `subject`: its access reaches what the subject's dialog sends. */
export function mayOffer(state: CapabilityState, subject: ConnectSubject): boolean {
  if (subject.mode === 'reconnect') return mayReconnect(state, subject.connection);
  const { path, method } = apiRoutes.post_api_connections_start;
  return coversWrite(state, path, method);
}

/** Whether a connection serves the caller now, where it is the one that would. */
export function isServed(connection: ConnectionView): boolean {
  return connection.state === 'connected' && connection.unavailable === null;
}

/**
 * Whether the caller is served a connection of `connector`: over a `one` connector the private
 * one holding its slot, else the shared one, and over a `many` connector any of them.
 */
export function isConnected(
  connector: ListedConnector,
  connections: readonly ConnectionView[],
): boolean {
  const of = connections.filter(({ connector_id: id }) => id === connector.id);
  if (connector.cardinality === 'many') return of.some(isServed);
  const slot =
    of.find(({ visibility, holds_slot: holds }) => visibility === 'private' && holds === true) ??
    sharedSlotOf(of, connector.id);
  return slot !== null && isServed(slot);
}

/**
 * Who sets the client nobody can sign in to `connector` without; `null` where a sign-in needs
 * none, or has one. `mine` is whether the caller made the connector.
 */
export function clientOwedBy(
  connector: ListedConnector,
): { readonly mine: boolean; readonly line: string } | null {
  const { source, ways, client_credentials: client } = connector;
  const owed =
    client === 'not set' &&
    ways.some(({ kind, automatic_client: automatic }) => kind === 'oauth' && automatic === 'none');
  if (!owed) return null;
  if (isCustom(connector) && connector.source.mine) {
    return { mine: true, line: 'You set client credentials before anyone can sign in.' };
  }
  const who = source.kind === 'marketplace' ? 'An administrator' : source.owner_display_name;
  return { mine: false, line: `${who} sets client credentials before anyone can sign in.` };
}

/**
 * The first act of a connector: `connect` where the caller holds no connection of it,
 * `reconnect` over a `one` connector's lapsed one, `another` beside a `many` connector's own
 * ones where every one is served, `manage` where its detail holds what is left to do, and
 * `details` for a session offered neither the connect nor that reconnect.
 */
export type PrimaryAct = 'connect' | 'reconnect' | 'another' | 'manage' | 'details';

export function primaryActOf(
  state: CapabilityState,
  connector: ListedConnector,
  connections: readonly ConnectionView[],
): PrimaryAct {
  const mayConnect = mayOffer(state, { mode: 'connect', connector });
  if (connector.cardinality === 'one') {
    const own = ownConnectionOf(state, connections, connector.id);
    if (own !== null && own.state !== 'connected' && mayReconnect(state, own)) return 'reconnect';
    if (!mayConnect) return 'details';
    return own === null ? 'connect' : 'manage';
  }
  if (!mayConnect) return 'details';
  const own = ownConnectionsOf(state, connections, connector.id);
  if (own.length === 0) return 'connect';
  return own.every(isServed) ? 'another' : 'manage';
}

/** Whether `connection` lists its connector's tools when asked: one served, of servers a connect lists. */
export function mayListTools(
  state: CapabilityState,
  connection: ConnectionView,
  connector: ListedConnector,
  types: readonly ConnectorTypeView[],
): boolean {
  const { path, method } = apiRoutes.post_api_connections_connection_id_list_tools;
  return (
    connector.sub_services.length > 0 &&
    isServed(connection) &&
    listingOf(connector, types) === 'connect' &&
    coversWrite(state, path, method)
  );
}

/**
 * The listed shared connection a share of a `one` connector's connection replaces,
 * or `null` where the share replaces none the screen lists.
 */
export function replacedSharedOf(
  connector: ListedConnector,
  shared: readonly ConnectionView[],
  sharingId: string | null,
): ConnectionView | null {
  if (connector.cardinality !== 'one') return null;
  const replaced = sharedSlotOf(shared, connector.id);
  return replaced === null || replaced.connection_id === sharingId ? null : replaced;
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

/** The name an uninstalled listing shows. */
export function listingName(listing: MarketplaceSearchRow): string {
  return listing.display_name ?? listing.name;
}

/** The service name a connection's row shows: its connector's as read, else the record's own. */
export function serviceNameOf(
  connection: ConnectionView,
  connectors: ReadonlyMap<string, ListedConnector>,
): string {
  return connectors.get(connection.connector_id)?.display_name ?? connection.connector_display_name;
}

/** Stands in a type's lines for the name of the connector's owner. */
const OWNER_DISPLAY_NAME = '<owner display name>';

/**
 * What the declaration of `connector` says to a person connecting it: its own line where the
 * caller may only connect it, else its type's, naming its owner; `null` where neither says any.
 */
export function connectLineOf(
  connector: ListedConnector,
  types: readonly ConnectorTypeView[],
): string | null {
  if ('connectable' in connector) return connector.lines.connect;
  const { source } = connector;
  if (source.kind !== 'custom') return null;
  const line = typeOf(connector, types)?.lines?.connect ?? null;
  return line?.replaceAll(OWNER_DISPLAY_NAME, () => source.owner_display_name) ?? null;
}

/** The type of the custom `connector`; `null` for a plugin's, or while the types are not read. */
export function typeOf(
  { source }: ConnectorView,
  types: readonly ConnectorTypeView[],
): ConnectorTypeView | null {
  if (source.kind !== 'custom') return null;
  return types.find((type) => type.id === source.type) ?? null;
}

/** What lists the tools of `connector`'s servers; `null` while its type is not read. */
function listingOf(
  connector: ListedConnector,
  types: readonly ConnectorTypeView[],
): ConnectorTypeView['listing'] | null {
  if ('connectable' in connector) return connector.listing;
  if (connector.source.kind === 'marketplace') return 'connect';
  return typeOf(connector, types)?.listing ?? null;
}

/** The connectors by id. */
export function connectorsById(
  connectors: readonly ListedConnector[],
): ReadonlyMap<string, ListedConnector> {
  return new Map(connectors.map((connector) => [connector.id, connector]));
}
