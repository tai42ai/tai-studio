/**
 * The page header's limits line: the caller's open sessions against its limit, a skeleton of one
 * line while the read loads, and the server's text with Retry where its first read fails.
 */
import type { MeLimits } from '@tai42/api-client';
import { ActionButton, errorMessage, Skeleton, useFocusReturnOnLeave } from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useRef } from 'react';

interface LimitsLineProps {
  readonly limits: UseQueryResult<MeLimits>;
}

function FailedLimits({ limits }: LimitsLineProps): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <div ref={root} role="alert" className="tai-row">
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

export function LimitsLine({ limits }: LimitsLineProps): ReactNode {
  if (limits.isLoadingError) return <FailedLimits limits={limits} />;
  if (limits.data === undefined) return <Skeleton height="1.5em" width="14em" />;
  const { used, limit } = limits.data.max_open_sessions;
  return `${String(used)} of ${String(limit)} sessions open`;
}
