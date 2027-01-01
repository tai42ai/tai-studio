/** The page header's limit lines: what the caller has of a thing against its limit. */
import type { MeLimits } from '@tai42/api-client';
import { errorMessage } from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useMyLimits } from './agent-reads';

type LimitsRead = Pick<UseQueryResult<MeLimits>, 'isLoadingError' | 'error' | 'data'>;

const LIMITS = { agent: 'max_agents', app: 'max_apps' } as const;

export function limitLine(thing: keyof typeof LIMITS, limits: LimitsRead): string | null {
  if (limits.isLoadingError) {
    return `Your ${thing} limit could not be loaded: ${errorMessage(limits.error)}`;
  }
  if (limits.data === undefined) return null;
  const { used, limit } = limits.data[LIMITS[thing]];
  return `${String(used)} of ${String(limit)} ${thing}s`;
}

export function AgentLimitLine(): ReactNode {
  return limitLine('agent', useMyLimits());
}

export function AppLimitLine(): ReactNode {
  return limitLine('app', useMyLimits());
}
