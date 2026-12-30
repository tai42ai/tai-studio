/**
 * The list of the connectors in the caller's reach and those they may connect, under its
 * filters, with what stands in its place while it is read, refused, failed or empty. The
 * connections' read and the agent kinds' that failed are said above the rows, which show no
 * account, or the generic words, meanwhile.
 */
import type { ConnectionView, ListedConnector } from '@tai42/api-client';
import {
  type CapabilityState,
  EmptyState,
  OutsideAccessNote,
  Skeleton,
  useCapabilities,
} from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { READ_REFUSED_LINE } from './connection-text';
import { connectionWordsOf } from './connection-words';
import { ConnectorFilters, filteredConnectors, NO_FILTER } from './connector-filters';
import { ConnectorList, type ConnectorListProps } from './connector-list';
import { ReadFailure } from './read-failure';
import { connectSubjectOf, mayOffer } from './services';
import type { ConnectionsReads } from './use-connections-reads';

/** How a connector comes to be listed. */
export const CONNECTORS_COME_FROM =
  'Administrators install connectors from the marketplace; anyone with write access adds a custom connector.';

/** Whether the session is offered the connect or the reconnect of any of `connectors`. */
function offersAny(
  state: CapabilityState,
  connectors: readonly ListedConnector[],
  connections: readonly ConnectionView[],
): boolean {
  return connectors.some((connector) =>
    mayOffer(state, connectSubjectOf(state, connector, connections)),
  );
}

export function ServicesPanel({
  reads,
  ...acts
}: Pick<ConnectorListProps, 'offerOf' | 'connectorItems' | 'onConnect' | 'onEdit'> & {
  readonly reads: ConnectionsReads;
}): ReactNode {
  const { state } = useCapabilities();
  const [filter, setFilter] = useState(NO_FILTER);
  const { services, connections, signInKinds } = reads;
  if (services.status === 'refused') {
    return <EmptyState title="Connectors are not available" description={READ_REFUSED_LINE} />;
  }
  if (services.status === 'failed') {
    return <ReadFailure lead="Could not load the connectors" state={services} />;
  }
  if (services.status === 'loading' || connections.status === 'loading') {
    return (
      <div className="tai-stack tai-stack-2" data-testid="connectors-loading">
        <Skeleton height={56} />
        <Skeleton height={56} />
        <Skeleton height={56} />
        <Skeleton height={56} />
        <Skeleton height={56} />
      </div>
    );
  }
  const { connectors, categories } = services.data;
  if (connectors.length === 0) {
    return <EmptyState title="No connectors yet." description={CONNECTORS_COME_FROM} />;
  }
  const held = connections.status === 'ready' ? connections.data : null;
  const found = filteredConnectors(connectors, held, filter);
  return (
    <div className="tai-stack">
      <ConnectorFilters filter={filter} categories={categories} onChange={setFilter} />
      {offersAny(state, connectors, held ?? []) ? null : (
        <OutsideAccessNote>
          Connecting a service is outside your access — it needs write access to connections.
        </OutsideAccessNote>
      )}
      {connections.status === 'refused' ? (
        <EmptyState title="Your connections are not available" description={READ_REFUSED_LINE} />
      ) : null}
      <ReadFailure lead="Could not load your connections" state={connections} />
      <ReadFailure lead="Could not load the agent kinds" state={signInKinds} />
      {found.length === 0 ? (
        <EmptyState title="No connectors match." />
      ) : (
        <ConnectorList
          connectors={found}
          connections={held}
          wordsOf={connectionWordsOf(signInKinds)}
          {...acts}
        />
      )}
    </div>
  );
}
