/**
 * The page header's limits line: the caller's open sessions against its limit, a skeleton of one
 * line while the read loads, and the server's text with Retry where its first read fails.
 */
import type { MeLimits } from '@tai42/api-client';
import { ActionButton, errorMessage, myLimitsQuery, Skeleton, useApi } from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

function FailedLimits({ limits }: { readonly limits: UseQueryResult<MeLimits> }): ReactNode {
  return (
    <div role="alert" className="tai-row">
      <span>{errorMessage(limits.error)}</span>
      <ActionButton
        type="button"
        className="tai-link tai-link-button"
        onClick={() => void limits.refetch()}
      >
        Retry
      </ActionButton>
    </div>
  );
}

export function LimitsLine(): ReactNode {
  const limits = useQuery(myLimitsQuery(useApi()));
  if (limits.isLoadingError) return <FailedLimits limits={limits} />;
  if (limits.data === undefined) return <Skeleton height="1.5em" width="14em" />;
  const { used, limit } = limits.data.max_open_sessions;
  return `${String(used)} of ${String(limit)} sessions open`;
}
