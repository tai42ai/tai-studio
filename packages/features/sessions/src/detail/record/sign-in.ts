/** Which connection a session's turns sign in with, read from the kinds and the connections. */
import type { AgentKindListing, ConnectionView } from '@tai42/api-client';

/** The connector the kind signs in through; `null` where it names none or is not installed. */
export function signInConnectorOf(kinds: AgentKindListing, kind: string): string | null {
  return kinds.items.find((entry) => entry.name === kind)?.signin_connector ?? null;
}

/**
 * The caller's own connection of the connector: a private one, and of several the one that holds
 * the connector's slot.
 */
export function ownConnectionOf(
  connections: readonly ConnectionView[],
  connector: string,
): ConnectionView | undefined {
  const own = connections.filter(
    (connection) => connection.visibility === 'private' && connection.connector_id === connector,
  );
  return own.find((connection) => connection.holds_slot === true) ?? own[0];
}
