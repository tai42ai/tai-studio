/** The connections of a connector that an act ending it would revoke, and how a count of them reads. */
import type { ConnectionView, ConnectorView } from '@tai42/api-client';

import { type CapabilityState, ownsRecord } from './hooks/useCapabilities';

/** How many, in a connector's own word: `1 account`, `2 accounts`, `no accounts`. */
export function countedNoun(count: number, noun: ConnectorView['noun']): string {
  if (count === 0) return `no ${noun.many}`;
  return `${String(count)} ${count === 1 ? noun.one : noun.many}`;
}

/** What follows a count of connections other people hold `others` of; empty where they hold none. */
export function othersNote(others: number): string {
  return others === 0 ? '' : ` (${String(others)} of other people)`;
}

/** {@link othersNote} of connections an act ends for good, whose holders are told why. */
export function othersToldNote(others: number): string {
  return others === 0 ? '' : `${othersNote(others)}, who read why on their Connectors screen`;
}

export interface StandingConnections {
  readonly total: number;
  /** How many of them other people hold. */
  readonly others: number;
}

/**
 * The connections of `connector` that are not revoked: the caller's own among `connections`, and
 * other people's as the server counts them for whoever may end the connector.
 */
export function standingConnectionsOf(
  state: CapabilityState,
  connector: ConnectorView,
  connections: readonly ConnectionView[],
): StandingConnections {
  const own = connections.filter(
    (connection) =>
      connection.connector_id === connector.id &&
      connection.state !== 'revoked' &&
      ownsRecord(state, connection.owner),
  );
  const others = connector.others_connected ?? 0;
  return { total: own.length + others, others };
}
