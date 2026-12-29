/** Which of the caller's connections stands for a connector. */
import type { ConnectionView } from '@tai42/api-client';

import { type CapabilityState, ownsRecord } from './hooks/useCapabilities';

/**
 * The caller's own connection of the connector `connectorId`, private or shared by them: of
 * several one whose `holds_slot` is `true`, and of those left the private one, else the first in
 * read order; `null` where they have none.
 */
export function ownConnectionOf(
  state: CapabilityState,
  connections: readonly ConnectionView[],
  connectorId: string,
): ConnectionView | null {
  const own = connections.filter(
    (connection) =>
      connection.connector_id === connectorId &&
      (connection.visibility === 'private' || ownsRecord(state, connection.owner)),
  );
  const holders = own.filter((connection) => connection.holds_slot === true);
  const standing = holders.length > 0 ? holders : own;
  return standing.find((connection) => connection.visibility === 'private') ?? standing[0] ?? null;
}
