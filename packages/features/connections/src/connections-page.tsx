/**
 * The Connections page: the screen's list, or one connection's detail where the
 * `connection` search param names one (the shell owns the route).
 *
 * The connect page (`connect`, and the session ask a link names in `ask`) is the
 * connect dialog opened on this screen for that connector — Connect, or Reconnect
 * where the caller's connections decide so — ending in the line the flow's answer
 * says. A sign-in returning here with its result on the URL — a popup-blocked flow,
 * or one no page of the Studio awaits, which the callback page forwards here — is
 * completed on arrival, makes the act its redirect stash says the flow still owes
 * (install and connect's share), and leaves the same line on the view it returned to;
 * an owed share that fails leaves its failure instead. Either way the connection is
 * made, and the connect page ends where the person is still on it. A sign-in that ends
 * without a connection leaves its notice there instead. On the connect page the dialog
 * it opens carries the notice, and the page shows nothing of it until that dialog opens
 * or is ruled out.
 *
 * The last finished act's line stands on the view it lands on until the person
 * leaves that view, dismisses it, or finishes another act; a share or unshare that
 * goes through leaves none; an act the server refused leaves its failure, unless the
 * dialog that started it is still open and shows it; every disconnect returns to the
 * list.
 */
import type { DisconnectResult } from '@tai42/api-client';
import type { PageProps } from '@tai42/studio-sdk';
import { ErrorState } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useCallback, useState } from 'react';

import { useActLine } from './act-line';
import { outcomeLine } from './connect-outcome';
import { ConnectionDetail } from './connection-detail';
import { ConnectionsScreen } from './connections-screen';
import { useFinishFlow } from './finish-flow';
import { useOAuthRedirectResume } from './oauth';
import type { ScreenDialog } from './screen-dialog';
import { type ConnectDialog, useConnectPage } from './use-connect-page';
import type { ActEnd, ConnectionAct, ConnectionActEnds } from './use-connection-acts';
import { useConnectionsReads } from './use-connections-reads';
import { useOpenDialog } from './use-open-dialog';

/** The line of a connect page naming a connector no installed service carries. */
export function notInstalledLine(connectorId: string): string {
  return `No installed service carries the connector ${connectorId}.`;
}

export function ConnectionsPage({ search }: PageProps<'connections'>): ReactNode {
  const reads = useConnectionsReads();
  const dialogs = useOpenDialog<ScreenDialog>();
  const { open: openDialog } = dialogs;
  const pageConnector = search.connect ?? null;
  const pageAsk = search.ask ?? null;
  const selected = search.connection;
  const detailId = selected !== undefined && selected !== '' ? selected : null;
  const { line, leave: leaveLine, dismiss: dismissLine } = useActLine(detailId);
  const connected = (at: string | null, text: string): void => {
    leaveLine({ at, kind: 'connected', text });
  };
  const disconnected = (result: DisconnectResult): void => {
    leaveLine(
      result.upstream_revoke_outcome === 'failed' ? { at: null, kind: 'vendor-grant-live' } : null,
    );
  };
  const failedAt =
    (at: string | null, act: ConnectionAct) =>
    (error: unknown): void => {
      leaveLine({ at, kind: 'write-failed', scope: act, error });
    };
  const lineEnded = (): void => {
    leaveLine(null);
  };
  const disconnectOn = (at: string | null): ActEnd<DisconnectResult> => ({
    onDone: disconnected,
    onFailed: failedAt(at, 'disconnect'),
  });
  const listEnds: ConnectionActEnds = {
    share: { onDone: lineEnded, onFailed: failedAt(null, 'share') },
    unshare: { onDone: lineEnded, onFailed: failedAt(null, 'unshare') },
    disconnect: disconnectOn(null),
  };

  // The view the sign-in returned to, read once as the redirect resume reads its result.
  const [returnedTo] = useState(() => ({ detailId, connector: pageConnector, ask: pageAsk }));
  const resumed = useFinishFlow(
    (answer) => {
      connected(returnedTo.detailId, outcomeLine(answer, returnedTo.ask !== null));
      connectPage.leave(returnedTo.connector);
    },
    (error) => {
      failedAt(returnedTo.detailId, 'share')(error);
      connectPage.leave(returnedTo.connector);
    },
  );
  const resume = useOAuthRedirectResume({
    onSuccess: resumed.finish,
    onFailure: (notice) => {
      leaveLine({ at: returnedTo.detailId, kind: 'not-connected', notice });
    },
  });
  // The connect page's dialog carries the notice of the sign-in that returned to it.
  const carried =
    pageConnector === returnedTo.connector && line?.kind === 'not-connected' ? line.notice : null;
  const openConnectDialog = useCallback(
    (next: ConnectDialog): void => {
      openDialog(next);
      if (next.settled !== null) dismissLine();
    },
    [openDialog, dismissLine],
  );
  const connectPage = useConnectPage({
    connector: pageConnector,
    ask: pageAsk,
    reads,
    resuming: resume.resuming || resumed.pending,
    carried,
    openDialog: openConnectDialog,
  });

  return detailId !== null ? (
    <ConnectionDetail
      connectionId={detailId}
      reads={reads}
      lines={{
        line,
        onDismiss: dismissLine,
        onLine: (text) => {
          if (text === null) leaveLine(null);
          else connected(detailId, text);
        },
        disconnect: disconnectOn(detailId),
      }}
    />
  ) : (
    <ConnectionsScreen
      reads={reads}
      dialog={dialogs.dialog}
      openDialog={openDialog}
      closeDialog={(which) => {
        if (dialogs.close(which)) connectPage.leave(pageConnector);
      }}
      endOfDialogAct={dialogs.endOfDialogAct}
      onConnected={(answer, ask) => {
        connected(detailId, outcomeLine(answer, ask !== null));
      }}
      line={connectPage.dialogAwaited ? null : line}
      onDismissLine={dismissLine}
      messages={
        connectPage.notInstalled !== null ? (
          <ErrorState message={notInstalledLine(connectPage.notInstalled)} />
        ) : null
      }
      ends={listEnds}
    />
  );
}
