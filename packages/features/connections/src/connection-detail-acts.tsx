/**
 * A connection's owner acts from its detail: Reconnect, the connect dialog over the
 * record (offered where its connector is installed), and Disconnect behind its
 * confirmation, which purges the record and so returns to the list.
 */
import type { ConnectionView, ConnectorView, DisconnectResult } from '@tai42/api-client';
import { Button, useAppNavigate } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ConnectDialog } from './connect-dialog';
import { outcomeLine } from './connect-outcome';
import { DisconnectDialog } from './connection-dialogs';
import type { ActEnd } from './use-connection-acts';
import { useOpenDialog } from './use-open-dialog';

export function ConnectionDetailActs({
  connection,
  connector,
  service,
  onLine,
  disconnected,
}: {
  readonly connection: ConnectionView;
  readonly connector: ConnectorView | undefined;
  readonly service: string;
  /** The line a finished reconnect leaves. */
  readonly onLine: (line: string) => void;
  /** How this record's disconnect ended. */
  readonly disconnected: ActEnd<DisconnectResult>;
}): ReactNode {
  const navigate = useAppNavigate();
  const dialogs = useOpenDialog<{ readonly kind: 'reconnect' | 'disconnect' }>();
  const { dialog } = dialogs;

  return (
    <>
      <div style={{ display: 'flex', gap: 'var(--tai-space-2)' }}>
        {connector !== undefined ? (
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
      {dialog?.kind === 'reconnect' && connector !== undefined ? (
        <ConnectDialog
          subject={{ mode: 'reconnect', connector, connection }}
          ask={null}
          settled={null}
          onConnected={(answer) => {
            dialogs.close(dialog);
            onLine(outcomeLine(answer, false));
          }}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
      {dialog?.kind === 'disconnect' ? (
        <DisconnectDialog
          connection={connection}
          service={service}
          end={dialogs.endOfDialogAct(dialog, {
            onDone: (result) => {
              disconnected.onDone(result);
              navigate('connections', {});
            },
            onFailed: disconnected.onFailed,
          })}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </>
  );
}
