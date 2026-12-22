/**
 * The connect page: the connect dialog the route opens on the Connections screen for
 * its connector — once, when the connector is read and the caller's connections are
 * known — landed, and not being read again —, never while a redirect sign-in is still being
 * resumed or a dialog the person opened is open — carrying the notice of a failed sign-in to
 * its connector that returned to it, or to the list before it was opened, where that still
 * stands; the ask its link names, read for every connect call made to its connector while
 * the page stands; and the page's end — a connection made to its connector by a call that
 * named its ask, from whichever dialog, or its own dialog left without one.
 */
import type { useOpenDialog } from '@tai42/studio-sdk';
import { useEffect, useRef, useState } from 'react';

import type { FlowAnswer } from './connect-outcome';
import type { OAuthNotice } from './oauth';
import type { ScreenDialog } from './screen-dialog';
import { carriageOf, connectSubjectOf, partitionConnections } from './services';
import type { ConnectionsReads } from './use-connections-reads';

type ConnectDialog = Extract<ScreenDialog, { kind: 'connect' }>;

/** The link a connect page is: its connector and the ask it names. */
export interface ConnectLink {
  readonly connector: string;
  readonly ask: string | null;
}

/** Whether both name one connect page, or neither names any. */
export const sameLink = (now: ConnectLink | null, named: ConnectLink | null): boolean =>
  now?.connector === named?.connector && now?.ask === named?.ask;

/** The connect page the route names, as the screen opens its dialog. */
export interface ConnectPage {
  /** The connector the route names; `null` off the connect page. */
  readonly connector: string | null;
  /** The session ask the link named. */
  readonly ask: string | null;
  /** Whether the sign-in that returned here is still running; the dialog waits for it. */
  readonly resuming: boolean;
  /**
   * The notice of the failed sign-in to this page's connector that returned to it, or to the
   * list before it was opened, while it stands as the view's line; the dialog opens with it.
   */
  readonly carried: OAuthNotice | null;
  /** End the connect page where the person is still on `link`; whether it ended. */
  readonly leave: (link: ConnectLink | null) => boolean;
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
  /** The dialog opened with the page's `carried` notice: the line that holds it ends. */
  readonly onCarriedTaken: () => void;
}): {
  /** The connector the route names where no installed service carries it; `null` otherwise. */
  readonly notInstalled: string | null;
  /** The session ask a connect call to `connectorId` carries now: the link's, on its connector. */
  readonly askOf: (connectorId: string | null) => string | null;
  /**
   * A connection to `connectorId` is made, `answer` its flow's answer: where it carries the
   * page's ask on the page's connector, the page ends — its route leaves, and its own
   * dialog, where it is the one open, closes.
   */
  readonly connected: (answer: FlowAnswer, connectorId: string) => void;
  /**
   * Closes `closed`, left without a connection, where it is still the one open; the page
   * ends where `closed` is its own dialog.
   */
  readonly close: (closed: ScreenDialog) => void;
} {
  const link: ConnectLink | null =
    pageConnector === null ? null : { connector: pageConnector, ask };
  // Whether the dialog has opened on the connect page the route names now — another link on
  // the same mount starts with none — and the last dialog a connect page opened.
  const [page, setPage] = useState<{
    readonly link: ConnectLink | null;
    readonly opened: boolean;
    readonly own: ConnectDialog | null;
  }>({ link, opened: false, own: null });
  if (!sameLink(page.link, link)) {
    setPage({ link, opened: false, own: page.own });
  }

  // The page's dialog as the last open set it, for `connected`, which a dialog already left calls.
  const ownRef = useRef<ConnectDialog | null>(null);

  const carriage = pageConnector === null ? null : carriageOf(reads.connectors)(pageConnector);
  const connectorsSettled = reads.connectors.status !== 'loading';
  // The caller's connections are known: the list landed and is not being read again, as every
  // connection made reads it.
  const connectionsKnown =
    reads.connections.status !== 'loading' &&
    !(reads.connections.status === 'ready' && reads.connections.rereading);
  const connector = carriage?.status === 'carried' ? carriage.connector : undefined;
  // Whether the dialog is still to open: none has, and the Services read is loading or says an
  // installed service carries the connector; a read that settles any other way ends the wait.
  const dialogAwaited =
    pageConnector !== null && !page.opened && !(connectorsSettled && connector === undefined);
  const { dialog, open: openDialog } = dialogs;
  const held = dialog !== null && dialog !== page.own;
  useEffect(() => {
    if (!dialogAwaited || resuming || held) return;
    if (connector === undefined || !connectionsKnown) return;
    const yours = partitionConnections(
      reads.connections.status === 'ready' ? reads.connections.data : [],
    ).yours;
    const own: ConnectDialog = {
      kind: 'connect',
      subject: connectSubjectOf(connector, yours),
      settled: carried,
    };
    setPage((now) => ({ ...now, opened: true, own }));
    ownRef.current = own;
    openDialog(own);
    if (carried !== null) onCarriedTaken();
  }, [
    dialogAwaited,
    resuming,
    held,
    connector,
    connectionsKnown,
    reads.connections,
    carried,
    openDialog,
    onCarriedTaken,
  ]);

  const notInstalled = carriage?.status === 'uncarried' && !resuming ? pageConnector : null;
  const askOf = (connectorId: string | null): string | null =>
    connectorId !== null && connectorId === pageConnector ? ask : null;
  const connected = (answer: FlowAnswer, connectorId: string): void => {
    if (leave({ connector: connectorId, ask: answer.ask }) && ownRef.current !== null) {
      dialogs.close(ownRef.current);
    }
  };
  const close = (closed: ScreenDialog): void => {
    if (dialogs.close(closed) && page.opened && closed === page.own) leave(link);
  };
  return { notInstalled, askOf, connected, close };
}
