/**
 * The Connections screen's list: Services, Your connections and Shared connections,
 * the dialog their actions open, and the lines a finished act leaves.
 */
import type { DisconnectResult } from '@tai42/api-client';
import { apiRoutes } from '@tai42/api-client';
import { PageHeader, Stack, useCanWrite } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { type ActLine, ActLineNotice } from './act-line';
import type { FlowAnswer } from './connect-outcome';
import {
  ConnectionsPart,
  SHARED_ADMIN_LINE_EMPTY,
  SHARED_ADMIN_LINE_ROWS,
  SHARED_EMPTY,
  YOURS_EMPTY,
} from './connection-rows';
import { type ScreenDialog, ScreenDialogView } from './screen-dialog';
import { connectorsById, connectSubjectOf, partitionConnections } from './services';
import { ServicesPanel } from './services-panel';
import { type ShareActEnd, useConnectionActs, useIsConnectionsAdmin } from './use-connection-acts';
import type { ConnectionsReads } from './use-connections-reads';
import { useRowOffers } from './use-row-offers';

/** The line under Shared connections: an administrator's, in both states, once the list is read. */
function sharedLineOf(isAdmin: boolean, reads: ConnectionsReads, sharedCount: number) {
  if (!isAdmin || reads.connections.status !== 'ready') return {};
  return { line: sharedCount === 0 ? SHARED_ADMIN_LINE_EMPTY : SHARED_ADMIN_LINE_ROWS };
}

export function ConnectionsScreen({
  reads,
  dialog,
  openDialog,
  closeDialog,
  onConnected,
  line,
  onDismissLine,
  messages,
  onDisconnected,
  onShareAct,
}: {
  readonly reads: ConnectionsReads;
  readonly dialog: ScreenDialog | null;
  readonly openDialog: (dialog: ScreenDialog) => void;
  /** Close `dialog` where it is still the one open. */
  readonly closeDialog: (dialog: ScreenDialog) => void;
  /** A finished connect's answer, and the ask its dialog named. */
  readonly onConnected: (answer: FlowAnswer, ask: string | null) => void;
  /** The line a finished act left on the list, while it stands. */
  readonly line: ActLine | null;
  readonly onDismissLine: () => void;
  /** What the page itself says, shown with the lines under the header. */
  readonly messages: ReactNode;
  readonly onDisconnected: (result: DisconnectResult) => void;
  /** How a row's share or unshare ended. */
  readonly onShareAct: ShareActEnd;
}): ReactNode {
  const isAdmin = useIsConnectionsAdmin();
  const canConnect = useCanWrite(apiRoutes.post_api_connections_start.path);
  const acts = useConnectionActs({
    onDone: onShareAct.onDone,
    onFailed: (act, error) => {
      // The refusal of the Replace dialog's own share is held back: the dialog shows it.
      if (act !== 'share' || dialog?.kind !== 'replace') onShareAct.onFailed(act, error);
    },
  });

  const connectors = connectorsById(
    reads.connectors.status === 'ready' ? reads.connectors.data : [],
  );
  const { yours, shared } = partitionConnections(
    reads.connections.status === 'ready' ? reads.connections.data : [],
  );
  const offers = useRowOffers({ connectors, shared, acts, openDialog });

  return (
    <Stack gap={6}>
      <PageHeader eyebrow="Connections" title="Connections" />
      <ActLineNotice line={line} onDismiss={onDismissLine} />
      {messages}
      <ServicesPanel
        reads={reads}
        canConnect={canConnect}
        onConnect={(connector) => {
          openDialog({
            kind: 'connect',
            subject: connectSubjectOf(connector, yours),
            ask: null,
            settled: null,
          });
        }}
        onInstall={(listing) => {
          openDialog({ kind: 'install', listing });
        }}
      />
      <ConnectionsPart
        title="Your connections"
        state={reads.connections}
        connections={yours}
        connectors={connectors}
        offerOf={offers.yours}
        empty={YOURS_EMPTY}
      />
      <ConnectionsPart
        title="Shared connections"
        state={reads.connections}
        connections={shared}
        connectors={connectors}
        offerOf={offers.shared}
        empty={SHARED_EMPTY}
        {...sharedLineOf(isAdmin, reads, shared.length)}
      />
      {dialog !== null ? (
        <ScreenDialogView
          dialog={dialog}
          connectors={connectors}
          yours={yours}
          shared={shared}
          acts={acts}
          onConnected={onConnected}
          onDisconnected={onDisconnected}
          onClose={() => {
            closeDialog(dialog);
          }}
        />
      ) : null}
    </Stack>
  );
}
