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
 * (install and connect's share), and shows the same line.
 *
 * The last finished act's line stands on the view it lands on until the person
 * leaves that view, dismisses it, or finishes another act; every disconnect returns
 * to the list.
 */
import type { DisconnectResult } from '@tai42/api-client';
import type { PageProps } from '@tai42/studio-sdk';
import { ErrorState, Stack, useAppNavigate, WriteFailure } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';

import { useActLine } from './act-line';
import { outcomeLine } from './connect-outcome';
import { ConnectionDetail } from './connection-detail';
import { ConnectionsScreen } from './connections-screen';
import { useFinishFlow } from './finish-flow';
import { Notice } from './notice';
import { OAUTH_WRITE, useOAuthRedirectResume } from './oauth';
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
  const actLine = useActLine(detailId);
  const connected = (text: string): void => {
    actLine.leave({ at: detailId, kind: 'connected', text });
  };
  const disconnected = (result: DisconnectResult): void => {
    actLine.leave(
      result.upstream_revoke_outcome === 'failed' ? { at: null, kind: 'vendor-grant-live' } : null,
    );
  };

  const leaveConnectPage = (): void => {
    if (pageConnector !== null) navigate('connections', {}, { replace: true });
  };
  const resumed = useFinishFlow((answer) => {
    connected(outcomeLine(answer, pageAsk !== null));
    leaveConnectPage();
  });
  const resume = useOAuthRedirectResume({ onSuccess: resumed.finish });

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
    setConnectPageOpened(true);
    setDialog({ kind: 'connect', subject: connectSubjectOf(connector, yours), ask: pageAsk });
  }, [
    pageConnector,
    pageAsk,
    connectPageOpened,
    resume.resuming,
    connector,
    connectionsSettled,
    reads.connections,
  ]);

  const notInstalled =
    pageConnector !== null && connectors !== null && connector === undefined && !resume.resuming;

  return (
    <Stack gap={4}>
      {resume.notice !== null ? (
        <Notice notice={resume.notice} onDismiss={resume.clearNotice} scope={OAUTH_WRITE} />
      ) : null}
      {resumed.shareError !== null ? (
        <WriteFailure error={resumed.shareError} scope="share" />
      ) : null}
      {notInstalled ? <ErrorState message={notInstalledLine(pageConnector)} /> : null}
      {detailId !== null ? (
        <ConnectionDetail
          connectionId={detailId}
          reads={reads}
          lines={{
            line: actLine.line,
            onDismiss: actLine.dismiss,
            onLine: (text) => {
              if (text === null) actLine.leave(null);
              else connected(text);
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
            if (next === null) leaveConnectPage();
          }}
          onConnected={(answer, ask) => {
            setDialog(null);
            connected(outcomeLine(answer, ask !== null));
            leaveConnectPage();
          }}
          line={actLine.line}
          onDismissLine={actLine.dismiss}
          onDisconnected={disconnected}
        />
      )}
    </Stack>
  );
}
