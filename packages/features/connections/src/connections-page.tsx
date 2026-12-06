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
 * it ends the connect page only where the person is still on it. A sign-in that ends
 * without a connection leaves its notice there instead; on the connect page, the dialog
 * it opens carries it.
 *
 * The last finished act's line stands on the view it lands on until the person
 * leaves that view, dismisses it, or finishes another act; every disconnect returns
 * to the list.
 */
import type { DisconnectResult } from '@tai42/api-client';
import type { PageProps } from '@tai42/studio-sdk';
import { ErrorState, Stack, useAppNavigate, WriteFailure } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

import { useActLine } from './act-line';
import { outcomeLine } from './connect-outcome';
import { ConnectionDetail } from './connection-detail';
import { ConnectionsScreen } from './connections-screen';
import { useFinishFlow } from './finish-flow';
import { useOAuthRedirectResume } from './oauth';
import type { ScreenDialog } from './screen-dialog';
import { connectSubjectOf, partitionConnections } from './services';
import { useConnectionsReads } from './use-connections-reads';

/** The line of a connect page naming a connector no installed service carries. */
export function notInstalledLine(connectorId: string): string {
  return `No installed service carries the connector ${connectorId}.`;
}

export function ConnectionsPage({ search }: PageProps<'connections'>): ReactNode {
  const navigate = useAppNavigate();
  const reads = useConnectionsReads();
  const [dialog, setDialog] = useState<ScreenDialog | null>(null);
  const [connectPageOpened, setConnectPageOpened] = useState(false);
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

  const connectorNow = useRef(pageConnector);
  useEffect(() => {
    connectorNow.current = pageConnector;
  }, [pageConnector]);
  /** End the connect page for `connector` where the person is still on it. */
  const leaveConnectPage = (connector: string | null): void => {
    if (connector !== null && connectorNow.current === connector) {
      navigate('connections', {}, { replace: true });
    }
  };
  // The view the sign-in returned to, read once as the redirect resume reads its result.
  const [returnedTo] = useState(() => ({ detailId, connector: pageConnector, ask: pageAsk }));
  const resumed = useFinishFlow((answer) => {
    connected(returnedTo.detailId, outcomeLine(answer, returnedTo.ask !== null));
    leaveConnectPage(returnedTo.connector);
  });
  const resume = useOAuthRedirectResume({
    onSuccess: resumed.finish,
    onFailure: (notice) => {
      leaveLine({ at: returnedTo.detailId, kind: 'not-connected', notice });
    },
  });

  const connectors = reads.connectors.status === 'ready' ? reads.connectors.data : null;
  const connectionsSettled = reads.connections.status !== 'loading';
  const connector =
    pageConnector === null ? undefined : connectors?.find((c) => c.id === pageConnector);
  useEffect(() => {
    if (pageConnector === null || connectPageOpened || resume.resuming) return;
    if (connector === undefined || !connectionsSettled) return;
    const yours = partitionConnections(
      reads.connections.status === 'ready' ? reads.connections.data : [],
    ).yours;
    const settled = line?.kind === 'not-connected' ? line.notice : null;
    if (settled !== null) dismissLine();
    setConnectPageOpened(true);
    setDialog({
      kind: 'connect',
      subject: connectSubjectOf(connector, yours),
      ask: pageAsk,
      settled,
    });
  }, [
    pageConnector,
    pageAsk,
    connectPageOpened,
    resume.resuming,
    connector,
    connectionsSettled,
    reads.connections,
    line,
    dismissLine,
  ]);

  const notInstalled =
    pageConnector !== null && connectors !== null && connector === undefined && !resume.resuming;

  return (
    <Stack gap={4}>
      {resumed.shareError !== null ? (
        <WriteFailure error={resumed.shareError} scope="share" />
      ) : null}
      {notInstalled ? <ErrorState message={notInstalledLine(pageConnector)} /> : null}
      {detailId !== null ? (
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
            onDisconnected: disconnected,
          }}
        />
      ) : (
        <ConnectionsScreen
          reads={reads}
          dialog={dialog}
          setDialog={(next) => {
            setDialog(next);
            if (next === null) leaveConnectPage(pageConnector);
          }}
          onConnected={(answer, ask) => {
            setDialog(null);
            connected(detailId, outcomeLine(answer, ask !== null));
            leaveConnectPage(pageConnector);
          }}
          line={line}
          onDismissLine={dismissLine}
          onDisconnected={disconnected}
        />
      )}
    </Stack>
  );
}
