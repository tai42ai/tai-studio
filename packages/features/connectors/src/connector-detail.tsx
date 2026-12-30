/**
 * One connector's page: what it is, the caller's connections of it and the ones shared with
 * the deployment, its tools, and what its maker or an administrator may do with it. A connector
 * the caller may only connect shows its head and its connections alone.
 */
import {
  ApiError,
  apiRoutes,
  type ConnectionView,
  type ConnectorRead,
  type ListedConnector,
} from '@tai42/api-client';
import {
  ActionMenu,
  type ActionMenuItem,
  AppLink,
  ArrowLeftIcon,
  Button,
  coversOwnerAct,
  coversWrite,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  IconTile,
  OutsideAccessNote,
  ownConnectionOf,
  PageHeader,
  Skeleton,
  Stack,
  useApi,
  useCapabilities,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { ActLineNotice } from './act-line';
import { connectionNamesOf } from './connection-names';
import { type ConnectionWords, connectionWordsOf } from './connection-words';
import { ConnectorAboutCard } from './connector-about';
import { SharedConnectionsCard, YourConnectionsCard } from './connector-connections';
import { ConnectorCredentialsCard } from './connector-credentials';
import { ConnectorBadges, primaryLabelOf, sourceLineOf, ToolsPrefix } from './connector-marks';
import { ConnectorToolsCard } from './connector-tools';
import { DetailCard } from './detail-card';
import { connectorKey } from './keys';
import type { ScreenDialog } from './screen-dialog';
import {
  connectSubjectOf,
  type CustomConnector,
  isCustom,
  partitionConnections,
  primaryActOf,
} from './services';
import { type ConnectPage, outsideAccessLine } from './use-connect-page';
import { useRowActs } from './use-connection-acts';
import type { ConnectionsReads } from './use-connections-reads';
import { takesClientCredentials, useConnectorOffers } from './use-connector-offers';
import { type RowOffer, useRowOffers } from './use-row-offers';
import { useViewDialogs, type ViewLines } from './use-view-dialogs';

export interface ConnectorDetailProps {
  readonly connectorId: string;
  readonly reads: ConnectionsReads;
  readonly connectPage: ConnectPage;
  /** The page's line, and the ends of the acts it starts. */
  readonly lines: ViewLines;
}

function HeadFacts({ connector }: { readonly connector: ListedConnector }): ReactNode {
  return (
    <div className="tai-stack tai-stack-2">
      {connector.description !== '' ? <span>{connector.description}</span> : null}
      <ToolsPrefix connector={connector} />
      <div className="tai-row">
        <ConnectorBadges connector={connector} />
        <span>{sourceLineOf(connector)}</span>
      </div>
      {'connectable' in connector ? <span>Reached through a thing shared with you.</span> : null}
    </div>
  );
}

function BackLink(): ReactNode {
  return (
    <div>
      <AppLink to="connectors" search={{}}>
        <span className="tai-status">
          <ArrowLeftIcon />
          Connectors
        </span>
      </AppLink>
    </div>
  );
}

function DangerZone({
  connector,
  openDialog,
}: {
  readonly connector: CustomConnector;
  readonly openDialog: (dialog: ScreenDialog) => void;
}): ReactNode {
  return (
    <DetailCard title="Danger zone">
      <div>
        <Button
          variant="danger"
          onClick={() => {
            openDialog({ kind: 'delete', connector });
          }}
        >
          Delete connector
        </Button>
      </div>
    </DetailCard>
  );
}

/** The cards of what the connector is, for those in whose reach it is. */
function ReachCards({
  connector,
  reads,
  onEdit,
  openDialog,
}: {
  readonly connector: Exclude<ConnectorRead, { connectable: true }>;
  readonly reads: ConnectionsReads;
  /** Opens the connector's edit; `null` offers none. */
  readonly onEdit: ((connector: CustomConnector) => void) | null;
  readonly openDialog: (dialog: ScreenDialog) => void;
}): ReactNode {
  const { state } = useCapabilities();
  const { path, method } = apiRoutes.put_api_connectors_connector_id_vendor_app;
  return (
    <>
      {connector.sub_services.length > 0 ? <ConnectorToolsCard connector={connector} /> : null}
      <ConnectorAboutCard connector={connector} reads={reads} onEdit={onEdit} />
      {takesClientCredentials(connector) && coversWrite(state, path, method) ? (
        <ConnectorCredentialsCard connector={connector} openDialog={openDialog} />
      ) : null}
      {isCustom(connector) &&
      coversOwnerAct(
        state,
        connector.source.owner,
        apiRoutes.delete_api_connectors_connector_id,
      ) ? (
        <DangerZone connector={connector} openDialog={openDialog} />
      ) : null}
    </>
  );
}

/** The head: what the connector is, its first act, and the menu of the rest. */
function ConnectorHead({
  connector,
  connections,
  words,
  offerOf,
  connectorItems,
  openDialog,
}: {
  readonly connector: ListedConnector;
  /** The caller's connections; `null` while they are not read. */
  readonly connections: readonly ConnectionView[] | null;
  readonly words: ConnectionWords;
  readonly offerOf: (connection: ConnectionView) => RowOffer;
  readonly connectorItems: readonly ActionMenuItem[];
  readonly openDialog: (dialog: ScreenDialog) => void;
}): ReactNode {
  const { state } = useCapabilities();
  const own =
    connector.cardinality === 'one' && connections !== null
      ? ownConnectionOf(state, connections, connector.id)
      : null;
  const offer = own === null ? null : offerOf(own);
  const items = [...(offer?.items ?? []), ...connectorItems];
  return (
    <div className="tai-row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
      <IconTile iconUrl={connector.icon_url} title={connector.display_name} />
      <div style={{ minWidth: 0, flex: '1 1 auto' }}>
        <PageHeader
          title={connector.display_name}
          description={<HeadFacts connector={connector} />}
          actions={
            <>
              {connections !== null ? (
                <PrimaryButton
                  label={primaryLabelOf(primaryActOf(state, connector, connections), words)}
                  onPress={() => {
                    openDialog({
                      kind: 'connect',
                      subject: connectSubjectOf(state, connector, connections),
                      settled: null,
                    });
                  }}
                />
              ) : null}
              {items.length > 0 ? (
                <ActionMenu
                  label={`Actions for ${connector.display_name}`}
                  items={items}
                  pending={offer?.pending ?? false}
                  pendingLabel={offer?.pendingLabel ?? undefined}
                />
              ) : null}
            </>
          }
        />
      </div>
    </div>
  );
}

/** The page's first act; nothing where it has none. */
function PrimaryButton({
  label,
  onPress,
}: {
  readonly label: string | null;
  readonly onPress: () => void;
}): ReactNode {
  return label === null ? null : (
    <Button variant="primary" onClick={onPress}>
      {label}
    </Button>
  );
}

function ConnectorPage({
  connector,
  reads,
  connectPage,
  lines,
}: Omit<ConnectorDetailProps, 'connectorId'> & { readonly connector: ConnectorRead }): ReactNode {
  const acts = useRowActs(lines.ends);
  const {
    open: openDialog,
    onEdit,
    page,
    view,
  } = useViewDialogs({ reads, connector, connectPage, lines });
  const connectorOffers = useConnectorOffers(openDialog, onEdit);
  const connections = reads.connections.status === 'ready' ? reads.connections.data : null;
  const wordsOf = connectionWordsOf(reads.signInKinds);
  const words = wordsOf(connector.id);
  const offerOf = useRowOffers({
    connectorOf: () => connector,
    wordsOf,
    shared: partitionConnections(connections ?? []).shared,
    acts,
    openDialog,
  });
  const cards = { connector, reads, words, offerOf };
  return (
    <>
      <ConnectorHead
        connector={connector}
        connections={connections}
        words={words}
        offerOf={offerOf}
        connectorItems={connectorOffers(connector)}
        openDialog={openDialog}
      />
      {page.refused !== null ? (
        <OutsideAccessNote>{outsideAccessLine(page.refused)}</OutsideAccessNote>
      ) : null}
      <ActLineNotice line={lines.line} names={connectionNamesOf(reads)} onDismiss={lines.ended} />
      <YourConnectionsCard
        {...cards}
        ends={lines.ends}
        subServices={{
          onStarted: lines.ended,
          saved: lines.ends.subServices,
          onConnected: lines.finished,
          signIn: lines.ends.signIn,
        }}
        onConnect={() => {
          openDialog({ kind: 'connect', subject: { mode: 'connect', connector }, settled: null });
        }}
      />
      <SharedConnectionsCard {...cards} />
      {'connectable' in connector ? null : (
        <ReachCards connector={connector} reads={reads} onEdit={onEdit} openDialog={openDialog} />
      )}
      {view}
    </>
  );
}

/** What stands on the page of a connector the server does not answer; `null` for another failure. */
function unansweredTitle(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 404) return 'This connector is not yours or does not exist.';
  if (error.status === 409) return 'This connector is disabled by an administrator.';
  return null;
}

export function ConnectorDetail({ connectorId, ...page }: ConnectorDetailProps): ReactNode {
  const { reads, lines } = page;
  const api = useApi();
  const read = useQuery({
    queryKey: connectorKey(connectorId),
    queryFn: ({ signal }) => api.getConnector(connectorId, signal),
  });
  const unanswered = unansweredTitle(read.error);
  if (read.isSuccess || (read.isRefetchError && unanswered === null)) {
    return (
      <Stack gap={6}>
        <BackLink />
        <FailedRefreshBoundary
          noun="connector"
          reads={[
            read,
            reads.rereads.services,
            reads.rereads.connections,
            reads.rereads.signInKinds,
          ]}
        >
          <ConnectorPage connector={read.data} {...page} />
        </FailedRefreshBoundary>
      </Stack>
    );
  }
  return (
    <Stack gap={6}>
      <BackLink />
      <ActLineNotice line={lines.line} names={connectionNamesOf(reads)} onDismiss={lines.ended} />
      {read.isPending ? (
        <>
          <Skeleton height={64} />
          <Skeleton height={160} />
        </>
      ) : unanswered !== null ? (
        <EmptyState title={unanswered} />
      ) : (
        <ErrorState
          message={`Could not load the connector: ${errorMessage(read.error)}`}
          onRetry={() => {
            void read.refetch();
          }}
        />
      )}
    </Stack>
  );
}
