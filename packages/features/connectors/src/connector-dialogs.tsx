/**
 * The dialogs of a connector's own acts: its maker's share and delete, and the removal of its
 * client credentials. Each shows its act's failure while it is open and closes once the act
 * went through.
 */
import type { ConnectionView, ConnectorView, ListedConnector } from '@tai42/api-client';
import {
  ConfirmDialog,
  countedNoun,
  othersToldNote,
  readAgain,
  RecordShareDialog,
  standingConnectionsOf,
  useApi,
  useCapabilities,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { connectorsKey } from './keys';
import type { CustomConnector } from './services';
import { useDeleteConnector, useRemoveCredentials, type ViewActEnds } from './use-connector-acts';

const LINE = { margin: 0 } as const;

/** What a delete ends: how many connections where the caller's own are read, else that it ends them. */
function deleteLine(
  noun: ConnectorView['noun'],
  standing: ReturnType<typeof standingConnectionsOf> | null,
): string {
  if (standing === null) {
    return `This removes the connector and revokes its ${noun.many}.`;
  }
  if (standing.total === 0) return 'This removes the connector.';
  return `This removes the connector and revokes its ${countedNoun(standing.total, noun)}${othersToldNote(standing.others)}.`;
}

export function DeleteConnectorDialog({
  connector,
  connections,
  end,
  onClose,
}: {
  readonly connector: ConnectorView;
  /** The caller's connections; `null` while they are not read. */
  readonly connections: readonly ConnectionView[] | null;
  readonly end: ViewActEnds['deleted'];
  readonly onClose: () => void;
}): ReactNode {
  const { state } = useCapabilities();
  const remove = useDeleteConnector(connector, end);
  const standing =
    connections === null ? null : standingConnectionsOf(state, connector, connections);
  return (
    <ConfirmDialog
      title={`Delete ${connector.display_name}?`}
      confirmLabel="Delete"
      pendingLabel="Deleting"
      onConfirm={() => {
        remove.mutate(undefined, { onSuccess: onClose });
      }}
      onClose={onClose}
      isPending={remove.isPending}
      failure={{ error: remove.error, scope: 'delete' }}
    >
      <p style={LINE}>{deleteLine(connector.noun, standing)}</p>
      <p style={LINE}>Agents lose its tools at their next turn.</p>
    </ConfirmDialog>
  );
}

export function RemoveCredentialsDialog({
  connector,
  end,
  onClose,
}: {
  readonly connector: ListedConnector;
  readonly end: ViewActEnds['credentialsRemoved'];
  readonly onClose: () => void;
}): ReactNode {
  const remove = useRemoveCredentials(connector, end);
  return (
    <ConfirmDialog
      title={`Remove the client credentials of ${connector.display_name}?`}
      confirmLabel="Remove"
      pendingLabel="Removing"
      onConfirm={() => {
        remove.mutate(undefined, { onSuccess: onClose });
      }}
      onClose={onClose}
      isPending={remove.isPending}
      failure={{ error: remove.error, scope: 'remove client credentials' }}
    >
      <p style={LINE}>
        New sign-ins no longer use them. Sign-ins made with them fail at their next renewal; their
        owners connect again once a client stands.
      </p>
    </ConfirmDialog>
  );
}

export function ShareConnectorDialog({
  connector,
  end,
  onClose,
}: {
  readonly connector: CustomConnector;
  readonly end: ViewActEnds['connectorShare'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      name={connector.display_name}
      sharedWith={connector.source.shared_with}
      share={(audience) => api.shareConnector(connector.id, { with: audience })}
      unshare={() => api.unshareConnector(connector.id)}
      onLanded={() => readAgain(queryClient, connectorsKey)}
      onFailed={(refusal) => {
        end.onFailed({ connector, refusal });
      }}
      onClose={onClose}
    />
  );
}
