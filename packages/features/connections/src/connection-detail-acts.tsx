/**
 * A connection's owner acts from its detail: Reconnect, the connect dialog over the
 * record (offered where its connector is installed), and Disconnect behind its
 * confirmation. A disconnect whose grant the vendor did not revoke stays and says so;
 * any other returns to the list.
 */
import type { ConnectionView, ConnectorView } from '@tai42/api-client';
import { Button, useAppNavigate } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { ConnectDialog } from './connect-dialog';
import { outcomeLine } from './connect-outcome';
import { DisconnectDialog } from './connection-dialogs';
import { VENDOR_GRANT_LIVE } from './connection-text';
import { useConnectionActs } from './use-connection-acts';

export function ConnectionDetailActs({
  connection,
  connector,
  service,
  onLine,
}: {
  readonly connection: ConnectionView;
  readonly connector: ConnectorView | undefined;
  readonly service: string;
  /** The line a finished reconnect leaves. */
  readonly onLine: (line: string) => void;
}): ReactNode {
  const navigate = useAppNavigate();
  const { disconnect } = useConnectionActs();
  const [open, setOpen] = useState<'reconnect' | 'disconnect' | null>(null);
  const [vendorWarning, setVendorWarning] = useState(false);
  const close = (): void => {
    setOpen(null);
  };

  return (
    <>
      {vendorWarning ? (
        <p role="status" className="tai-status tai-status-warn" style={{ margin: 0 }}>
          {VENDOR_GRANT_LIVE}
        </p>
      ) : null}
      <div style={{ display: 'flex', gap: 'var(--tai-space-2)' }}>
        {connector !== undefined ? (
          <Button
            onClick={() => {
              setOpen('reconnect');
            }}
          >
            Reconnect
          </Button>
        ) : null}
        <Button
          variant="danger"
          onClick={() => {
            disconnect.reset();
            setOpen('disconnect');
          }}
        >
          Disconnect
        </Button>
      </div>
      {open === 'reconnect' && connector !== undefined ? (
        <ConnectDialog
          subject={{ mode: 'reconnect', connector, connection }}
          ask={null}
          onConnected={(answer) => {
            close();
            onLine(outcomeLine(answer, false));
          }}
          onClose={close}
        />
      ) : null}
      {open === 'disconnect' ? (
        <DisconnectDialog
          service={service}
          isPending={disconnect.isPending}
          error={disconnect.error}
          onConfirm={() => {
            disconnect.mutate(connection.connection_id, {
              onSuccess: (result) => {
                close();
                if (result.upstream_revoke_outcome === 'failed') setVendorWarning(true);
                else navigate('connections', {});
              },
            });
          }}
          onClose={close}
        />
      ) : null}
    </>
  );
}
