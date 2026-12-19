/** Which of the caller's connections stands for a connector. */
import type { ConnectionView } from '@tai42/api-client';

/**
 * The caller's own connection of the connector `connectorId`: a private one, and of several the
 * one whose `holds_slot` is `true`, else the first in read order; `null` where they have none.
 */
export function ownConnectionOf(
  connections: readonly ConnectionView[],
  connectorId: string,
): ConnectionView | null {
  const own = connections.filter(
    (connection) => connection.visibility === 'private' && connection.connector_id === connectorId,
  );
  return own.find((connection) => connection.holds_slot === true) ?? own[0] ?? null;
}
