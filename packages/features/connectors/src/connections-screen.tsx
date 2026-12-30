/**
 * The Connectors screen's list: every connector the caller reaches or may connect, their
 * connections no listed connector stands for, the listings an administrator may install, the
 * one dialog their acts open, and the line a finished act leaves.
 */
import { apiRoutes } from '@tai42/api-client';
import {
  AppLink,
  Button,
  FailedRefreshBoundary,
  PageHeader,
  Stack,
  useCanWrite,
  useCapabilities,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ActLineNotice } from './act-line';
import { connectionNamesOf } from './connection-names';
import { connectionWordsOf } from './connection-words';
import { InstallListings } from './install-listings';
import { connectorsById, connectSubjectOf, partitionConnections } from './services';
import { CONNECTORS_COME_FROM, ServicesPanel } from './services-panel';
import { UnusableConnections } from './unusable-connections';
import type { ConnectPage } from './use-connect-page';
import { useRowActs } from './use-connection-acts';
import type { ConnectionsReads } from './use-connections-reads';
import { useConnectorOffers } from './use-connector-offers';
import { useRowOffers } from './use-row-offers';
import { useViewDialogs, type ViewLines } from './use-view-dialogs';

const DESCRIPTION = `Services your agents reach through your accounts. ${CONNECTORS_COME_FROM}`;

function HeaderActs({
  typesRead,
  onAdd,
}: {
  /** Whether what a custom connector may be of is read. */
  readonly typesRead: boolean;
  readonly onAdd: () => void;
}): ReactNode {
  const { path, method } = apiRoutes.post_api_connectors;
  const mayAdd = useCanWrite(path, method);
  const mayInstall = useCanWrite(apiRoutes.post_api_marketplace_install.path);
  return (
    <>
      {mayInstall ? (
        <AppLink to="marketplace" search={{}} className="tai-btn tai-btn-secondary">
          Browse marketplace
        </AppLink>
      ) : null}
      {mayAdd ? (
        <Button variant="primary" disabled={!typesRead} onClick={onAdd}>
          Add custom connector
        </Button>
      ) : null}
    </>
  );
}

export function ConnectionsScreen({
  reads,
  connectPage,
  lines,
}: {
  readonly reads: ConnectionsReads;
  readonly connectPage: ConnectPage;
  /** The list's line, and the ends of the acts it starts. */
  readonly lines: ViewLines;
}): ReactNode {
  const { state } = useCapabilities();
  const acts = useRowActs(lines.ends);
  const {
    open: openDialog,
    onEdit,
    view,
  } = useViewDialogs({ reads, connector: null, connectPage, lines });
  const connectorItems = useConnectorOffers(openDialog, onEdit);

  const connectors = connectorsById(
    reads.connectors.status === 'ready' ? reads.connectors.data : [],
  );
  const connections = reads.connections.status === 'ready' ? reads.connections.data : [];
  const offerOf = useRowOffers({
    connectorOf: (id) => connectors.get(id) ?? null,
    wordsOf: connectionWordsOf(reads.signInKinds),
    shared: partitionConnections(connections).shared,
    acts,
    openDialog,
  });

  return (
    <Stack gap={6}>
      <PageHeader
        eyebrow="Connections"
        title="Connectors"
        description={DESCRIPTION}
        actions={
          <HeaderActs
            typesRead={reads.services.status === 'ready'}
            onAdd={() => {
              openDialog({ kind: 'add-connector' });
            }}
          />
        }
      />
      <ActLineNotice line={lines.line} names={connectionNamesOf(reads)} onDismiss={lines.ended} />
      <FailedRefreshBoundary
        noun="connectors"
        reads={[
          reads.rereads.services,
          reads.rereads.connections,
          reads.rereads.signInKinds,
          ...reads.rereads.listings,
        ]}
      >
        <ServicesPanel
          reads={reads}
          offerOf={offerOf}
          connectorItems={connectorItems}
          onConnect={(connector) => {
            openDialog({
              kind: 'connect',
              subject: connectSubjectOf(state, connector, connections),
              settled: null,
            });
          }}
          onEdit={onEdit}
        />
        <UnusableConnections reads={reads} offerOf={offerOf} />
        <InstallListings
          listings={reads.listings}
          onInstall={(listing) => {
            openDialog({ kind: 'install', listing });
          }}
        />
        {view}
      </FailedRefreshBoundary>
    </Stack>
  );
}
