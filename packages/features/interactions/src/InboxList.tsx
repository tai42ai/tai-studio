import type { StreamInteraction } from '@tai42/studio-sdk';
import { Badge, Button, Card, Skeleton } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { groupInteractions } from './inbox-grouping';
import { groupStyle, InboxGroup, listStyle } from './InboxGroup';
import { UnreadableCard } from './UnreadableCard';
import type { UnreadableQuestion } from './use-inbox';

/** The loading placeholder: a few skeleton cards standing in for pending questions. */
export function InboxLoading(): ReactNode {
  return (
    <div style={listStyle} data-testid="interactions-loading">
      {[0, 1, 2].map((row) => (
        <Card key={row}>
          <Skeleton width="40%" height={18} />
          <div style={{ marginTop: 'var(--tai-space-3)' }}>
            <Skeleton width="80%" />
          </div>
        </Card>
      ))}
    </div>
  );
}

/**
 * The populated inbox list: questions sharing a `group_id` fold into collapsible
 * groups (newest-first) so a related set reads as one unit; a lone question in its
 * own group stays a bare card. The questions that cannot be read come first. The Load more control pages the rest in, surfacing a
 * failed next-page fetch loudly beside it while staying usable to retry.
 */
export function InboxList({
  interactions,
  unreadable,
  onCancel,
  hasNextPage,
  loadMoreFailed,
  isFetching,
  isFetchingNextPage,
  onLoadMore,
}: {
  readonly interactions: readonly StreamInteraction[];
  readonly unreadable: readonly UnreadableQuestion[];
  readonly onCancel: (interactionId: string) => void;
  readonly hasNextPage: boolean;
  readonly loadMoreFailed: boolean;
  /** Any read of the list is in flight. A next page asked for then would replace that read. */
  readonly isFetching: boolean;
  readonly isFetchingNextPage: boolean;
  readonly onLoadMore: () => void;
}): ReactNode {
  const groups = groupInteractions(interactions);
  return (
    <div style={listStyle}>
      {unreadable.map(({ interaction_id: id }) => (
        <UnreadableCard
          key={id}
          interactionId={id}
          onCancel={() => {
            onCancel(id);
          }}
        />
      ))}
      {groups.map((group) => (
        <InboxGroup key={group.groupId} group={group} onCancel={onCancel} />
      ))}
      {hasNextPage ? (
        <div style={groupStyle}>
          {loadMoreFailed ? (
            <div role="alert" data-testid="interactions-load-more-error">
              <Badge variant="warning">Could not load more questions. Try again.</Badge>
            </div>
          ) : null}
          <Button onClick={onLoadMore} disabled={isFetching} data-testid="interactions-load-more">
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
