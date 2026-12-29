/**
 * The confirmations of a listed connection's acts: the share that replaces the shared
 * connection the screen lists for a `one` connector, and the disconnect. Each runs its
 * act itself and shows that act's pending state and failure; it closes once the act
 * went through, and the act's `end` runs whatever became of the dialog.
 */
import type { ConnectionView, DisconnectResult, ListedConnector } from '@tai42/api-client';
import { type ActEnd, ConfirmDialog, type ConnectorNoun } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { disconnectLines, replaceSharedLine } from './connection-text';
import type { ConnectionWords } from './connection-words';
import { type ConnectionActFailure, useDisconnectAct, useShareAct } from './use-connection-acts';

export function ReplaceSharedDialog({
  connection,
  noun,
  replaced,
  end,
  onClose,
}: {
  readonly connection: ConnectionView;
  /** What the connector's connections are called. */
  readonly noun: ConnectorNoun;
  readonly replaced: ConnectionView;
  readonly end: ActEnd<void, ConnectionActFailure>;
  readonly onClose: () => void;
}): ReactNode {
  const share = useShareAct(end);
  return (
    <ConfirmDialog
      title={`Replace the shared ${noun.one}?`}
      confirmLabel="Share and replace"
      pendingLabel="Sharing"
      onConfirm={() => {
        share.mutate(connection.connection_id, { onSuccess: onClose });
      }}
      onClose={onClose}
      isPending={share.isPending}
      failure={{ error: share.error, scope: 'share' }}
    >
      <p style={{ margin: 0 }}>{replaceSharedLine(noun, replaced)}</p>
    </ConfirmDialog>
  );
}

export function DisconnectDialog({
  connection,
  connector,
  service,
  words,
  end,
  onClose,
}: {
  readonly connection: ConnectionView;
  /** The connection's connector; `null` where it is not read. */
  readonly connector: ListedConnector | null;
  readonly service: string;
  /** The words of the connection's connector. */
  readonly words: ConnectionWords;
  readonly end: ActEnd<DisconnectResult, ConnectionActFailure>;
  readonly onClose: () => void;
}): ReactNode {
  const disconnect = useDisconnectAct(end);
  const { act, title, line, confirming, failed } = words.disconnect;
  const lines = line === null ? disconnectLines(connection, service, connector) : [line];
  return (
    <ConfirmDialog
      title={title(service, connection.account_identity)}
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
      {lines.map((said) => (
        <p key={said} style={{ margin: 0 }}>
          {said}
        </p>
      ))}
    </ConfirmDialog>
  );
}
