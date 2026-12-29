/**
 * The one dialog a view of connectors holds, opened by its acts and by the connect page, with
 * each act's end: a failure stands in the dialog while it is open, and as the view's line once
 * it is not.
 */
import type { ListedConnector } from '@tai42/api-client';
import { useOpenDialog } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { ActLine } from './act-line';
import type { FlowAnswer } from './connect-outcome';
import { type ScreenDialog, ScreenDialogView } from './screen-dialog';
import type { CustomConnector } from './services';
import { type ConnectPage, useConnectPage } from './use-connect-page';
import type { ConnectionsReads } from './use-connections-reads';
import type { ViewActEnds } from './use-connector-acts';

/** The line of the view, and what its acts do to it. */
export interface ViewLines {
  /** The line a finished act left on the view, while it stands. */
  readonly line: ActLine | null;
  /** The line that stands ends: dismissed, taken by a dialog, or another act began or made its connection. */
  readonly ended: () => void;
  /** A finished connect's answer and the connector it was made on. */
  readonly finished: (answer: FlowAnswer, connectorId: string) => void;
  /** How each act the view starts ended. */
  readonly ends: ViewActEnds;
}

/** The view's `ends` for the acts `dialog` starts, each failure held back while `dialog` shows it. */
function endsOfDialog(
  { endOfDialogAct, failureOfDialogAct }: ReturnType<typeof useOpenDialog<ScreenDialog>>,
  dialog: ScreenDialog,
  ends: ViewActEnds,
): ViewActEnds {
  return {
    share: endOfDialogAct(dialog, ends.share),
    unshare: endOfDialogAct(dialog, ends.unshare),
    disconnect: endOfDialogAct(dialog, ends.disconnect),
    listTools: endOfDialogAct(dialog, ends.listTools),
    subServices: endOfDialogAct(dialog, ends.subServices),
    settings: endOfDialogAct(dialog, ends.settings),
    connect: { onFailed: failureOfDialogAct(dialog, ends.connect.onFailed) },
    signIn: { onFailed: failureOfDialogAct(dialog, ends.signIn.onFailed) },
    install: {
      act: endOfDialogAct(dialog, ends.install.act),
      reload: { onFailed: failureOfDialogAct(dialog, ends.install.reload.onFailed) },
    },
    credentials: endOfDialogAct(dialog, ends.credentials),
    credentialsRemoved: endOfDialogAct(dialog, ends.credentialsRemoved),
    connectorShare: { onFailed: failureOfDialogAct(dialog, ends.connectorShare.onFailed) },
    edited: ends.edited,
    deleted: endOfDialogAct(dialog, ends.deleted),
  };
}

export function useViewDialogs({
  reads,
  connector,
  connectPage,
  lines: { ended, finished, ends },
}: {
  readonly reads: ConnectionsReads;
  /** The connector the view itself reads; `null` for the list. */
  readonly connector: ListedConnector | null;
  readonly connectPage: ConnectPage;
  readonly lines: ViewLines;
}): {
  readonly open: (dialog: ScreenDialog) => void;
  /** Opens a connector's edit; `null` until what the edit counts and offers is read. */
  readonly onEdit: ((connector: CustomConnector) => void) | null;
  readonly page: ReturnType<typeof useConnectPage>;
  /** The open dialog, or nothing. */
  readonly view: ReactNode;
} {
  const dialogs = useOpenDialog<ScreenDialog>();
  const { dialog, open } = dialogs;
  const page = useConnectPage({
    page: connectPage,
    connector,
    connections: reads.connections,
    dialogs,
    onCarriedTaken: ended,
  });
  const counted = reads.connections.status === 'ready' || reads.connections.status === 'refused';
  const onEdit =
    reads.services.status === 'ready' && counted
      ? (edited: CustomConnector): void => {
          open({ kind: 'edit', connector: edited });
        }
      : null;
  const view =
    dialog === null ? null : (
      <ScreenDialogView
        key={dialogs.key}
        dialog={dialog}
        connector={connector}
        reads={reads}
        askOf={page.askOf}
        ends={endsOfDialog(dialogs, dialog, ends)}
        onStarted={ended}
        onConnected={(answer, connectorId) => {
          ended();
          page.connected(answer, connectorId);
        }}
        onFinished={(answer, connectorId) => {
          dialogs.close(dialog);
          finished(answer, connectorId);
        }}
        onClose={() => {
          page.close(dialog);
        }}
      />
    );
  return { open, onEdit, page, view };
}
