/**
 * The Consumers tab: every holder of this state (`GET /api/states/{name}/consumers`), each its
 * summary, linked to where the holder lives. The holders of a kind the caller may not read are
 * one count line, with no link.
 */
import type { StateDetail } from '@tai42/api-client';
import {
  EmptyState,
  HolderList,
  isForbiddenRead,
  unlessForbidden,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { stateConsumersKey } from './keys';
import { StatesRead } from './StatesRead';
import { useRegisterStatesRead } from './useRegisterStatesRead';

export function ConsumersTab({ state }: { readonly state: StateDetail }): ReactNode {
  const api = useApi();
  const query = useQuery({
    queryKey: stateConsumersKey(state.name),
    queryFn: ({ signal }) => api.stateConsumers(state.name, signal),
  });
  const refused = isForbiddenRead(query);
  useRegisterStatesRead(unlessForbidden(query));

  return (
    <StatesRead
      query={query}
      height={160}
      refused={
        refused ? (
          <p role="status" className="tai-muted" style={{ margin: 0 }}>
            Reading what holds this state is outside your access — it needs read access to states.
          </p>
        ) : undefined
      }
    >
      {(holders) =>
        holders.length === 0 ? (
          <EmptyState title="Nothing holds this state." />
        ) : (
          <HolderList holders={holders} label={`Holders of ${state.name}`} />
        )
      }
    </StatesRead>
  );
}
