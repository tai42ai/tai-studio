/**
 * A connection's owner acts from its detail: Reconnect, the connect dialog over the
 * record (offered once the Services read says an installed service carries its
 * connector), and Disconnect behind its confirmation.
 */
import type { ConnectionView, ConnectorView, DisconnectResult } from '@tai42/api-client';
import { Button } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ConnectDialog } from './connect-dialog';
import { outcomeLine } from './connect-outcome';
import { DisconnectDialog } from './connection-dialogs';
import type { OAuthNotice } from './oauth';
import type { ActEnd } from './use-connection-acts';
import { useOpenDialog } from './use-open-dialog';

export function ConnectionDetailActs({
  connection,
  connector,
  service,
  onLine,
  onNotConnected,
  disconnected,
}: {
  readonly connection: ConnectionView;
  /** The connector an installed service carries; `null` until the Services read says one does. */
  readonly connector: ConnectorView | null;
  readonly service: string;
  /** The line a finished reconnect leaves. */
  readonly onLine: (line: string) => void;
  /** A reconnect's sign-in that ended without a connection. */
  readonly onNotConnected: (notice: OAuthNotice) => void;
  /** How this record's disconnect ended. */
  readonly disconnected: ActEnd<DisconnectResult>;
}): ReactNode {
  const dialogs = useOpenDialog<{ readonly kind: 'reconnect' | 'disconnect' }>();
  const { dialog } = dialogs;

  return (
    <>
      <div style={{ display: 'flex', gap: 'var(--tai-space-2)' }}>
        {connector !== null ? (
          <Button
            onClick={() => {
              dialogs.open({ kind: 'reconnect' });
            }}
          >
            Reconnect
          </Button>
        ) : null}
        <Button
          variant="danger"
          onClick={() => {
            dialogs.open({ kind: 'disconnect' });
          }}
        >
          Disconnect
        </Button>
      </div>
      {dialog?.kind === 'reconnect' && connector !== null ? (
        <ConnectDialog
          key={dialogs.key}
          subject={{ mode: 'reconnect', connector, connection }}
          ask={null}
          settled={null}
          onConnected={(answer) => {
            dialogs.close(dialog);
            onLine(outcomeLine(answer, false));
          }}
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
          end={dialogs.endOfDialogAct(dialog, disconnected)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </>
  );
}
