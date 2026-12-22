/**
 * A connection's owner acts from its detail, in its connector's words: Reconnect, the
 * connect dialog over the record (offered once the Services read says an installed service
 * carries its connector), and Disconnect behind its confirmation.
 */
import {
  apiRoutes,
  type ConnectionView,
  type ConnectorView,
  type DisconnectResult,
} from '@tai42/api-client';
import {
  type ActEnd,
  Button,
  coversOwnerAct,
  type RefreshableRead,
  useCapabilities,
  useOpenDialog,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ConnectDialog } from './connect-dialog';
import type { FlowAnswer } from './connect-outcome';
import { DisconnectDialog } from './connection-dialogs';
import type { ConnectionWords } from './connection-words';
import type { OAuthNotice } from './oauth';
import type { ConnectRefusal } from './use-connect-flow';
import type { ConnectionActFailure } from './use-connection-acts';

export function ConnectionDetailActs({
  connection,
  connector,
  service,
  words,
  servicesRead,
  onConnected,
  onConnectFailed,
  onNotConnected,
  disconnected,
}: {
  readonly connection: ConnectionView;
  /** The connector an installed service carries; `null` until the Services read says one does. */
  readonly connector: ConnectorView | null;
  readonly service: string;
  /** The words of the connection's connector. */
  readonly words: ConnectionWords;
  /** The services read the reconnect dialog's ways come from. */
  readonly servicesRead: RefreshableRead;
  /** A finished reconnect's answer, and the connector it was made on. */
  readonly onConnected: (answer: FlowAnswer, connectorId: string) => void;
  /** A reconnect the server refused. */
  readonly onConnectFailed: (refusal: ConnectRefusal) => void;
  /** A reconnect's sign-in that ended without a connection. */
  readonly onNotConnected: (notice: OAuthNotice) => void;
  /** How this record's disconnect ended. */
  readonly disconnected: ActEnd<DisconnectResult, ConnectionActFailure>;
}): ReactNode {
  const dialogs = useOpenDialog<{ readonly kind: 'reconnect' | 'disconnect' }>();
  const { dialog } = dialogs;
  const { state } = useCapabilities();
  const canReconnect = coversOwnerAct(
    state,
    connection.owner,
    apiRoutes.post_api_connections_connection_id_reconnect,
  );
  const canDisconnect = coversOwnerAct(
    state,
    connection.owner,
    apiRoutes.delete_api_connections_connection_id,
  );

  return (
    <>
      <div style={{ display: 'flex', gap: 'var(--tai-space-2)' }}>
        {connector !== null && canReconnect ? (
          <Button
            onClick={() => {
              dialogs.open({ kind: 'reconnect' });
            }}
          >
            {words.reconnect.act}
          </Button>
        ) : null}
        {canDisconnect ? (
          <Button
            variant="danger"
            onClick={() => {
              dialogs.open({ kind: 'disconnect' });
            }}
          >
            {words.disconnect.act}
          </Button>
        ) : null}
      </div>
      {dialog?.kind === 'reconnect' && connector !== null ? (
        <ConnectDialog
          key={dialogs.key}
          subject={{ mode: 'reconnect', connector, connection }}
          words={words}
          servicesRead={servicesRead}
          ask={null}
          settled={null}
          onConnected={(answer) => {
            dialogs.close(dialog);
            onConnected(answer, connector.id);
          }}
          onConnectFailed={dialogs.failureOfDialogAct(dialog, onConnectFailed)}
          onNotConnected={dialogs.failureOfDialogAct(dialog, onNotConnected)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
      {dialog?.kind === 'disconnect' ? (
        <DisconnectDialog
          key={dialogs.key}
          connection={connection}
          service={service}
          words={words}
          end={dialogs.endOfDialogAct(dialog, disconnected)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </>
  );
}
