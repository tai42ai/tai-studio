/**
 * The page header's limits line: the caller's open sessions against its limit, a skeleton of one
 * line while the read loads, and the server's text with Retry where its first read fails.
 */
import type { MyLimits } from '@tai42/api-client';
import { errorMessage, Skeleton } from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export function limitsLine(limits: UseQueryResult<MyLimits>): ReactNode {
  if (limits.isLoadingError) {
    return (
      <div role="alert" className="tai-row">
        <span>{errorMessage(limits.error)}</span>
        <button
          type="button"
          className="tai-link tai-link-button"
          onClick={() => void limits.refetch()}
        >
          Retry
        </button>
      </div>
    );
  }
  if (limits.data === undefined) return <Skeleton height="1.5em" width="14em" />;
  const { used, limit } = limits.data.max_open_sessions;
  return `${String(used)} of ${String(limit)} sessions open`;
}
