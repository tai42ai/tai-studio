/**
 * How the screen's reads name a connection an act names by its id: its service, and its
 * connector's words.
 */
import { type ConnectionWords, connectionWordsOf, GENERIC_WORDS } from './connection-words';
import { connectorsById, serviceNameOf } from './services';
import type { ConnectionsReads } from './use-connections-reads';

export interface ConnectionNames {
  /** The connection's service; the id where the reads do not list that connection. */
  readonly serviceOf: (connectionId: string) => string;
  /**
   * The words of the connection's connector; where the reads do not list that connection,
   * those of `connectorId`, the connector its act was made on, where that is known.
   */
  readonly wordsOf: (connectionId: string, connectorId?: string | null) => ConnectionWords;
}

export function connectionNamesOf(
  reads: Pick<ConnectionsReads, 'connectors' | 'connections' | 'signInKinds'>,
): ConnectionNames {
  const connectors = connectorsById(
    reads.connectors.status === 'ready' ? reads.connectors.data : [],
  );
  const connections = new Map(
    reads.connections.status === 'ready'
      ? reads.connections.data.map((connection) => [connection.connection_id, connection])
      : [],
  );
  const wordsOfConnector = connectionWordsOf(reads.signInKinds);
  return {
    serviceOf: (id) => {
      const listed = connections.get(id);
      return listed === undefined ? id : serviceNameOf(listed, connectors);
    },
    wordsOf: (id, connectorId = null) => {
      const connector = connections.get(id)?.connector_id ?? connectorId;
      return connector === null ? GENERIC_WORDS : wordsOfConnector(connector);
    },
  };
}
