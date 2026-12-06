/**
 * The confirmations of a listed connection's acts: the share that replaces the shared
 * connection the screen lists for a `one` connector, and the disconnect.
 */
import type { ConnectionView } from '@tai42/api-client';
import { ConfirmDialog } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { replaceSharedLine } from './connection-text';

export function ReplaceSharedDialog({
  service,
  replaced,
  onConfirm,
  onClose,
  isPending,
  error,
}: {
  readonly service: string;
  readonly replaced: ConnectionView;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
  readonly isPending: boolean;
  readonly error: unknown;
}): ReactNode {
  return (
    <ConfirmDialog
      title="Replace the shared connection?"
      confirmLabel="Replace"
      pendingLabel="Replacing"
      onConfirm={onConfirm}
      onClose={onClose}
      isPending={isPending}
      failure={{ error, scope: 'share' }}
    >
      <p style={{ margin: 0 }}>{replaceSharedLine(service, replaced)}</p>
    </ConfirmDialog>
  );
}

export function DisconnectDialog({
  service,
  onConfirm,
  onClose,
  isPending,
  error,
}: {
  readonly service: string;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
  readonly isPending: boolean;
  readonly error: unknown;
}): ReactNode {
  return (
    <ConfirmDialog
      title={`Disconnect ${service}?`}
      confirmLabel="Disconnect"
      pendingLabel="Disconnecting"
      onConfirm={onConfirm}
      onClose={onClose}
      isPending={isPending}
      failure={{ error, scope: 'disconnect' }}
      confirmVariant="danger"
    >
      <p style={{ margin: 0 }}>
        This removes the connection and revokes its grant at the vendor where the vendor allows it.
      </p>
    </ConfirmDialog>
  );
}
