/**
 * The Services part: one card per installed service that carries a connector — its
 * name, its line, one badge per way its connector declares, its act ("Connect", or
 * "Sign in" for an agent kind's sign-in connector), and the menu of what else it offers
 * — and, for an administrator, one card per uninstalled marketplace listing that ships one, with "Install and connect". The
 * kinds' failed read is said above the cards, which keep the generic words meanwhile. The
 * installed rows' failed read is the listings' own, and is said by itself where the session
 * is shown none.
 */
import type { ConnectorView, MarketplaceSearchRow } from '@tai42/api-client';
import {
  ActionMenu,
  type ActionMenuItem,
  Badge,
  Button,
  Card,
  EmptyState,
  EntityCardGrid,
  errorMessage,
  ErrorState,
  OutsideAccessNote,
  Skeleton,
} from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';
import { useId } from 'react';

import { READ_REFUSED_LINE } from './connection-text';
import { type ConnectionWords, connectionWordsOf } from './connection-words';
import type { ConnectionsReads, ReadState } from './use-connections-reads';

export const SERVICES_EMPTY =
  'No services carry a connector yet. Install one from the Marketplace.';

/** A card's acts: its Connect at the start, its menu at the end. */
const ACTS: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 'var(--tai-space-2)',
};

/** A read's failure with its fixed lead and its own Retry; nothing otherwise. */
export function ReadFailure({
  lead,
  state,
}: {
  readonly lead: string;
  readonly state: ReadState<unknown>;
}): ReactNode {
  return state.status === 'failed' ? (
    <ErrorState message={`${lead}: ${errorMessage(state.error)}`} onRetry={state.retry} />
  ) : null;
}

function ServiceCard({
  connector,
  words,
  canConnect,
  onConnect,
  offers,
}: {
  readonly connector: ConnectorView;
  readonly words: ConnectionWords;
  readonly canConnect: boolean;
  readonly onConnect: (connector: ConnectorView) => void;
  /** The card's menu; none is drawn where it offers nothing. */
  readonly offers: readonly ActionMenuItem[];
}): ReactNode {
  const line = words.serviceLine(connector);
  return (
    <div role="listitem">
      <Card>
        <div className="tai-stack">
          <strong>{connector.display_name}</strong>
          {line !== '' ? (
            <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>{line}</p>
          ) : null}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--tai-space-1)' }}>
            {connector.ways.map((way) => (
              <Badge key={way.id}>{way.label}</Badge>
            ))}
          </div>
          {canConnect || offers.length > 0 ? (
            <div style={ACTS}>
              {canConnect ? (
                <Button
                  aria-label={words.connect.title(connector.display_name)}
                  onClick={() => {
                    onConnect(connector);
                  }}
                >
                  {words.connect.act}
                </Button>
              ) : null}
              {offers.length > 0 ? (
                <span style={{ marginInlineStart: 'auto' }}>
                  <ActionMenu
                    label={`Actions for the ${connector.display_name} service`}
                    items={offers}
                  />
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

/** The name an uninstalled listing's card shows. */
export function listingName(listing: MarketplaceSearchRow): string {
  return listing.display_name ?? listing.name;
}

function ListingCard({
  listing,
  onInstall,
}: {
  readonly listing: MarketplaceSearchRow;
  readonly onInstall: (listing: MarketplaceSearchRow) => void;
}): ReactNode {
  const name = listingName(listing);
  return (
    <div role="listitem">
      <Card>
        <div className="tai-stack">
          <strong>{name}</strong>
          <div>
            <Button
              aria-label={`Install and connect ${name}`}
              onClick={() => {
                onInstall(listing);
              }}
            >
              Install and connect
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function ServicesPanel({
  reads,
  mayConnect,
  onConnect,
  offersOf,
  onInstall,
}: {
  readonly reads: ConnectionsReads;
  /** Whether a service's Connect may be offered: what it opens, a connect or a reconnect. */
  readonly mayConnect: (connector: ConnectorView) => boolean;
  readonly onConnect: (connector: ConnectorView) => void;
  /** What each service's card offers in its menu. */
  readonly offersOf: (connector: ConnectorView) => readonly ActionMenuItem[];
  readonly onInstall: (listing: MarketplaceSearchRow) => void;
}): ReactNode {
  const headingId = useId();
  const { connectors, installed, listings, signInKinds } = reads;
  const wordsOf = connectionWordsOf(signInKinds);
  const listingRows = listings.status === 'ready' ? listings.data : [];
  const services = connectors.status === 'ready' ? connectors.data : [];
  let body: ReactNode;
  if (connectors.status === 'loading') {
    body = <Skeleton height={120} />;
  } else if (connectors.status === 'refused') {
    body = <EmptyState title="Services are not available" description={READ_REFUSED_LINE} />;
  } else if (connectors.status === 'failed') {
    body = <ReadFailure lead="Could not load the services" state={connectors} />;
  } else if (connectors.data.length === 0 && listingRows.length === 0) {
    body =
      listings.status === 'loading' ? (
        <Skeleton height={120} />
      ) : (
        <EmptyState title={SERVICES_EMPTY} />
      );
  } else {
    body = (
      <EntityCardGrid aria-label="Services">
        {connectors.data.map((connector) => (
          <ServiceCard
            key={connector.id}
            connector={connector}
            words={wordsOf(connector.id)}
            canConnect={mayConnect(connector)}
            onConnect={onConnect}
            offers={offersOf(connector)}
          />
        ))}
        {listingRows.map((listing) => (
          <ListingCard key={listing.ref} listing={listing} onInstall={onInstall} />
        ))}
      </EntityCardGrid>
    );
  }
  return (
    <section aria-labelledby={headingId} className="tai-stack">
      <h2 id={headingId} className="tai-section-title" style={{ margin: 0 }}>
        Services
      </h2>
      {services.length > 0 && !services.some(mayConnect) ? (
        <OutsideAccessNote>
          Connecting a service is outside your access — it needs write access to connections.
        </OutsideAccessNote>
      ) : null}
      <ReadFailure lead="Could not load the agent kinds" state={signInKinds} />
      {body}
      {listings.status === 'refused' ? (
        <ReadFailure lead="Could not load the installed services" state={installed} />
      ) : (
        <ReadFailure lead="Could not load marketplace listings" state={listings} />
      )}
    </section>
  );
}
