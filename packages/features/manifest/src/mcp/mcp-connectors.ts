/** The connectors in the caller's reach, as the MCP servers block reads them: the servers they
 *  mount, and their names. */
import type { ConnectorSubServiceView, ConnectorView, ListedConnector } from '@tai42/api-client';
import { connectorsKey, useApi } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

/** One server a connector mounts. */
export interface ConnectorServer {
  readonly connector: ConnectorView;
  readonly server: ConnectorSubServiceView;
}

/** The one read of the connectors, shared by every part of the block. */
export function useConnectorsRead() {
  const api = useApi();
  return useQuery({
    queryKey: connectorsKey,
    queryFn: ({ signal }) => api.listConnectors(signal),
  });
}

/** Every server the connectors in reach mount; one the caller may only connect is not in reach. */
export function connectorServersOf(connectors: readonly ListedConnector[]): ConnectorServer[] {
  return connectors.flatMap((connector) =>
    'connectable' in connector
      ? []
      : connector.sub_services.map((server) => ({ connector, server })),
  );
}
