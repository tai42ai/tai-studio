/**
 * The Connections screen's list: Services, Your connections and Shared connections,
 * the one dialog their actions, the header's "Add MCP server" and the connect page open,
 * and the lines a finished act leaves.
 */
import type { ConnectorView } from '@tai42/api-client';
import {
  ErrorState,
  FailedRefreshBoundary,
  OutsideAccessNote,
  PageHeader,
  Stack,
  useCapabilities,
  useOpenDialog,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { type ActLine, ActLineNotice } from './act-line';
import { AddServerButton, useAddServerFocus } from './add-server-button';
import type { FlowAnswer } from './connect-outcome';
import { connectionNamesOf } from './connection-names';
import {
  ConnectionsPart,
  SHARED_ADMIN_LINE_EMPTY,
  SHARED_ADMIN_LINE_ROWS,
  SHARED_EMPTY,
  YOURS_EMPTY,
  YOURS_EMPTY_CONNECT,
} from './connection-rows';
import { connectionWordsOf } from './connection-words';
import { type ScreenDialog, ScreenDialogView } from './screen-dialog';
import {
  carriageOf,
  connectorsById,
  connectSubjectOf,
  mayOffer,
  partitionConnections,
} from './services';
import { ServicesPanel } from './services-panel';
import {
  type ConnectPage,
  notInstalledLine,
  outsideAccessLine,
  useConnectPage,
} from './use-connect-page';
import { type ConnectionActEnds, useIsConnectionsAdmin, useRowActs } from './use-connection-acts';
import type { ConnectionsReads } from './use-connections-reads';
import { useRowOffers } from './use-row-offers';
import type { ServerActEnds } from './use-server-act';
import { useServiceOffers } from './use-service-offers';

/** The line under Shared connections: an administrator's, in both states, once the list is read. */
function sharedLineOf(isAdmin: boolean, reads: ConnectionsReads, sharedCount: number) {
  if (!isAdmin || reads.connections.status !== 'ready') return {};
  return { line: sharedCount === 0 ? SHARED_ADMIN_LINE_EMPTY : SHARED_ADMIN_LINE_ROWS };
}

/** The ends of the acts the list starts: on its connections and on its servers. */
export interface ListActEnds extends ConnectionActEnds {
  readonly server: ServerActEnds;
}

/** The list's `ends` for the acts `dialog` starts, each failure held back while `dialog` shows it. */
function endsOfDialog(
  dialogs: ReturnType<typeof useOpenDialog<ScreenDialog>>,
  dialog: ScreenDialog,
  ends: ListActEnds,
) {
  return {
    share: dialogs.endOfDialogAct(dialog, ends.share),
    disconnect: dialogs.endOfDialogAct(dialog, ends.disconnect),
    connect: { onFailed: dialogs.failureOfDialogAct(dialog, ends.connect.onFailed) },
    signIn: { onFailed: dialogs.failureOfDialogAct(dialog, ends.signIn.onFailed) },
    install: {
      act: dialogs.endOfDialogAct(dialog, ends.install.act),
      reload: { onFailed: dialogs.failureOfDialogAct(dialog, ends.install.reload.onFailed) },
    },
    server: {
      act: dialogs.endOfDialogAct(dialog, ends.server.act),
      reload: { onFailed: dialogs.failureOfDialogAct(dialog, ends.server.reload.onFailed) },
    },
  };
}

export function ConnectionsScreen({
  reads,
  connectPage,
  onConnected,
  onFinished,
  line,
  onDismissLine,
  onCarriedTaken,
  ends,
}: {
  readonly reads: ConnectionsReads;
  readonly connectPage: ConnectPage;
  /** A connection is made, before the act its flow may still owe: the former line ends. */
  readonly onConnected: () => void;
  /** A finished connect's answer and the connector it was made on. */
  readonly onFinished: (answer: FlowAnswer, connectorId: string) => void;
  /** The line a finished act left on the list, while it stands. */
  readonly line: ActLine | null;
  readonly onDismissLine: () => void;
  /** The connect page's dialog opened with the notice that stood as the line. */
  readonly onCarriedTaken: () => void;
  /** How each act the list starts ended. */
  readonly ends: ListActEnds;
}): ReactNode {
  const isAdmin = useIsConnectionsAdmin();
  const { state: capabilities } = useCapabilities();
  const acts = useRowActs(ends);
  const dialogs = useOpenDialog<ScreenDialog>();
  const { dialog, open: openDialog } = dialogs;
  const addFocus = useAddServerFocus(dialog !== null);
  const serviceOffers = useServiceOffers(reads.installed, openDialog);
  const page = useConnectPage({
    page: connectPage,
    reads,
    dialogs,
    onCarriedTaken,
  });

  const connectors = connectorsById(
    reads.connectors.status === 'ready' ? reads.connectors.data : [],
  );
  const { yours, shared } = partitionConnections(
    reads.connections.status === 'ready' ? reads.connections.data : [],
  );
  const mayConnect = (connector: ConnectorView): boolean =>
    mayOffer(capabilities, connectSubjectOf(connector, yours));
  const wordsOf = connectionWordsOf(reads.signInKinds);
  const offers = useRowOffers({
    carriage: carriageOf(reads.connectors),
    wordsOf,
    shared,
    acts,
    openDialog,
  });

  return (
    <Stack gap={6}>
      <PageHeader
        eyebrow="Connections"
        title="Connections"
        actions={
          <AddServerButton
            ref={addFocus.buttonRef}
            onOpen={() => {
              openDialog({ kind: 'add-server' });
            }}
          />
        }
      />
      <ActLineNotice line={line} names={connectionNamesOf(reads)} onDismiss={onDismissLine} />
      <FailedRefreshBoundary
        noun="connections"
        reads={[
          reads.rereads.services,
          reads.rereads.connections,
          reads.rereads.signInKinds,
          ...reads.rereads.listings,
        ]}
      >
        {page.notInstalled !== null ? (
          <ErrorState message={notInstalledLine(page.notInstalled)} />
        ) : null}
        {page.refused !== null ? (
          <OutsideAccessNote>{outsideAccessLine(page.refused)}</OutsideAccessNote>
        ) : null}
        <ServicesPanel
          reads={reads}
          mayConnect={mayConnect}
          onConnect={(connector) => {
            openDialog({
              kind: 'connect',
              subject: connectSubjectOf(connector, yours),
              settled: null,
            });
          }}
          offersOf={serviceOffers}
          onInstall={(listing) => {
            openDialog({ kind: 'install', listing });
          }}
        />
        <ConnectionsPart
          title="Your connections"
          state={reads.connections}
          connections={yours}
          connectors={connectors}
          wordsOf={wordsOf}
          offerOf={offers.yours}
          empty={[...connectors.values()].some(mayConnect) ? YOURS_EMPTY_CONNECT : YOURS_EMPTY}
        />
        <ConnectionsPart
          title="Shared connections"
          state={reads.connections}
          connections={shared}
          connectors={connectors}
          wordsOf={wordsOf}
          offerOf={offers.shared}
          empty={SHARED_EMPTY}
          {...sharedLineOf(isAdmin, reads, shared.length)}
        />
        {dialog !== null ? (
          <ScreenDialogView
            key={dialogs.key}
            dialog={dialog}
            connectors={connectors}
            wordsOf={wordsOf}
            servicesRead={reads.rereads.services}
            askOf={page.askOf}
            yours={yours}
            shared={shared}
            ends={endsOfDialog(dialogs, dialog, ends)}
            onConnected={(answer, connectorId) => {
              onConnected();
              page.connected(answer, connectorId);
            }}
            onFinished={(answer, connectorId) => {
              dialogs.close(dialog);
              onFinished(answer, connectorId);
            }}
            onNeedsCredentials={(connector) => {
              addFocus.onHandOff();
              openDialog({ kind: 'credentials', connector });
            }}
            onClose={() => {
              page.close(dialog);
            }}
          />
        ) : null}
      </FailedRefreshBoundary>
    </Stack>
  );
}
