/**
 * The connect page: the connect dialog the route opens over its connector's page, where the
 * session may be offered it — once, when the caller's connections are known, landed and not
 * being read again —, never while a redirect sign-in is still being resumed or a dialog the
 * person opened is open — carrying the notice of a failed sign-in to its connector that
 * returned to it, where that still stands; the ask its link names, read for every connect call
 * made to its connector while the page stands; and the page's end — a connection made to its
 * connector by a call that named its ask, from whichever dialog, or, where its link names no
 * ask, its own dialog left without one. The page's own dialog leaves with the page.
 */
import type { ListedConnector } from '@tai42/api-client';
import { useCapabilities, useLatest, type useOpenDialog } from '@tai42/studio-sdk';
import { useEffect, useState } from 'react';

import type { FlowAnswer } from './connect-outcome';
import { pageStandingOf } from './connect-page-standing';
import type { OAuthNotice } from './oauth';
import type { ScreenDialog } from './screen-dialog';
import type { ConnectSubject } from './use-connect-flow';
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

/** The connect page the route names, as its connector's page opens its dialog. */
export interface ConnectPage {
  /** What the route names; `null` off the connect page. */
  readonly link: ConnectLink | null;
  /** Whether the sign-in that returned here is still running; the dialog waits for it. */
  readonly resuming: boolean;
  /**
   * The notice of the failed sign-in to this page's connector that returned to it, while it
   * stands as the view's line; the dialog opens with it.
   */
  readonly carried: OAuthNotice | null;
  /** End the connect page where the person is still on `link`; whether it ended. */
  readonly leave: (link: ConnectLink | null) => boolean;
}

/** The line of a connect page whose Connect or Reconnect the session may not be offered. */
export function outsideAccessLine({ mode, connector }: ConnectSubject): string {
  const act = mode === 'reconnect' ? 'Reconnecting' : 'Connecting';
  return `${act} ${connector.display_name} is outside your access — it needs write access to connections.`;
}

export function useConnectPage({
  page: { link, resuming, carried, leave },
  connector,
  connections,
  dialogs,
  onCarriedTaken,
}: {
  readonly page: ConnectPage;
  /** The connector of the view; `null` for the list, which no connect page opens over. */
  readonly connector: ListedConnector | null;
  readonly connections: ConnectionsReads['connections'];
  /**
   * The view's one dialog. One the person opened keeps its place, whatever it still has
   * to say, and the page's waits for it to be gone; the dialog of a connect page the person
   * left for this one gives way.
   */
  readonly dialogs: ReturnType<typeof useOpenDialog<ScreenDialog>>;
  /** The dialog opened with the page's `carried` notice: the line that holds it ends. */
  readonly onCarriedTaken: () => void;
}): {
  /** What the page would open where the session may not be offered it; `null` otherwise. */
  readonly refused: ConnectSubject | null;
  /** The session ask a connect call to `connectorId` carries now: the link's, on its connector. */
  readonly askOf: (connectorId: string) => string | null;
  /**
   * A connection to `connectorId` is made, `answer` its flow's answer: where it carries the
   * page's ask on the page's connector, the page ends.
   */
  readonly connected: (answer: FlowAnswer, connectorId: string) => void;
  /**
   * Closes `closed`, left without a connection, where it is still the one open; the page
   * ends where `closed` is its own dialog and its link names no ask.
   */
  readonly close: (closed: ScreenDialog) => void;
} {
  const { state } = useCapabilities();
  // Whether the connect page the route names now has had its dialog — another link on the
  // same mount starts with none — and the last dialog a connect page had.
  const [page, setPage] = useState<{
    readonly link: ConnectLink | null;
    readonly opened: boolean;
    readonly own: ConnectDialog | null;
  }>({ link, opened: false, own: null });

  const standing =
    link === null || connector === null ? null : pageStandingOf(connector, connections, state);
  const offered = standing?.status === 'offered' ? standing.subject : null;
  const { dialog, open: openDialog, close: closeDialog } = dialogs;
  const { opened, own } = page;
  const held = dialog !== null && dialog !== own;
  if (!sameLink(page.link, link)) {
    setPage({ link, opened: false, own });
  } else if (!opened && !resuming && !held && offered !== null) {
    setPage({
      link,
      opened: true,
      own: { kind: 'connect', subject: offered, settled: carried },
    });
  }
  const carriedTakenRef = useLatest(onCarriedTaken);
  useEffect(() => {
    if (own === null) return;
    openDialog(own);
    if (own.settled !== null) carriedTakenRef.current();
  }, [own, openDialog, carriedTakenRef]);

  const gone = link === null;
  useEffect(() => {
    if (gone && own !== null) closeDialog(own);
  }, [gone, own, closeDialog]);

  return {
    refused: standing?.status === 'refused' && !resuming && !opened ? standing.subject : null,
    askOf: (connectorId) => (link?.connector === connectorId ? link.ask : null),
    connected: (answer, connectorId) => {
      leave({ connector: connectorId, ask: answer.ask });
    },
    close: (closed) => {
      if (dialogs.close(closed) && opened && closed === own && link?.ask === null) leave(link);
    },
  };
}
