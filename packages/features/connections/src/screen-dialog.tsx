/**
 * The one dialog the Connections screen holds open: connect or reconnect, install
 * and connect, the share that replaces a listed shared connection, the disconnect, the
 * add of a server by its address, a connector's client credentials, or a server's removal.
 */
import type {
  ConnectionView,
  ConnectorView,
  DisconnectResult,
  MarketplaceSearchRow,
} from '@tai42/api-client';
import type { ActEnd, ActFailure, RefreshableRead } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { AddServerDialog } from './add-server-dialog';
import { ClientCredentialsDialog } from './client-credentials-dialog';
import { ConnectDialog } from './connect-dialog';
import type { FlowAnswer } from './connect-outcome';
import { DisconnectDialog, ReplaceSharedDialog } from './connection-dialogs';
import type { ConnectionWords } from './connection-words';
import { InstallAndConnectDialog } from './install-and-connect-dialog';
import type { OAuthNotice } from './oauth';
import { RemoveServerDialog } from './remove-server-dialog';
import { serviceNameOf } from './services';
import type { ConnectSubject } from './use-connect-flow';
import type { ConnectionActFailure } from './use-connection-acts';
import type { ServerActEnds } from './use-server-act';

export type ScreenDialog =
  | {
      readonly kind: 'connect';
      readonly subject: ConnectSubject;
      readonly ask: string | null;
      /** The outcome of the subject's sign-in that settled before the dialog opened. */
      readonly settled: OAuthNotice | null;
    }
  | {
      readonly kind: 'install';
      readonly listing: MarketplaceSearchRow;
      /** The session ask its connect completes. */
      readonly ask: string | null;
    }
  | {
      readonly kind: 'replace';
      readonly connection: ConnectionView;
      readonly replaced: ConnectionView;
    }
  | { readonly kind: 'disconnect'; readonly connection: ConnectionView }
  | { readonly kind: 'add-server' }
  | { readonly kind: 'credentials'; readonly connector: ConnectorView }
  | { readonly kind: 'remove'; readonly connector: ConnectorView };

export function ScreenDialogView({
  dialog,
  connectors,
  wordsOf,
  servicesRead,
  yours,
  shared,
  ends,
  onConnected,
  onNeedsCredentials,
  onClose,
}: {
  readonly dialog: ScreenDialog;
  readonly connectors: ReadonlyMap<string, ConnectorView>;
  /** Each connector id's words. */
  readonly wordsOf: (connectorId: string) => ConnectionWords;
  /** The services read the connect dialog's ways come from. */
  readonly servicesRead: RefreshableRead;
  readonly yours: readonly ConnectionView[];
  readonly shared: readonly ConnectionView[];
  /** The ends of this dialog's acts, a failure held back while this dialog is the one open. */
  readonly ends: {
    readonly share: ActEnd<void, ConnectionActFailure>;
    readonly disconnect: ActEnd<DisconnectResult, ConnectionActFailure>;
    readonly signIn: ActFailure<OAuthNotice>;
    readonly install: ActFailure<unknown>;
    readonly server: ServerActEnds;
  };
  /**
   * A finished connect's answer, the connector it was made on, and the ask its dialog named;
   * closes this dialog where it is still the one open.
   */
  readonly onConnected: (answer: FlowAnswer, connectorId: string, ask: string | null) => void;
  /** An added server's connector waits for its client credentials: their dialog takes this one's place. */
  readonly onNeedsCredentials: (connector: ConnectorView) => void;
  /** Closes this dialog, its act aside, where it is still the one open. */
  readonly onClose: () => void;
}): ReactNode {
  switch (dialog.kind) {
    case 'connect':
      return (
        <ConnectDialog
          subject={dialog.subject}
          words={wordsOf(dialog.subject.connector.id)}
          servicesRead={servicesRead}
          ask={dialog.ask}
          settled={dialog.settled}
          onConnected={(answer) => {
            onConnected(answer, dialog.subject.connector.id, dialog.ask);
          }}
          onNotConnected={ends.signIn.onFailed}
          onClose={onClose}
        />
      );
    case 'install':
      return (
        <InstallAndConnectDialog
          listing={dialog.listing}
          ask={dialog.ask}
          wordsOf={wordsOf}
          yours={yours}
          shared={shared}
          onConnected={(answer, connectorId) => {
            onConnected(answer, connectorId, dialog.ask);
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
          words={wordsOf(dialog.connection.connector_id)}
          end={ends.disconnect}
          onClose={onClose}
        />
      );
    case 'add-server':
      return (
        <AddServerDialog
          ends={ends.server}
          onNeedsCredentials={onNeedsCredentials}
          onClose={onClose}
        />
      );
    case 'credentials':
      return (
        <ClientCredentialsDialog
          connector={dialog.connector}
          ends={ends.server}
          onClose={onClose}
        />
      );
    case 'remove':
      return (
        <RemoveServerDialog connector={dialog.connector} ends={ends.server} onClose={onClose} />
      );
  }
}
