/**
 * The one dialog the Connections screen holds open: connect or reconnect, install
 * and connect, the share that replaces a listed shared connection, or the disconnect.
 */
import type {
  ConnectionView,
  ConnectorView,
  DisconnectResult,
  MarketplaceSearchRow,
} from '@tai42/api-client';
import type { ReactNode } from 'react';

import { ConnectDialog } from './connect-dialog';
import type { FlowAnswer } from './connect-outcome';
import { DisconnectDialog, ReplaceSharedDialog } from './connection-dialogs';
import { InstallAndConnectDialog } from './install-and-connect-dialog';
import type { OAuthNotice } from './oauth';
import { serviceNameOf } from './services';
import type { ConnectSubject } from './use-connect-flow';
import type { useConnectionActs } from './use-connection-acts';

export type ScreenDialog =
  | {
      readonly kind: 'connect';
      readonly subject: ConnectSubject;
      readonly ask: string | null;
      /** The outcome of the subject's sign-in that settled before the dialog opened. */
      readonly settled: OAuthNotice | null;
    }
  | { readonly kind: 'install'; readonly listing: MarketplaceSearchRow }
  | {
      readonly kind: 'replace';
      readonly connection: ConnectionView;
      readonly replaced: ConnectionView;
    }
  | { readonly kind: 'disconnect'; readonly connection: ConnectionView };

export function ScreenDialogView({
  dialog,
  connectors,
  yours,
  shared,
  acts,
  onConnected,
  onDisconnected,
  onClose,
}: {
  readonly dialog: ScreenDialog;
  readonly connectors: ReadonlyMap<string, ConnectorView>;
  readonly yours: readonly ConnectionView[];
  readonly shared: readonly ConnectionView[];
  readonly acts: ReturnType<typeof useConnectionActs>;
  /** A finished connect's answer, and the ask its dialog named. */
  readonly onConnected: (answer: FlowAnswer, ask: string | null) => void;
  readonly onDisconnected: (result: DisconnectResult) => void;
  /** Closes this dialog where it is still the one open. */
  readonly onClose: () => void;
}): ReactNode {
  switch (dialog.kind) {
    case 'connect':
      return (
        <ConnectDialog
          subject={dialog.subject}
          ask={dialog.ask}
          settled={dialog.settled}
          onConnected={(answer) => {
            onClose();
            onConnected(answer, dialog.ask);
          }}
          onClose={onClose}
        />
      );
    case 'install':
      return (
        <InstallAndConnectDialog
          listing={dialog.listing}
          yours={yours}
          shared={shared}
          onConnected={(answer) => {
            onClose();
            onConnected(answer, null);
          }}
          onClose={onClose}
        />
      );
    case 'replace':
      return (
        <ReplaceSharedDialog
          service={serviceNameOf(dialog.connection, connectors)}
          replaced={dialog.replaced}
          isPending={acts.share.isPending}
          error={acts.share.error}
          onConfirm={() => {
            acts.share.mutate(dialog.connection.connection_id, { onSuccess: onClose });
          }}
          onClose={onClose}
        />
      );
    case 'disconnect':
      return (
        <DisconnectDialog
          service={serviceNameOf(dialog.connection, connectors)}
          isPending={acts.disconnect.isPending}
          error={acts.disconnect.error}
          onConfirm={() => {
            acts.disconnect.mutate(dialog.connection.connection_id, {
              onSuccess: (result) => {
                onDisconnected(result);
                onClose();
              },
            });
          }}
          onClose={onClose}
        />
      );
  }
}
