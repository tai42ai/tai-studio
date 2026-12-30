/**
 * The connectors' list: a table, one row a connector, or one card a connector on a phone.
 * Either way an entry shows what the connector is and where it comes from, the caller's
 * connections of it, the shared ones, its first act, and the menu of the rest.
 */
import type { ConnectionView, ListedConnector } from '@tai42/api-client';
import {
  ActionMenu,
  type ActionMenuItem,
  AppLink,
  Badge,
  Button,
  Card,
  countedNoun,
  EntityCardGrid,
  IconTile,
  ownConnectionOf,
  ownsRecord,
  ScrollRegion,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useAppNavigate,
  useBreakpoint,
  useCapabilities,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { ConnectionWords } from './connection-words';
import { ConnectorBadges, primaryLabelOf, sourceLineOf, ToolsPrefix } from './connector-marks';
import {
  clientOwedBy,
  type CustomConnector,
  isCustom,
  isServed,
  ownConnectionsOf,
  primaryActOf,
  sharedConnectionsOf,
  sharedSlotOf,
} from './services';
import { StateBadge } from './state-badge';
import type { RowOffer } from './use-row-offers';

const LIST_LABEL = 'Connectors';

const NONE = <span className="tai-muted">—</span>;

export interface ConnectorListProps {
  readonly connectors: readonly ListedConnector[];
  /** The caller's connections and the shared ones; `null` while they are not read. */
  readonly connections: readonly ConnectionView[] | null;
  /** Each connector id's words. */
  readonly wordsOf: (connectorId: string) => ConnectionWords;
  /** What a connection offers in its connector's menu. */
  readonly offerOf: (connection: ConnectionView) => RowOffer;
  /** What a connector itself offers in its menu. */
  readonly connectorItems: (connector: ListedConnector) => readonly ActionMenuItem[];
  readonly onConnect: (connector: ListedConnector) => void;
  /** Opens a connector's edit; `null` offers none. */
  readonly onEdit: ((connector: CustomConnector) => void) | null;
}

type EntryProps = Omit<ConnectorListProps, 'connectors'> & { readonly connector: ListedConnector };

function Warning({ children }: { readonly children: string }): ReactNode {
  return <span className="tai-status tai-status-warn">{children}</span>;
}

/** Who sets the client nobody can sign in without, with the maker's way to it. */
function ClientOwed({ connector, onEdit }: Pick<EntryProps, 'connector' | 'onEdit'>): ReactNode {
  const owed = clientOwedBy(connector);
  if (owed === null) return null;
  return (
    <div className="tai-row">
      <Warning>{owed.line}</Warning>
      {owed.mine && onEdit !== null && isCustom(connector) ? (
        <Button
          variant="ghost"
          aria-label={`Set them… for ${connector.display_name}`}
          onClick={() => {
            onEdit(connector);
          }}
        >
          Set them…
        </Button>
      ) : null}
    </div>
  );
}

function ConnectorName({ connector, wordsOf, onEdit }: EntryProps): ReactNode {
  const line = wordsOf(connector.id).serviceLine(connector);
  return (
    <div className="tai-row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
      <IconTile iconUrl={connector.icon_url} title={connector.display_name} />
      <div className="tai-stack tai-stack-1" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <div className="tai-row">
          <AppLink to="connectors" search={{ connector: connector.id }}>
            {connector.display_name}
          </AppLink>
          <ConnectorBadges connector={connector} />
        </div>
        {line !== '' ? <span className="tai-muted">{line}</span> : null}
        <ToolsPrefix connector={connector} />
        <ClientOwed connector={connector} onEdit={onEdit} />
      </div>
    </div>
  );
}

function OwnConnection({
  connection,
  words,
}: {
  readonly connection: ConnectionView;
  readonly words: ConnectionWords;
}): ReactNode {
  return (
    <div className="tai-stack tai-stack-1">
      <div className="tai-row">
        <StateBadge connection={connection} words={words} showVendorLine />
        {connection.visibility === 'shared' ? <Badge variant="primary">Shared</Badge> : null}
      </div>
      {connection.account_identity !== null ? <span>{connection.account_identity}</span> : null}
      {connection.unavailable !== null ? <Warning>· not available</Warning> : null}
    </div>
  );
}

function YourAccount({ connector, connections, wordsOf }: EntryProps): ReactNode {
  const { state } = useCapabilities();
  if (connections === null) return NONE;
  if (connector.cardinality === 'one') {
    const own = ownConnectionOf(state, connections, connector.id);
    return own === null ? (
      <span className="tai-muted">Not connected</span>
    ) : (
      <OwnConnection connection={own} words={wordsOf(connector.id)} />
    );
  }
  const own = ownConnectionsOf(state, connections, connector.id);
  const lapsed = own.filter((connection) => !isServed(connection)).length;
  return (
    <div className="tai-row">
      <span>{countedNoun(own.length, connector.noun)}</span>
      {lapsed > 0 ? <Warning>{`· ${String(lapsed)} need attention`}</Warning> : null}
    </div>
  );
}

function SharedAccounts({ connector, connections, wordsOf }: EntryProps): ReactNode {
  const { state } = useCapabilities();
  if (connections === null) return NONE;
  if (connector.cardinality === 'many') {
    const count = sharedConnectionsOf(connections, connector.id).length;
    return count === 0 ? NONE : `${String(count)} shared`;
  }
  const shared = sharedSlotOf(connections, connector.id);
  if (shared === null || ownsRecord(state, shared.owner)) return NONE;
  const { account_identity: account, unavailable } = shared;
  return (
    <div className="tai-stack tai-stack-1">
      <span>{account === null ? 'Shared' : `Shared · ${account}`}</span>
      <StateBadge connection={shared} words={wordsOf(connector.id)} />
      {unavailable !== null ? <Warning>· not available</Warning> : null}
    </div>
  );
}

/** The connector's first act: the dialog that makes or renews a connection, or the way to its page. */
function PrimaryAct({ connector, connections, wordsOf, onConnect }: EntryProps): ReactNode {
  const { state } = useCapabilities();
  const words = wordsOf(connector.id);
  const service = connector.display_name;
  const act = connections === null ? 'details' : primaryActOf(state, connector, connections);
  const label = primaryLabelOf(act, words);
  if (label === null) {
    const page = act === 'manage' ? 'Manage' : 'Details';
    return (
      <AppLink
        to="connectors"
        search={{ connector: connector.id }}
        className="tai-btn tai-btn-secondary"
        aria-label={`${page}: ${service}`}
      >
        {page}
      </AppLink>
    );
  }
  const title =
    act === 'connect' || act === 'reconnect' ? words[act].title(service) : `${label}: ${service}`;
  return (
    <Button
      aria-label={title}
      onClick={() => {
        onConnect(connector);
      }}
    >
      {label}
    </Button>
  );
}

function ConnectorActs(props: EntryProps): ReactNode {
  const { connector, connections, offerOf, connectorItems } = props;
  const { state } = useCapabilities();
  const navigate = useAppNavigate();
  // The connections of a connector that takes many have their acts on its page alone.
  const own =
    connector.cardinality === 'one' && connections !== null
      ? ownConnectionOf(state, connections, connector.id)
      : null;
  const offer = own === null ? null : offerOf(own);
  return (
    <div className="tai-row" style={{ flexWrap: 'nowrap' }}>
      <PrimaryAct {...props} />
      <ActionMenu
        label={`Actions for ${connector.display_name}`}
        items={[
          {
            id: 'details',
            label: 'Details',
            onSelect: () => {
              navigate('connectors', { connector: connector.id });
            },
          },
          ...(offer?.items ?? []),
          ...connectorItems(connector),
        ]}
        pending={offer?.pending ?? false}
        pendingLabel={offer?.pendingLabel ?? undefined}
      />
    </div>
  );
}

function ConnectorCard(props: EntryProps): ReactNode {
  return (
    <div role="listitem">
      <Card>
        <div className="tai-stack tai-stack-3">
          <ConnectorName {...props} />
          <span className="tai-muted">{sourceLineOf(props.connector)}</span>
          <div>
            <div className="tai-label">Your account</div>
            <YourAccount {...props} />
          </div>
          <div>
            <div className="tai-label">Shared</div>
            <SharedAccounts {...props} />
          </div>
          <ConnectorActs {...props} />
        </div>
      </Card>
    </div>
  );
}

export function ConnectorList({ connectors, ...rest }: ConnectorListProps): ReactNode {
  const { isPhone } = useBreakpoint();
  if (isPhone) {
    return (
      <EntityCardGrid aria-label={LIST_LABEL}>
        {connectors.map((connector) => (
          <ConnectorCard key={connector.id} connector={connector} {...rest} />
        ))}
      </EntityCardGrid>
    );
  }
  return (
    <ScrollRegion label={`${LIST_LABEL}, table`}>
      <Table aria-label={LIST_LABEL}>
        <THead>
          <TR>
            <TH>Connector</TH>
            <TH>Source</TH>
            <TH>Your account</TH>
            <TH>Shared</TH>
            <TH>
              <span className="tai-visually-hidden">Actions</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {connectors.map((connector) => {
            const entry = { connector, ...rest };
            return (
              <TR key={connector.id}>
                <TD>
                  <ConnectorName {...entry} />
                </TD>
                <TD>{sourceLineOf(connector)}</TD>
                <TD>
                  <YourAccount {...entry} />
                </TD>
                <TD>
                  <SharedAccounts {...entry} />
                </TD>
                <TD>
                  <ConnectorActs {...entry} />
                </TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}
