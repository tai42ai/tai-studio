/**
 * TanStack Query keys for the Connectors screen. Centralised so the queries and
 * the mutations that invalidate them can never drift apart.
 */
import { connectionsKey, connectorsKey } from '@tai42/studio-sdk';

export { connectionsKey, connectorsKey };

/**
 * The marketplace listings the screen offers to install. A key matches every key it
 * begins, so this one sits outside {@link connectionsKey}: an act on a connection
 * changes no listing.
 */
export const connectableListingsKey = ['marketplace', 'connectable-listings'] as const;

/** Every connector's detail: each act on connectors reads the open one again with the list. */
export const connectorDetailsKey = [...connectorsKey, 'detail'] as const;

/** The key for one connector's detail. */
export function connectorKey(id: string): readonly [...typeof connectorDetailsKey, string] {
  return [...connectorDetailsKey, id];
}

/** The key for a single connection's record. */
export function connectionKey(id: string): readonly ['connection', string] {
  return ['connection', id];
}

/** The key for what the credentials dialog reads of the connector `connectorId`. */
export function vendorAppKey(connectorId: string): readonly ['connector-vendor-app', string] {
  return ['connector-vendor-app', connectorId];
}

/** What the edit of the custom connector `connectorId` opens on. */
export function connectorEditKey(connectorId: string): readonly ['connector-edit', string] {
  return ['connector-edit', connectorId];
}

/** The key for the stored client alone; an act on {@link vendorAppKey} reads it again too. */
export function storedClientKey(connectorId: string): readonly [string, string, 'stored'] {
  return [...vendorAppKey(connectorId), 'stored'];
}
