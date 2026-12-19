/**
 * TanStack Query keys for the Connections screen. Centralised so the queries and
 * the mutations that invalidate them can never drift apart.
 */
export const CONNECTORS_KEY = ['connectors'] as const;

/** The connections the caller reads, read by the sessions feature too. */
export { connectionsKey } from '@tai42/studio-sdk';

/**
 * The marketplace listings the screen offers to install. A key matches every key it
 * begins, so this one sits outside {@link connectionsKey}: an act on a connection
 * changes no listing.
 */
export const CONNECTABLE_LISTINGS_KEY = ['marketplace', 'connectable-listings'] as const;

/** The key for a single connection's record. */
export function connectionKey(id: string): readonly ['connection', string] {
  return ['connection', id];
}

/** The key for what the credentials dialog reads of the connector `connectorId` of `item`. */
export function vendorAppKey(
  item: string,
  connectorId: string,
): readonly ['marketplace', 'vendor-app', string, string] {
  return ['marketplace', 'vendor-app', item, connectorId];
}
