/**
 * The caller's own connections of connectors they may no longer use and the list does not show:
 * each from its record alone, with its one act.
 */
import type { ConnectionView } from '@tai42/api-client';
import { formatTimestamp, ownsRecord, useCapabilities } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ActButton } from './act-button';
import { ConnectionHead } from './connection-detail';
import { GENERIC_WORDS } from './connection-words';
import { CardList, DetailCard } from './detail-card';
import type { ConnectionsReads } from './use-connections-reads';
import type { RowOffer } from './use-row-offers';

export function UnusableConnections({
  reads: { connectors, connections },
  offerOf,
}: {
  readonly reads: Pick<ConnectionsReads, 'connectors' | 'connections'>;
  readonly offerOf: (connection: ConnectionView) => RowOffer;
}): ReactNode {
  const { state } = useCapabilities();
  if (connectors.status !== 'ready' || connections.status !== 'ready') return null;
  const listed = new Set(connectors.data.map(({ id }) => id));
  const unusable = connections.data.filter(
    ({ connector_id: id, owner, unavailable }) =>
      unavailable !== null && !listed.has(id) && ownsRecord(state, owner),
  );
  if (unusable.length === 0) return null;
  return (
    <DetailCard title="Connections you cannot use">
      <CardList>
        {unusable.map((connection) => (
          <li key={connection.connection_id} className="tai-stack tai-stack-2">
            <strong>{connection.connector_display_name}</strong>
            <ConnectionHead connection={connection} words={GENERIC_WORDS} owned badge />
            <span className="tai-muted">{`Connected ${formatTimestamp(connection.created_at)}`}</span>
            <div className="tai-row">
              {offerOf(connection).items.map((item) => (
                <ActButton key={item.id} item={item} />
              ))}
            </div>
          </li>
        ))}
      </CardList>
    </DetailCard>
  );
}
