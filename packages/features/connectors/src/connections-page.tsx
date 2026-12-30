/**
 * The Connectors page: the screen's list, or one connector's detail where the `connector`
 * search param names one (the shell owns the route).
 *
 * The connect page (`connect` on a `connector`, and the session ask a link names in `ask`) is
 * the connect dialog opened over that connector's detail — Connect, or Reconnect
 * where the caller's connections decide so — ending in the line the flow's answer
 * says. Its dialog waits while a dialog the person opened there is open, and opens once
 * that is gone; every connect call made to its connector while the page stands carries the
 * ask, and the connection made whose call named the page's ask, from whichever dialog, ends
 * the connect page, its own dialog with it, and leaves the person on the detail; that dialog
 * closed without one ends a page whose link names no ask. A sign-in returning here with its
 * result on the URL — a popup-blocked flow, or one no page of the Studio awaits, which the
 * callback page forwards here — is
 * completed on arrival, ends the connect page where its call named the page's ask on the
 * page's connector, makes the act its redirect stash says the flow still owes (install and
 * connect's share), and leaves the same line on the view it returned to; an owed share that
 * fails leaves its failure instead. A sign-in that ends without a connection leaves its
 * notice on the view it returned to; on the connect page of its connector the dialog the page
 * opens takes the notice where it still stands, and shows it itself.
 */
import { type PageProps, useAppNavigate, useLeaveWhereStillOn } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useCallback, useMemo } from 'react';

import { returnedNoticeOf } from './act-line';
import { ConnectionsScreen } from './connections-screen';
import { ConnectorDetail } from './connector-detail';
import { useFinishFlow } from './finish-flow';
import { useOAuthRedirectResume } from './oauth';
import { useActLines } from './use-act-lines';
import { type ConnectLink, type ConnectPage, sameLink } from './use-connect-page';
import { useConnectionsReads } from './use-connections-reads';

export function ConnectionsPage({ search }: PageProps<'connectors'>): ReactNode {
  const reads = useConnectionsReads();
  const detailId = search.connector ?? null;
  const pageConnector = search.connect === 1 ? detailId : null;
  const pageAsk = search.ask ?? null;
  const navigate = useAppNavigate();
  const toListReplacing = useCallback(() => {
    navigate('connectors', {}, { replace: true });
  }, [navigate]);
  const link = useMemo<ConnectLink | null>(
    () => (pageConnector === null ? null : { connector: pageConnector, ask: pageAsk }),
    [pageConnector, pageAsk],
  );
  const toDetailReplacing = useCallback(
    ({ connector }: ConnectLink) => {
      navigate('connectors', { connector }, { replace: true });
    },
    [navigate],
  );
  const leaveConnectPage = useLeaveWhereStillOn(link, toDetailReplacing, sameLink);
  const leaveDetail = useLeaveWhereStillOn(detailId, toListReplacing);
  const lines = useActLines({ view: detailId, reads, leaveDetail });

  const resumed = useFinishFlow<string | null>(lines.connected, lines.failed('share'));
  const resume = useOAuthRedirectResume({
    onSuccess: (answer, flow) => {
      lines.ended();
      leaveConnectPage(flow === null ? null : { connector: flow.connector, ask: flow.ask });
      resumed.finish(answer, flow?.connector ?? null, flow?.pendingAct ?? null);
    },
    onFailure: (notice, flow) => {
      // A stash that cannot be read still brought the sign-in back here: the page it returned
      // to is its.
      lines.land({ kind: 'not-connected', notice, connector: flow?.connector ?? pageConnector });
    },
  });
  const connectPage: ConnectPage = {
    link,
    resuming: resume.resuming || resumed.pending,
    carried: returnedNoticeOf(lines.line, pageConnector),
    leave: leaveConnectPage,
  };

  // One connector's detail is one view: nothing of it, its dialogs among them, carries to another's.
  return detailId !== null ? (
    <ConnectorDetail
      key={detailId}
      connectorId={detailId}
      reads={reads}
      connectPage={connectPage}
      lines={lines}
    />
  ) : (
    <ConnectionsScreen reads={reads} connectPage={connectPage} lines={lines} />
  );
}
