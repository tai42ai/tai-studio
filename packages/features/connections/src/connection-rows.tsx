/**
 * The two parts that list connections. **Your connections**: the caller's private
 * ones, each with Reconnect, Disconnect and, for an administrator, "Share with
 * everyone". **Shared connections**: every connection shared with the deployment, an
 * administrator's own among them; read-only for everyone but its owner, whose menu is
 * Reconnect, Disconnect and Unshare. Both draw one row per connection: the service
 * (with the way's label where the connector declares several), the account, the state
 * with its text, and the sub-services count. A row whose connector no installed service
 * carries says so, and its menu is Disconnect alone. A row speaks in its connector's words.
 */
import type { ConnectionView, ConnectorView } from '@tai42/api-client';
import {
  ActionMenu,
  type ActionMenuItem,
  AppLink,
  EmptyState,
  ScrollRegion,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useId } from 'react';

import { NO_SERVICE_CARRIES, READ_REFUSED_LINE } from './connection-text';
import type { ConnectionWords } from './connection-words';
import { serviceNameOf, wayLabelOf } from './services';
import { ReadFailure } from './services-panel';
import { StateBadge } from './state-badge';
import type { ReadState } from './use-connections-reads';

export const YOURS_EMPTY = 'You have no private connections.';
/** {@link YOURS_EMPTY} where a service card offers its Connect. */
export const YOURS_EMPTY_CONNECT = `${YOURS_EMPTY} Connect a service above.`;
export const SHARED_EMPTY = 'No shared connections.';
export const SHARED_ADMIN_LINE_EMPTY =
  "Share one of your connections to make it the deployment's fallback.";
export const SHARED_ADMIN_LINE_ROWS =
  'Where a service takes one connection, sharing yours replaces the one already shared here.';

/**
 * What a row offers and which lines it adds: its owner's acts, or none; the vendor
 * line; the line that no installed service carries its connector; whether an act it
 * made at once is in flight, and the word its trigger reads then, or null where it offers
 * no such act and none is in flight.
 */
export interface RowOffer {
  readonly items: readonly ActionMenuItem[];
  readonly vendorLine: boolean;
  readonly uncarried: boolean;
  readonly pending: boolean;
  readonly pendingLabel: string | null;
}

function ConnectionsTable({
  label,
  connections,
  connectors,
  wordsOf,
  offerOf,
}: {
  readonly label: string;
  readonly connections: readonly ConnectionView[];
  readonly connectors: ReadonlyMap<string, ConnectorView>;
  /** Each connector id's words. */
  readonly wordsOf: (connectorId: string) => ConnectionWords;
  readonly offerOf: (connection: ConnectionView) => RowOffer;
}): ReactNode {
  return (
    <ScrollRegion label={`${label}, table`}>
      <Table aria-label={label}>
        <THead>
          <TR>
            <TH>Service</TH>
            <TH>Account</TH>
            <TH>State</TH>
            <TH numeric>Sub-services</TH>
            <TH>
              <span className="tai-visually-hidden">Actions</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {connections.map((connection) => {
            const service = serviceNameOf(connection, connectors);
            const way = wayLabelOf(connection, connectors);
            const offer = offerOf(connection);
            return (
              <TR key={connection.connection_id}>
                <TD>
                  <AppLink to="connections" search={{ connection: connection.connection_id }}>
                    {service}
                  </AppLink>
                  {way !== null ? (
                    <span style={{ color: 'var(--tai-color-text-muted)' }}>{` · ${way}`}</span>
                  ) : null}
                </TD>
                <TD>{connection.account_identity ?? '—'}</TD>
                <TD>
                  <div className="tai-stack tai-stack-1">
                    <StateBadge
                      connection={connection}
                      words={wordsOf(connection.connector_id)}
                      showVendorLine={offer.vendorLine}
                    />
                    {offer.uncarried ? (
                      <span className="tai-status tai-status-warn">{NO_SERVICE_CARRIES}</span>
                    ) : null}
                  </div>
                </TD>
                <TD numeric>{connection.enabled_sub_services.length}</TD>
                <TD>
                  {offer.items.length > 0 ? (
                    <ActionMenu
                      label={`Actions for ${service}`}
                      items={offer.items}
                      pending={offer.pending}
                      pendingLabel={offer.pendingLabel ?? undefined}
                    />
                  ) : null}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}

function PartBody({
  title,
  state,
  connections,
  connectors,
  wordsOf,
  offerOf,
  empty,
}: {
  readonly title: string;
  readonly state: ReadState<unknown>;
  readonly connections: readonly ConnectionView[];
  readonly connectors: ReadonlyMap<string, ConnectorView>;
  /** Each connector id's words. */
  readonly wordsOf: (connectorId: string) => ConnectionWords;
  readonly offerOf: (connection: ConnectionView) => RowOffer;
  readonly empty: string;
}): ReactNode {
  switch (state.status) {
    case 'loading':
      return <Skeleton height={64} />;
    case 'refused':
      return <EmptyState title={`${title} are not available`} description={READ_REFUSED_LINE} />;
    case 'failed':
      return <ReadFailure lead={`Could not load ${title.toLowerCase()}`} state={state} />;
    case 'ready':
      return connections.length === 0 ? (
        <EmptyState title={empty} />
      ) : (
        <ConnectionsTable
          label={title}
          connections={connections}
          connectors={connectors}
          wordsOf={wordsOf}
          offerOf={offerOf}
        />
      );
  }
}

export function ConnectionsPart({
  title,
  state,
  connections,
  connectors,
  wordsOf,
  offerOf,
  empty,
  line,
}: {
  readonly title: 'Your connections' | 'Shared connections';
  readonly state: ReadState<unknown>;
  readonly connections: readonly ConnectionView[];
  readonly connectors: ReadonlyMap<string, ConnectorView>;
  /** Each connector id's words. */
  readonly wordsOf: (connectorId: string) => ConnectionWords;
  readonly offerOf: (connection: ConnectionView) => RowOffer;
  readonly empty: string;
  /** The line under the part, where it has one. */
  readonly line?: string;
}): ReactNode {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="tai-stack">
      <h2 id={headingId} className="tai-section-title" style={{ margin: 0 }}>
        {title}
      </h2>
      <PartBody
        title={title}
        state={state}
        connections={connections}
        connectors={connectors}
        wordsOf={wordsOf}
        offerOf={offerOf}
        empty={empty}
      />
      {line !== undefined ? (
        <p className="tai-status" style={{ margin: 0 }}>
          {line}
        </p>
      ) : null}
    </section>
  );
}
