/**
 * The Connections screen's list: Services, Your connections and Shared connections,
 * the one dialog their actions, the header's "Add MCP server" and the connect page open,
 * and the lines a finished act leaves.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  ErrorState,
  FailedRefreshBoundary,
  PageHeader,
  Stack,
  useCanWrite,
  useOpenDialog,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useCallback } from 'react';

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
} from './connection-rows';
import { connectionWordsOf } from './connection-words';
import type { OAuthNotice } from './oauth';
import { type ScreenDialog, ScreenDialogView } from './screen-dialog';
import { carriageOf, connectorsById, connectSubjectOf, partitionConnections } from './services';
import { ServicesPanel } from './services-panel';
import { type ConnectDialog, notInstalledLine, useConnectPage } from './use-connect-page';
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

/** The connect page the route names, as the screen opens its dialog. */
export interface ConnectPage {
  /** The connector the route names; `null` off the connect page. */
  readonly connector: string | null;
  /** The session ask the link named. */
  readonly ask: string | null;
  /** Whether the sign-in that returned here is still running; the dialog waits for it. */
  readonly resuming: boolean;
  /** The notice of the sign-in that returned to this connect page, while its line stands. */
  readonly carried: OAuthNotice | null;
  /** End the connect page for `connector` where the person is still on it. */
  readonly leave: (connector: string | null) => void;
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
    signIn: { onFailed: dialogs.failureOfDialogAct(dialog, ends.signIn.onFailed) },
    install: { onFailed: dialogs.failureOfDialogAct(dialog, ends.install.onFailed) },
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
  line,
  onDismissLine,
  ends,
}: {
  readonly reads: ConnectionsReads;
  readonly connectPage: ConnectPage;
  /** A finished connect's answer, the connector it was made on, and the ask its dialog named. */
  readonly onConnected: (answer: FlowAnswer, connectorId: string, ask: string | null) => void;
  /** The line a finished act left on the list, while it stands. */
  readonly line: ActLine | null;
  readonly onDismissLine: () => void;
  /** How each act the list starts ended. */
  readonly ends: ListActEnds;
}): ReactNode {
  const isAdmin = useIsConnectionsAdmin();
  const canConnect = useCanWrite(apiRoutes.post_api_connections_start.path);
  const acts = useRowActs(ends);
  const dialogs = useOpenDialog<ScreenDialog>();
  const { dialog, open: openDialog } = dialogs;
  const openConnectDialog = useCallback(
    (next: ConnectDialog): void => {
      openDialog(next);
      if (next.settled !== null) onDismissLine();
    },
    [openDialog, onDismissLine],
  );
  const addFocus = useAddServerFocus(dialog !== null);
  const serviceOffers = useServiceOffers(reads.installed, openDialog);
  const page = useConnectPage({
    connector: connectPage.connector,
    ask: connectPage.ask,
    reads,
    resuming: connectPage.resuming,
    carried: connectPage.carried,
    openDialog: openConnectDialog,
  });

  const connectors = connectorsById(
    reads.connectors.status === 'ready' ? reads.connectors.data : [],
  );
  const { yours, shared } = partitionConnections(
    reads.connections.status === 'ready' ? reads.connections.data : [],
  );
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
      <ActLineNotice
        line={page.dialogAwaited ? null : line}
        names={connectionNamesOf(reads)}
        onDismiss={onDismissLine}
      />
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
        <ServicesPanel
          reads={reads}
          canConnect={canConnect}
          onConnect={(connector) => {
            openDialog({
              kind: 'connect',
              subject: connectSubjectOf(connector, yours),
              ask: null,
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
          empty={YOURS_EMPTY}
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
            yours={yours}
            shared={shared}
            ends={endsOfDialog(dialogs, dialog, ends)}
            onConnected={onConnected}
            onNeedsCredentials={(connector) => {
              addFocus.onHandOff();
              openDialog({ kind: 'credentials', connector });
            }}
            onClose={() => {
              if (dialogs.close(dialog)) connectPage.leave(connectPage.connector);
            }}
          />
        ) : null}
      </FailedRefreshBoundary>
    </Stack>
  );
}
