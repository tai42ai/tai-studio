/**
 * The connection detail view: the record (no secret is present) and, for its owner,
 * the sub-services and the acts on it.
 */
import type { ConnectionView, ConnectorView, DisconnectResult } from '@tai42/api-client';
import {
  AlertTriangleIcon,
  AppLink,
  ArrowLeftIcon,
  ErrorState,
  Skeleton,
  Stack,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { ConnectionDetailActs } from './connection-detail-acts';
import { ConnectionSummaryCard, type SubServiceChoice } from './connection-detail-cards';
import { ConnectionSubServices } from './connection-sub-services';
import { connectionKey } from './keys';
import { Notice } from './notice';
import { connectorsById, ownsConnection, serviceNameOf, wayLabelOf } from './services';
import { useActing } from './use-connection-acts';
import type { ConnectionsReads } from './use-connections-reads';

/** The sub-services a connection's owner may choose from: its connector's, else the record's own ids. */
function choicesOf(
  connection: ConnectionView,
  connector: ConnectorView | undefined,
): SubServiceChoice[] {
  return connector === undefined
    ? connection.enabled_sub_services.map((id) => ({ id, label: id }))
    : connector.sub_services.map((sub) => ({ id: sub.id, label: sub.display_name }));
}

function Unreachable({ labels }: { readonly labels: readonly string[] }): ReactNode {
  if (labels.length === 0) return null;
  return (
    <div role="status" className="tai-warn-state tai-stack tai-stack-2">
      <strong className="tai-status tai-status-warn">
        <AlertTriangleIcon />
        Some sub-services did not respond
      </strong>
      <p>{`These sub-services did not answer a reachability check: ${labels.join(', ')}.`}</p>
    </div>
  );
}

/** The lines the page keeps across its list and its detail, and the disconnect it is told of. */
export interface DetailLines {
  /** The line a finished act leaves, while it stands. */
  readonly line: string | null;
  /** Sets the line; `null` clears it. */
  readonly onLine: (line: string | null) => void;
  readonly onDisconnected: (result: DisconnectResult) => void;
}

function DetailBody({
  connection,
  reads,
  lines,
}: {
  readonly connection: ConnectionView;
  readonly reads: ConnectionsReads;
  readonly lines: DetailLines;
}): ReactNode {
  const acting = useActing();
  const connectors = connectorsById(
    reads.connectors.status === 'ready' ? reads.connectors.data : [],
  );
  const connector = connectors.get(connection.connector_id);
  const service = serviceNameOf(connection, connectors);
  const owned = ownsConnection(connection, acting);
  const choices = choicesOf(connection, connector);
  const unreachable = connection.unreachable_sub_services.map(
    (id) => choices.find((choice) => choice.id === id)?.label ?? id,
  );

  return (
    <Stack gap={4}>
      <div>
        <AppLink to="connections" search={{}} className="tai-btn tai-btn-ghost">
          <ArrowLeftIcon />
          Back
        </AppLink>
      </div>
      <ConnectionSummaryCard
        connection={connection}
        service={service}
        way={wayLabelOf(connection, connectors)}
        owned={owned}
      />
      {lines.line !== null ? (
        <Notice
          notice={{ kind: 'success', message: lines.line }}
          onDismiss={() => {
            lines.onLine(null);
          }}
        />
      ) : null}
      <Unreachable labels={unreachable} />
      {owned && choices.length > 0 ? (
        <ConnectionSubServices connection={connection} choices={choices} onLine={lines.onLine} />
      ) : null}
      {owned ? (
        <ConnectionDetailActs
          connection={connection}
          connector={connector}
          service={service}
          onLine={lines.onLine}
          onDisconnected={lines.onDisconnected}
        />
      ) : null}
    </Stack>
  );
}

export function ConnectionDetail({
  connectionId,
  reads,
  lines,
}: {
  readonly connectionId: string;
  readonly reads: ConnectionsReads;
  readonly lines: DetailLines;
}): ReactNode {
  const api = useApi();
  const query = useQuery({
    queryKey: connectionKey(connectionId),
    queryFn: ({ signal }) => api.getConnection(connectionId, signal),
  });
  if (query.isPending) {
    return (
      <div className="tai-stack">
        <Skeleton height={24} width="40%" />
        <Skeleton height={120} />
      </div>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        message={query.error.message}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }
  return <DetailBody connection={query.data} reads={reads} lines={lines} />;
}
