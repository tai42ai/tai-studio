/**
 * The connect page: the connect dialog the route opens on the Connections screen for
 * its connector — once, when the connector is read and the caller's connections are
 * known, never while a redirect sign-in is still being resumed or a dialog the person
 * opened is open — carrying the notice of a sign-in that returned to it; what the page
 * shows while the dialog is awaited; the ask its link names, for every connect to its
 * connector; and the close of the screen's dialogs, which ends the page where it is done.
 */
import type { useOpenDialog } from '@tai42/studio-sdk';
import { useEffect, useState } from 'react';

import type { OAuthNotice } from './oauth';
import type { ScreenDialog } from './screen-dialog';
import { carriageOf, connectSubjectOf, partitionConnections } from './services';
import type { ConnectionsReads } from './use-connections-reads';

type ConnectDialog = Extract<ScreenDialog, { kind: 'connect' }>;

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

/** The line of a connect page naming a connector no installed service carries. */
export function notInstalledLine(connectorId: string): string {
  return `No installed service carries the connector ${connectorId}.`;
}

export function useConnectPage({
  page: { connector: pageConnector, ask, resuming, carried, leave },
  reads,
  dialogs,
  onCarriedTaken,
}: {
  readonly page: ConnectPage;
  readonly reads: ConnectionsReads;
  /**
   * The screen's one dialog. One the person opened keeps its place, whatever it still has
   * to say, and the page's waits for it to be gone; the dialog of a connect page the person
   * left for this one gives way.
   */
  readonly dialogs: ReturnType<typeof useOpenDialog<ScreenDialog>>;
  /** The dialog opened carrying the page's `carried` notice. */
  readonly onCarriedTaken: () => void;
}): {
  /**
   * Whether the dialog is still to open: none has, and the Services read is loading or
   * says an installed service carries the connector; a read that settles any other way
   * ends the wait. The page shows nothing of a sign-in's line meanwhile; the dialog
   * carries it.
   */
  readonly dialogAwaited: boolean;
  /** The connector the route names where no installed service carries it; `null` otherwise. */
  readonly notInstalled: string | null;
  /** The ask a connect to `connectorId` completes, whichever dialog makes it: the link's, on its connector. */
  readonly askOf: (connectorId: string | null) => string | null;
  /**
   * Closes `closed` where it is still the one open. That ends the connect page where `closed`
   * is the page's own, or closed on a connection made to the page's connector, `connectedTo`.
   */
  readonly close: (closed: ScreenDialog, connectedTo: string | null) => void;
} {
  // Whether the dialog has opened on the connect page the route names now — another connect
  // page on the same mount starts with none — and the last dialog a connect page opened.
  const [page, setPage] = useState<{
    readonly connector: string | null;
    readonly opened: boolean;
    readonly own: ConnectDialog | null;
  }>({ connector: pageConnector, opened: false, own: null });
  if (page.connector !== pageConnector) {
    setPage({ connector: pageConnector, opened: false, own: page.own });
  }

  const carriage = pageConnector === null ? null : carriageOf(reads.connectors)(pageConnector);
  const connectorsSettled = reads.connectors.status !== 'loading';
  const connectionsSettled = reads.connections.status !== 'loading';
  const connector = carriage?.status === 'carried' ? carriage.connector : undefined;
  const dialogAwaited =
    pageConnector !== null && !page.opened && !(connectorsSettled && connector === undefined);
  const { dialog, open: openDialog } = dialogs;
  const held = dialog !== null && dialog !== page.own;
  useEffect(() => {
    if (!dialogAwaited || resuming || held) return;
    if (connector === undefined || !connectionsSettled) return;
    const yours = partitionConnections(
      reads.connections.status === 'ready' ? reads.connections.data : [],
    ).yours;
    const own: ConnectDialog = {
      kind: 'connect',
      subject: connectSubjectOf(connector, yours),
      ask,
      settled: carried,
    };
    setPage({ connector: pageConnector, opened: true, own });
    openDialog(own);
    if (carried !== null) onCarriedTaken();
  }, [
    dialogAwaited,
    resuming,
    held,
    pageConnector,
    connector,
    connectionsSettled,
    reads.connections,
    ask,
    carried,
    openDialog,
    onCarriedTaken,
  ]);

  const notInstalled = carriage?.status === 'uncarried' && !resuming ? pageConnector : null;
  const askOf = (connectorId: string | null): string | null =>
    connectorId !== null && connectorId === pageConnector ? ask : null;
  const close = (closed: ScreenDialog, connectedTo: string | null): void => {
    const done =
      (page.opened && closed === page.own) ||
      (connectedTo !== null && connectedTo === pageConnector);
    if (dialogs.close(closed) && done) leave(pageConnector);
  };
  return { dialogAwaited, notInstalled, askOf, close };
}
