/**
 * Read-only catalog card: the channel plugins installed on this deployment —
 * the media an `ask` question can be delivered on (Telegram, Slack, SMS…)
 * besides this inbox. Purely informational; binding a channel to a question is
 * the tool author's call (the `channel` argument), not a Studio action.
 */
import {
  AppLink,
  Badge,
  Card,
  ErrorState,
  Skeleton,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';

import { channelsListKey } from './keys';

const bodyStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-3)',
};

const rowStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 'var(--tai-space-2)',
};

const mutedStyle: CSSProperties = {
  color: 'var(--tai-color-text-muted)',
  fontSize: 'var(--tai-text-sm)',
};

export function ChannelsCard(): ReactNode {
  const api = useApi();
  const query = useQuery({
    queryKey: channelsListKey,
    queryFn: ({ signal }) => api.listChannels(signal),
  });
  useRegisterRefreshableRead(query);

  let body: ReactNode;
  if (query.isPending) {
    body = <Skeleton width="60%" />;
  } else if (query.isLoadingError) {
    body = <ErrorState message={query.error.message} />;
  } else if (query.data.channels.length === 0) {
    body = (
      <span style={mutedStyle}>
        No delivery channels installed — questions appear only in this inbox.{' '}
        <AppLink to="marketplace" search={{ kind: 'channel' }} className="tai-link">
          Browse marketplace
        </AppLink>
      </span>
    );
  } else {
    body = (
      <div style={rowStyle} data-testid="channels-list">
        {query.data.channels.map((entry) => (
          <Badge key={entry.name} variant="neutral">
            {entry.name}
          </Badge>
        ))}
      </div>
    );
  }

  return (
    <Card>
      <div style={bodyStyle} data-testid="channels-card">
        <h2 className="tai-card-title">Delivery channels</h2>
        {body}
      </div>
    </Card>
  );
}
