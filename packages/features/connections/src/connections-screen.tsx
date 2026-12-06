/**
 * The Connections screen's list: Services, Your connections and Shared connections,
 * the dialog their actions open, and the lines a finished act leaves.
 */
import type { DisconnectResult } from '@tai42/api-client';
import { apiRoutes } from '@tai42/api-client';
import { PageHeader, Stack, useCanWrite, WriteFailure } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { FlowAnswer } from './connect-outcome';
import {
  ConnectionsPart,
  SHARED_ADMIN_LINE_EMPTY,
  SHARED_ADMIN_LINE_ROWS,
  SHARED_EMPTY,
  YOURS_EMPTY,
} from './connection-rows';
import { VENDOR_GRANT_LIVE } from './connection-text';
import { Notice } from './notice';
import { type ScreenDialog, ScreenDialogView } from './screen-dialog';
import { connectorsById, connectSubjectOf, partitionConnections } from './services';
import { ServicesPanel } from './services-panel';
import { useConnectionActs, useIsConnectionsAdmin } from './use-connection-acts';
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
  setDialog,
  onConnected,
  line,
  onDismissLine,
  vendorGrantLive,
  onDisconnected,
}: {
  readonly reads: ConnectionsReads;
  readonly dialog: ScreenDialog | null;
  readonly setDialog: (dialog: ScreenDialog | null) => void;
  /** A finished connect's answer, and the ask its dialog named. */
  readonly onConnected: (answer: FlowAnswer, ask: string | null) => void;
  /** The line a finished connect leaves, while it stands. */
  readonly line: string | null;
  readonly onDismissLine: () => void;
  /** Whether the last disconnect left its grant live at the vendor. */
  readonly vendorGrantLive: boolean;
  readonly onDisconnected: (result: DisconnectResult) => void;
}): ReactNode {
  const isAdmin = useIsConnectionsAdmin();
  const canConnect = useCanWrite(apiRoutes.post_api_connections_start.path);
  const acts = useConnectionActs();

  const connectors = connectorsById(
    reads.connectors.status === 'ready' ? reads.connectors.data : [],
  );
  const { yours, shared } = partitionConnections(
    reads.connections.status === 'ready' ? reads.connections.data : [],
  );
  const offers = useRowOffers({ connectors, shared, acts, openDialog: setDialog });
  const failedAct =
    dialog === null ? [acts.share, acts.unshare].find((act) => act.isError) : undefined;

  return (
    <Stack gap={6}>
      <PageHeader eyebrow="Connections" title="Connections" />
      {line !== null ? (
        <Notice notice={{ kind: 'success', message: line }} onDismiss={onDismissLine} />
      ) : null}
      {vendorGrantLive ? (
        <p role="status" className="tai-status tai-status-warn" style={{ margin: 0 }}>
          {VENDOR_GRANT_LIVE}
        </p>
      ) : null}
      {failedAct !== undefined ? (
        <WriteFailure
          error={failedAct.error}
          scope={failedAct === acts.share ? 'share' : 'unshare'}
        />
      ) : null}
      <ServicesPanel
        reads={reads}
        canConnect={canConnect}
        onConnect={(connector) => {
          setDialog({ kind: 'connect', subject: connectSubjectOf(connector, yours), ask: null });
        }}
        onInstall={(listing) => {
          setDialog({ kind: 'install', listing });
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
            setDialog(null);
          }}
        />
      ) : null}
    </Stack>
  );
}
