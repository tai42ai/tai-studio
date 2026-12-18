/**
 * The confirmations of a listed connection's acts: the share that replaces the shared
 * connection the screen lists for a `one` connector, and the disconnect. Each runs its
 * act itself and shows that act's pending state and failure; it closes once the act
 * went through, and the act's `end` runs whatever became of the dialog.
 */
import type { ConnectionView, DisconnectResult } from '@tai42/api-client';
import { type ActEnd, ConfirmDialog } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { replaceSharedLine } from './connection-text';
import type { ConnectionWords } from './connection-words';
import { type ConnectionActFailure, useDisconnectAct, useShareAct } from './use-connection-acts';

export function ReplaceSharedDialog({
  connection,
  service,
  replaced,
  end,
  onClose,
}: {
  readonly connection: ConnectionView;
  readonly service: string;
  readonly replaced: ConnectionView;
  readonly end: ActEnd<void, ConnectionActFailure>;
  readonly onClose: () => void;
}): ReactNode {
  const share = useShareAct(end);
  return (
    <ConfirmDialog
      title="Replace the shared connection?"
      confirmLabel="Replace"
      pendingLabel="Replacing"
      onConfirm={() => {
        share.mutate(connection.connection_id, { onSuccess: onClose });
      }}
      onClose={onClose}
      isPending={share.isPending}
      failure={{ error: share.error, scope: 'share' }}
    >
      <p style={{ margin: 0 }}>{replaceSharedLine(service, replaced)}</p>
    </ConfirmDialog>
  );
}

export function DisconnectDialog({
  connection,
  service,
  words,
  end,
  onClose,
}: {
  readonly connection: ConnectionView;
  readonly service: string;
  /** The words of the connection's connector. */
  readonly words: ConnectionWords;
  readonly end: ActEnd<DisconnectResult, ConnectionActFailure>;
  readonly onClose: () => void;
}): ReactNode {
  const disconnect = useDisconnectAct(end);
  const { act, title, line, confirming, failed } = words.disconnect;
  return (
    <ConfirmDialog
      title={title(service)}
      confirmLabel={act}
      pendingLabel={confirming}
      onConfirm={() => {
        disconnect.mutate(connection.connection_id, { onSuccess: onClose });
      }}
      onClose={onClose}
      isPending={disconnect.isPending}
      failure={{ error: disconnect.error, scope: failed }}
      confirmVariant="danger"
    >
      <p style={{ margin: 0 }}>{line}</p>
    </ConfirmDialog>
  );
}
