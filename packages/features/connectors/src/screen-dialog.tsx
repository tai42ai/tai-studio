/**
 * The one dialog a view of connectors holds open: connect or reconnect, install and connect,
 * the share that replaces a listed shared connection, the disconnect, a connection's
 * sub-services, a custom connector added, or an act on the connector itself — its edit, its
 * client credentials set or removed, its share, its delete.
 */
import type { ConnectionView, ListedConnector, MarketplaceSearchRow } from '@tai42/api-client';
import { connectorNounOf } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ClientCredentialsDialog } from './client-credentials-dialog';
import { ConnectDialog } from './connect-dialog';
import type { FlowAnswer } from './connect-outcome';
import { DisconnectDialog, ReplaceSharedDialog } from './connection-dialogs';
import { SubServicesDialog } from './connection-sub-services';
import { type ConnectionWords, connectionWordsOf, GENERIC_WORDS } from './connection-words';
import {
  DeleteConnectorDialog,
  RemoveCredentialsDialog,
  ShareConnectorDialog,
} from './connector-dialogs';
import { AddCustomConnectorDialog } from './custom-connector-create-dialog';
import { EditCustomConnectorDialog } from './custom-connector-edit-dialog';
import { InstallAndConnectDialog } from './install-and-connect-dialog';
import type { OAuthNotice } from './oauth';
import {
  connectLineOf,
  connectorsById,
  type CustomConnector,
  partitionConnections,
  serviceNameOf,
} from './services';
import type { ConnectSubject } from './use-connect-flow';
import type { ConnectionsReads } from './use-connections-reads';
import type { ViewActEnds } from './use-connector-acts';

export type ScreenDialog =
  | {
      readonly kind: 'connect';
      readonly subject: ConnectSubject;
      /** The outcome of the subject's sign-in that settled before the dialog opened. */
      readonly settled: OAuthNotice | null;
    }
  | { readonly kind: 'install'; readonly listing: MarketplaceSearchRow }
  | ConnectionDialog
  | CustomDialog
  | ConnectorDialog;

/** The dialog of an act on a connection there is. */
type ConnectionDialog =
  | {
      readonly kind: 'replace';
      readonly connection: ConnectionView;
      readonly replaced: ConnectionView;
    }
  | { readonly kind: 'disconnect'; readonly connection: ConnectionView }
  | {
      readonly kind: 'sub-services';
      readonly connection: ConnectionView;
      readonly connector: ListedConnector;
    };

/** The dialog a person makes or edits a connector of their own in. */
type CustomDialog =
  | { readonly kind: 'add-connector' }
  | { readonly kind: 'edit'; readonly connector: CustomConnector };

/** The dialog of an act on the connector itself. */
type ConnectorDialog =
  | { readonly kind: 'credentials'; readonly connector: ListedConnector }
  | { readonly kind: 'remove-credentials'; readonly connector: ListedConnector }
  | { readonly kind: 'share-connector'; readonly connector: CustomConnector }
  | { readonly kind: 'delete'; readonly connector: CustomConnector };

function ConnectorDialogView({
  dialog,
  connections,
  ends,
  onClose,
}: {
  readonly dialog: ConnectorDialog;
  /** The caller's connections; `null` while they are not read. */
  readonly connections: readonly ConnectionView[] | null;
  readonly ends: ViewActEnds;
  readonly onClose: () => void;
}): ReactNode {
  switch (dialog.kind) {
    case 'credentials':
      return (
        <ClientCredentialsDialog
          connector={dialog.connector}
          end={ends.credentials}
          onClose={onClose}
        />
      );
    case 'remove-credentials':
      return (
        <RemoveCredentialsDialog
          connector={dialog.connector}
          end={ends.credentialsRemoved}
          onClose={onClose}
        />
      );
    case 'share-connector':
      return (
        <ShareConnectorDialog
          connector={dialog.connector}
          end={ends.connectorShare}
          onClose={onClose}
        />
      );
    case 'delete':
      return (
        <DeleteConnectorDialog
          connector={dialog.connector}
          connections={connections}
          end={ends.deleted}
          onClose={onClose}
        />
      );
  }
}

/** Nothing where what a connector may be of is not read: neither act is offered then. */
function CustomDialogView({
  dialog,
  reads: { services, rereads },
  connections,
  ends,
  onStarted,
  onConnected,
  onClose,
}: {
  readonly dialog: CustomDialog;
  readonly reads: ConnectionsReads;
  readonly connections: readonly ConnectionView[];
  readonly ends: ViewActEnds;
  readonly onStarted: () => void;
  readonly onConnected: (answer: FlowAnswer, connectorId: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  if (services.status !== 'ready') return null;
  if (dialog.kind === 'add-connector') {
    return (
      <AddCustomConnectorDialog
        offered={services.data}
        servicesRead={rereads.services}
        onCreated={onStarted}
        onConnected={onConnected}
        onConnectFailed={ends.connect.onFailed}
        onNotConnected={ends.signIn.onFailed}
        onClose={onClose}
      />
    );
  }
  return (
    <EditCustomConnectorDialog
      connector={dialog.connector}
      offered={services.data}
      servicesRead={rereads.services}
      connections={connections}
      onSaved={(answer) => {
        onClose();
        ends.edited(answer);
      }}
      onClose={onClose}
    />
  );
}

function ConnectionDialogView({
  dialog,
  connectors,
  connections,
  wordsOf,
  ends,
  onStarted,
  onConnected,
  onClose,
}: {
  readonly dialog: ConnectionDialog;
  readonly connectors: ReadonlyMap<string, ListedConnector>;
  readonly connections: readonly ConnectionView[];
  readonly wordsOf: (connectorId: string) => ConnectionWords;
  readonly ends: ViewActEnds;
  readonly onStarted: () => void;
  readonly onConnected: (answer: FlowAnswer, connectorId: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  switch (dialog.kind) {
    case 'replace':
      return (
        <ReplaceSharedDialog
          connection={dialog.connection}
          noun={connectorNounOf(connectors.get(dialog.connection.connector_id) ?? null)}
          replaced={dialog.replaced}
          end={ends.share}
          onClose={onClose}
        />
      );
    case 'disconnect': {
      const of = connectors.get(dialog.connection.connector_id) ?? null;
      return (
        <DisconnectDialog
          connection={dialog.connection}
          connector={of}
          service={serviceNameOf(dialog.connection, connectors)}
          words={of === null ? GENERIC_WORDS : wordsOf(of.id)}
          end={ends.disconnect}
          onClose={onClose}
        />
      );
    }
    case 'sub-services': {
      const { connection_id: id } = dialog.connection;
      return (
        <SubServicesDialog
          connection={connections.find((each) => each.connection_id === id) ?? dialog.connection}
          connector={dialog.connector}
          ends={{
            onStarted,
            saved: ends.subServices,
            onConnected,
            signIn: ends.signIn,
          }}
          onClose={onClose}
        />
      );
    }
  }
}

export function ScreenDialogView({
  dialog,
  connector,
  reads,
  askOf,
  ends,
  onStarted,
  onConnected,
  onFinished,
  onClose,
}: {
  readonly dialog: ScreenDialog;
  /** The connector as the view itself reads it, beside those the reads list; `null` for none. */
  readonly connector: ListedConnector | null;
  readonly reads: ConnectionsReads;
  /** The session ask a connect call to a connector carries now: the connect page's, on its connector. */
  readonly askOf: (connectorId: string) => string | null;
  /** The ends of this dialog's acts, a failure held back while this dialog is the one open. */
  readonly ends: ViewActEnds;
  /** An act that leaves its dialog open began: the line that stands ends. */
  readonly onStarted: () => void;
  /**
   * A connection to `connectorId` is made, `answer` its flow's answer, the ask its call
   * named among it — whatever the dialog still does.
   */
  readonly onConnected: (answer: FlowAnswer, connectorId: string) => void;
  /**
   * The flow is finished — the connection made and, in Install and connect, shared where
   * chosen: the caller closes this dialog where it is still the one open and leaves the
   * answer's line.
   */
  readonly onFinished: (answer: FlowAnswer, connectorId: string) => void;
  /** Closes this dialog, left without a connection, where it is still the one open. */
  readonly onClose: () => void;
}): ReactNode {
  const listed = reads.connectors.status === 'ready' ? reads.connectors.data : [];
  const connectors = connectorsById(connector === null ? listed : [...listed, connector]);
  const connections = reads.connections.status === 'ready' ? reads.connections.data : [];
  const wordsOf = connectionWordsOf(reads.signInKinds);
  const connectedAndFinished = (answer: FlowAnswer, connectorId: string): void => {
    onConnected(answer, connectorId);
    onFinished(answer, connectorId);
  };
  switch (dialog.kind) {
    case 'connect': {
      const { id } = dialog.subject.connector;
      return (
        <ConnectDialog
          subject={dialog.subject}
          words={wordsOf(id)}
          connectLine={connectLineOf(
            dialog.subject.connector,
            reads.types.status === 'ready' ? reads.types.data : [],
          )}
          servicesRead={reads.rereads.services}
          ask={askOf(id)}
          settled={dialog.settled}
          onConnected={(answer) => {
            connectedAndFinished(answer, id);
          }}
          onConnectFailed={ends.connect.onFailed}
          onNotConnected={ends.signIn.onFailed}
          onClose={onClose}
        />
      );
    }
    case 'install':
      return (
        <InstallAndConnectDialog
          listing={dialog.listing}
          wordsOf={wordsOf}
          connections={connections}
          shared={partitionConnections(connections).shared}
          onConnected={onConnected}
          onFinished={onFinished}
          onShareFailed={ends.share.onFailed}
          onConnectFailed={ends.connect.onFailed}
          onNotConnected={ends.signIn.onFailed}
          onInstallDone={ends.install.act.onDone}
          onInstallFailed={ends.install.act.onFailed}
          onInstallReloadShort={ends.install.reload.onFailed}
          onCredentialsFailed={ends.credentials.onFailed}
          onClose={onClose}
        />
      );
    case 'add-connector':
    case 'edit':
      return (
        <CustomDialogView
          dialog={dialog}
          reads={reads}
          connections={connections}
          ends={ends}
          onStarted={onStarted}
          onConnected={connectedAndFinished}
          onClose={onClose}
        />
      );
    case 'replace':
    case 'disconnect':
    case 'sub-services':
      return (
        <ConnectionDialogView
          dialog={dialog}
          connectors={connectors}
          connections={connections}
          wordsOf={wordsOf}
          ends={ends}
          onStarted={onStarted}
          onConnected={connectedAndFinished}
          onClose={onClose}
        />
      );
    default:
      return (
        <ConnectorDialogView
          dialog={dialog}
          connections={reads.connections.status === 'ready' ? reads.connections.data : null}
          ends={ends}
          onClose={onClose}
        />
      );
  }
}
