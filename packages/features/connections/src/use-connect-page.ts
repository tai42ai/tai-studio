/**
 * The connect page: the connect dialog the route opens on the Connections screen for
 * its connector — once, when the connector is read and the caller's connections are
 * known, never while a redirect sign-in is still being resumed — carrying the notice
 * of a sign-in that returned to it; and what the page shows while the dialog is awaited.
 */
import { useEffect, useState } from 'react';

import type { OAuthNotice } from './oauth';
import type { ScreenDialog } from './screen-dialog';
import { carriageOf, connectSubjectOf, partitionConnections } from './services';
import type { ConnectionsReads } from './use-connections-reads';

/** The connect dialog the screen opens. */
export type ConnectDialog = Extract<ScreenDialog, { kind: 'connect' }>;

/** The line of a connect page naming a connector no installed service carries. */
export function notInstalledLine(connectorId: string): string {
  return `No installed service carries the connector ${connectorId}.`;
}

export function useConnectPage({
  connector: pageConnector,
  ask,
  reads,
  resuming,
  carried,
  openDialog,
}: {
  /** The connector the route names; `null` off the connect page. */
  readonly connector: string | null;
  /** The session ask the link named. */
  readonly ask: string | null;
  readonly reads: ConnectionsReads;
  /**
   * Whether the sign-in that returned here is still running — its completion, or the
   * act it owes; the dialog waits for it.
   */
  readonly resuming: boolean;
  /** The notice of the sign-in that returned to this connect page, while its line stands. */
  readonly carried: OAuthNotice | null;
  /** Opens the dialog, once; `settled` is `carried` as it was then. */
  readonly openDialog: (dialog: ConnectDialog) => void;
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
} {
  // Whether the dialog has opened on the connect page the route names now; another
  // connect page on the same mount starts with none.
  const [page, setPage] = useState({ connector: pageConnector, opened: false });
  if (page.connector !== pageConnector) setPage({ connector: pageConnector, opened: false });

  const carriage = pageConnector === null ? null : carriageOf(reads.connectors)(pageConnector);
  const connectorsSettled = reads.connectors.status !== 'loading';
  const connectionsSettled = reads.connections.status !== 'loading';
  const connector = carriage?.status === 'carried' ? carriage.connector : undefined;
  const dialogAwaited =
    pageConnector !== null && !page.opened && !(connectorsSettled && connector === undefined);
  useEffect(() => {
    if (!dialogAwaited || resuming) return;
    if (connector === undefined || !connectionsSettled) return;
    const yours = partitionConnections(
      reads.connections.status === 'ready' ? reads.connections.data : [],
    ).yours;
    setPage({ connector: pageConnector, opened: true });
    openDialog({
      kind: 'connect',
      subject: connectSubjectOf(connector, yours),
      ask,
      settled: carried,
    });
  }, [
    dialogAwaited,
    resuming,
    pageConnector,
    connector,
    connectionsSettled,
    reads.connections,
    ask,
    carried,
    openDialog,
  ]);

  const notInstalled = carriage?.status === 'uncarried' && !resuming ? pageConnector : null;
  return { dialogAwaited, notInstalled };
}
