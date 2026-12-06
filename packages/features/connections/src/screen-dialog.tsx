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
import type { ActEnd, ActFailure } from './use-connection-acts';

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
  ends,
  onConnected,
  onClose,
}: {
  readonly dialog: ScreenDialog;
  readonly connectors: ReadonlyMap<string, ConnectorView>;
  readonly yours: readonly ConnectionView[];
  readonly shared: readonly ConnectionView[];
  /** The ends of this dialog's acts, a failure held back while this dialog is the one open. */
  readonly ends: {
    readonly share: ActEnd<void>;
    readonly disconnect: ActEnd<DisconnectResult>;
    readonly signIn: ActFailure<OAuthNotice>;
    readonly install: ActFailure<unknown>;
  };
  /** A finished connect's answer, and the ask its dialog named. */
  readonly onConnected: (answer: FlowAnswer, ask: string | null) => void;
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
          onNotConnected={ends.signIn.onFailed}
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
          onShareFailed={ends.share.onFailed}
          onNotConnected={ends.signIn.onFailed}
          onInstallFailed={ends.install.onFailed}
          onClose={onClose}
        />
      );
    case 'replace':
      return (
        <ReplaceSharedDialog
          connection={dialog.connection}
          service={serviceNameOf(dialog.connection, connectors)}
          replaced={dialog.replaced}
          end={ends.share}
          onClose={onClose}
        />
      );
    case 'disconnect':
      return (
        <DisconnectDialog
          connection={dialog.connection}
          service={serviceNameOf(dialog.connection, connectors)}
          end={ends.disconnect}
          onClose={onClose}
        />
      );
  }
}
