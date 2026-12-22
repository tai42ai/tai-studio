/**
 * The Connections page: the screen's list, or one connection's detail where the
 * `connection` search param names one (the shell owns the route).
 *
 * The connect page (`connect`, and the session ask a link names in `ask`) is the
 * connect dialog opened on this screen for that connector — Connect, or Reconnect
 * where the caller's connections decide so — ending in the line the flow's answer
 * says. Its dialog waits while a dialog the person opened there is open, and opens once
 * that is gone; every connect call made to its connector while the page stands carries the
 * ask, and the connection made whose call named the page's ask, from whichever dialog, ends
 * the connect page, its own dialog with it. A sign-in returning here with its result on
 * the URL — a popup-blocked flow, or one no page of the Studio awaits, which the callback page forwards here — is
 * completed on arrival, ends the connect page where its call named the page's ask on the
 * page's connector, makes the act its redirect stash says the flow still owes (install and
 * connect's share), and leaves the same line on the view it returned to; an owed share that
 * fails leaves its failure instead. A sign-in that ends without a connection leaves its
 * notice on the view it returned to; on the connect page of its connector the dialog the page
 * opens takes the notice where it still stands, and shows it itself.
 *
 * The last finished act's line stands on the view the person is on when it lands, or the
 * one the ending moves them to, until the person leaves that view, dismisses it, or
 * finishes another act — a connection made, before the share its flow may owe, and an install
 * gone through among them; a refusal names its act and what it was made on, or, where the
 * store is off, says only what is not configured; a share or
 * unshare that goes through leaves none; an act the server refused leaves its failure, an
 * install, or a server's add or removal, whose reload did not reach every worker its report,
 * and a sign-in that ended without a connection its notice, unless the dialog that started it
 * is still open and shows it; a sub-services change that needs the vendor's consent and got
 * no sign-in link says so; a disconnect from a record's detail returns to the list where
 * the person is still on that record.
 */
import type { DisconnectResult } from '@tai42/api-client';
import {
  type ActEnd,
  type PageProps,
  useAppNavigate,
  useLandedOn,
  useLeaveWhereStillOn,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useCallback, useMemo } from 'react';

import { type ActLine, returnedNoticeOf } from './act-line';
import type { FlowAnswer } from './connect-outcome';
import { ConnectionDetail } from './connection-detail';
import { connectionNamesOf } from './connection-names';
import type { SubServicesSaved } from './connection-sub-services';
import { connectionWordsOf } from './connection-words';
import { ConnectionsScreen, type ListActEnds } from './connections-screen';
import { useFinishFlow } from './finish-flow';
import { type OAuthNotice, useOAuthRedirectResume } from './oauth';
import type { ConnectRefusal } from './use-connect-flow';
import { type ConnectLink, sameLink } from './use-connect-page';
import type { ConnectionAct, ConnectionActFailure } from './use-connection-acts';
import { useConnectionsReads } from './use-connections-reads';

export function ConnectionsPage({ search }: PageProps<'connections'>): ReactNode {
  const reads = useConnectionsReads();
  const pageConnector = search.connect ?? null;
  const pageAsk = search.ask ?? null;
  const selected = search.connection;
  const detailId = selected !== undefined && selected !== '' ? selected : null;
  const navigate = useAppNavigate();
  const toListReplacing = useCallback(() => {
    navigate('connections', {}, { replace: true });
  }, [navigate]);
  const toList = useCallback(() => {
    navigate('connections', {});
  }, [navigate]);
  const link = useMemo<ConnectLink | null>(
    () => (pageConnector === null ? null : { connector: pageConnector, ask: pageAsk }),
    [pageConnector, pageAsk],
  );
  const leaveConnectPage = useLeaveWhereStillOn(link, toListReplacing, sameLink);
  const leaveDetail = useLeaveWhereStillOn(detailId, toList);
  const line = useLandedOn<string | null, ActLine>(detailId);
  const lineEnded = (): void => {
    line.land(null);
  };
  const connected = (answer: FlowAnswer, connectorId: string | null): void => {
    line.land({ kind: 'connected', answer, connectorId });
  };
  const notConnected = (notice: OAuthNotice): void => {
    line.land({ kind: 'not-connected', notice, connector: null });
  };
  const connectFailed = ({ subject: { mode, connector }, error }: ConnectRefusal): void => {
    const words = connectionWordsOf(reads.signInKinds)(connector.id);
    const about = words[mode].failedOn(connector.display_name);
    line.land({ kind: 'write-failed', scope: mode, about, error });
  };
  const names = connectionNamesOf(reads);
  const failed =
    (act: ConnectionAct) =>
    ({ id, error }: ConnectionActFailure): void => {
      const service = names.serviceOf(id);
      const about =
        act === 'disconnect' ? names.wordsOf(id).disconnect.failedOn(service) : `${act} ${service}`;
      line.land({ kind: 'write-failed', scope: act, about, error });
    };
  const disconnectOn = (at: string | null): ActEnd<DisconnectResult, ConnectionActFailure> => ({
    onDone: (result) => {
      const left = leaveDetail(at);
      const said: ActLine | null =
        result.upstream_revoke_outcome === 'failed' ? { kind: 'vendor-grant-live' } : null;
      if (left && said !== null) line.landOn(null, said);
      else line.land(said);
    },
    onFailed: failed('disconnect'),
  });
  const subServicesOn = (id: string): ActEnd<SubServicesSaved> => ({
    onDone: (result) => {
      line.land(
        result.consent_required && result.authorize_url === null
          ? { kind: 'consent-required', connectionId: id }
          : null,
      );
    },
    onFailed: (error) => {
      line.land({
        kind: 'write-failed',
        scope: 'sub-services',
        about: `save the sub-services of ${names.serviceOf(id)}`,
        error,
      });
    },
  });
  const listEnds: ListActEnds = {
    share: { onDone: lineEnded, onFailed: failed('share') },
    unshare: { onDone: lineEnded, onFailed: failed('unshare') },
    disconnect: disconnectOn(null),
    connect: { onFailed: connectFailed },
    signIn: { onFailed: notConnected },
    install: {
      act: {
        onDone: lineEnded,
        onFailed: ({ name, error }) => {
          line.land({ kind: 'write-failed', scope: 'install', about: `install ${name}`, error });
        },
      },
      reload: { onFailed: line.land },
    },
    server: {
      act: { onDone: lineEnded, onFailed: line.land },
      reload: { onFailed: line.land },
    },
  };

  const resumed = useFinishFlow<string | null>((answer, connectorId) => {
    connected(answer, connectorId);
  }, failed('share'));
  const resume = useOAuthRedirectResume({
    onSuccess: (made, flow) => {
      lineEnded();
      const answer: FlowAnswer = { ...made, ask: flow?.ask ?? null };
      leaveConnectPage(flow === null ? null : { connector: flow.connector, ask: flow.ask });
      resumed.finish(answer, flow?.connector ?? null, flow?.pendingAct ?? null);
    },
    onFailure: (notice, flow) => {
      // A stash that cannot be read still brought the sign-in back here: the page it returned
      // to is its.
      line.land({ kind: 'not-connected', notice, connector: flow?.connector ?? pageConnector });
    },
  });

  // One record's detail is one view: nothing of it, its dialogs among them, carries to another's.
  return detailId !== null ? (
    <ConnectionDetail
      key={detailId}
      connectionId={detailId}
      reads={reads}
      lines={{
        line: line.on,
        onDismiss: lineEnded,
        lineEnded,
        connected,
        connectFailed,
        notConnected,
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
        carried: returnedNoticeOf(line.on, pageConnector),
        leave: leaveConnectPage,
      }}
      onConnected={lineEnded}
      onFinished={connected}
      line={line.on}
      onDismissLine={lineEnded}
      onCarriedTaken={lineEnded}
      ends={listEnds}
    />
  );
}
