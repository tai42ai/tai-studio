/** The line of a config entry whose calls go out with a connector's connection. */
import type { ConnectorRef } from '@tai42/api-client';
import { AppLink } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { useConnectorsRead } from './mcp-connectors';

/** `Uses connector <name>`, the name linking to the connector; its id alone where the connectors
 *  read here do not hold it. */
export function UsesConnector({ managed }: { readonly managed: ConnectorRef }): ReactNode {
  const connectors = useConnectorsRead();
  const connector = connectors.data?.connectors.find(({ id }) => id === managed.connector_id);
  return (
    <p className="tai-muted" style={{ margin: 0, fontSize: 'var(--tai-text-sm)' }}>
      Uses connector{' '}
      {connector === undefined ? (
        managed.connector_id
      ) : (
        <AppLink to="connectors" search={{ connector: connector.id }} className="tai-link">
          {connector.display_name}
        </AppLink>
      )}
    </p>
  );
}
