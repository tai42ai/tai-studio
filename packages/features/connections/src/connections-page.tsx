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
 * goes through leaves none; an act the server refused leaves its failure, and a sign-in
 * that ended without a connection its notice, unless the dialog that started it is
 * still open and shows it; a sub-services change that needs the vendor's consent and got
 * no sign-in link says so; a disconnect from a record's detail returns to the list where
 * the person is still on that record.
 */
import type { DisconnectResult } from '@tai42/api-client';
import type { PageProps } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { useActLine } from './act-line';
import { outcomeLine } from './connect-outcome';
import { ConnectionDetail } from './connection-detail';
import type { SubServicesSaved } from './connection-sub-services';
import { ConnectionsScreen } from './connections-screen';
import { useFinishFlow } from './finish-flow';
import { type OAuthNotice, useOAuthRedirectResume } from './oauth';
import type { ActEnd, ConnectionActEnds, ViewAct } from './use-connection-acts';
import { useConnectionsReads } from './use-connections-reads';
import { useLeaveForList } from './use-leave-for-list';

export function ConnectionsPage({ search }: PageProps<'connections'>): ReactNode {
  const reads = useConnectionsReads();
  const pageConnector = search.connect ?? null;
  const pageAsk = search.ask ?? null;
  const selected = search.connection;
  const detailId = selected !== undefined && selected !== '' ? selected : null;
  const leaveConnectPage = useLeaveForList(pageConnector, { replace: true });
  const leaveDetail = useLeaveForList(detailId, { replace: false });
  const { line, leave: leaveLine, dismiss: dismissLine } = useActLine(detailId);
  const connected = (at: string | null, text: string): void => {
    leaveLine({ at, kind: 'connected', text });
  };
  const failedAt =
    (at: string | null, act: ViewAct) =>
    (error: unknown): void => {
      leaveLine({ at, kind: 'write-failed', scope: act, error });
    };
  const notConnectedAt =
    (at: string | null) =>
    (notice: OAuthNotice): void => {
      leaveLine({ at, kind: 'not-connected', notice });
    };
  const lineEnded = (): void => {
    leaveLine(null);
  };
  const disconnectOn = (at: string | null): ActEnd<DisconnectResult> => ({
    onDone: (result) => {
      leaveLine(
        result.upstream_revoke_outcome === 'failed'
          ? { at: null, kind: 'vendor-grant-live' }
          : null,
      );
      leaveDetail(at);
    },
    onFailed: failedAt(at, 'disconnect'),
  });
  const subServicesOn = (at: string): ActEnd<SubServicesSaved> => ({
    onDone: (result) => {
      leaveLine(
        result.consent_required && result.authorize_url === null
          ? { at, kind: 'consent-required' }
          : null,
      );
    },
    onFailed: failedAt(at, 'sub-services'),
  });
  const listEnds: ConnectionActEnds = {
    share: { onDone: lineEnded, onFailed: failedAt(null, 'share') },
    unshare: { onDone: lineEnded, onFailed: failedAt(null, 'unshare') },
    disconnect: disconnectOn(null),
    signIn: { onFailed: notConnectedAt(null) },
    install: { onFailed: failedAt(null, 'install') },
  };

  // The view the sign-in returned to, read once as the redirect resume reads its result.
  const [returnedTo] = useState(() => ({ detailId, connector: pageConnector, ask: pageAsk }));
  const resumed = useFinishFlow(
    (answer) => {
      connected(returnedTo.detailId, outcomeLine(answer, returnedTo.ask !== null));
      leaveConnectPage(returnedTo.connector);
    },
    (error) => {
      failedAt(returnedTo.detailId, 'share')(error);
      leaveConnectPage(returnedTo.connector);
    },
  );
  const resume = useOAuthRedirectResume({
    onSuccess: resumed.finish,
    onFailure: notConnectedAt(returnedTo.detailId),
  });
  // The connect page's dialog carries the notice of the sign-in that returned to it.
  const carried =
    pageConnector === returnedTo.connector && line?.kind === 'not-connected' ? line.notice : null;

  // One record's detail is one view: nothing of it, its dialogs among them, carries to another's.
  return detailId !== null ? (
    <ConnectionDetail
      key={detailId}
      connectionId={detailId}
      reads={reads}
      lines={{
        line,
        onDismiss: dismissLine,
        lineEnded,
        connected: (text) => {
          connected(detailId, text);
        },
        notConnected: notConnectedAt(detailId),
        subServices: subServicesOn(detailId),
        disconnect: disconnectOn(detailId),
      }}
    />
  ) : (
    <ConnectionsScreen
      reads={reads}
      connectPage={{
        connector: pageConnector,
        ask: pageAsk,
        resuming: resume.resuming || resumed.pending,
        carried,
        leave: leaveConnectPage,
      }}
      onConnected={(answer, ask) => {
        connected(detailId, outcomeLine(answer, ask !== null));
      }}
      line={line}
      onDismissLine={dismissLine}
      ends={listEnds}
    />
  );
}
