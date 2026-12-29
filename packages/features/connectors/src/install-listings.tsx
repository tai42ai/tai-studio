/** The marketplace listings an administrator may install and connect in one go; nothing where there is none. */
import type { MarketplaceSearchRow } from '@tai42/api-client';
import { Button } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { CardList, DetailCard } from './detail-card';
import { ReadFailure } from './read-failure';
import { listingName } from './services';
import type { ConnectionsReads } from './use-connections-reads';

export function InstallListings({
  listings,
  onInstall,
}: {
  readonly listings: ConnectionsReads['listings'];
  readonly onInstall: (listing: MarketplaceSearchRow) => void;
}): ReactNode {
  if (listings.status !== 'ready') {
    return <ReadFailure lead="Could not load marketplace listings" state={listings} />;
  }
  if (listings.data.length === 0) return null;
  return (
    <DetailCard title="Install and connect">
      <CardList>
        {listings.data.map((listing) => {
          const name = listingName(listing);
          return (
            <li
              key={listing.ref}
              className="tai-row"
              style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}
            >
              <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                <strong>{name}</strong>
                {listing.description !== '' ? (
                  <div className="tai-muted">{listing.description}</div>
                ) : null}
              </div>
              <Button
                aria-label={`Install and connect ${name}`}
                onClick={() => {
                  onInstall(listing);
                }}
              >
                Install and connect
              </Button>
            </li>
          );
        })}
      </CardList>
    </DetailCard>
  );
}
