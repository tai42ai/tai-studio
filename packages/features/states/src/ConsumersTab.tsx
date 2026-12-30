/**
 * The Consumers tab: every holder of this state (`GET /api/states/{name}/consumers`), each its
 * summary, linked to where the holder lives. The holders of a kind the caller may not read are
 * one count line, with no link.
 */
import type { StateDetail } from '@tai42/api-client';
import {
  EmptyState,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  HolderList,
  isFeatureDisabled,
  isForbiddenError,
  Skeleton,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { stateConsumersKey } from './keys';
import { useRegisterStatesRead } from './useRegisterStatesRead';

export function ConsumersTab({ state }: { readonly state: StateDetail }): ReactNode {
  const api = useApi();
  const query = useQuery({
    queryKey: stateConsumersKey(state.name),
    queryFn: ({ signal }) => api.stateConsumers(state.name, signal),
  });
  const refused = query.isError && isForbiddenError(query.error);
  useRegisterStatesRead({
    isRefetchError: query.isRefetchError && !refused,
    error: query.error,
    refetch: query.refetch,
  });

  if (query.isError && isFeatureDisabled(query.error)) {
    return <FeatureDisabled feature="States" message={featureDisabledMessage(query.error)} />;
  }
  if (refused) {
    return (
      <p role="status" className="tai-muted" style={{ margin: 0 }}>
        Reading what holds this state is outside your access — it needs read access to states.
      </p>
    );
  }
  if (query.isPending) return <Skeleton height={160} />;
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  if (query.data.length === 0) return <EmptyState title="Nothing holds this state." />;
  return <HolderList holders={query.data} label={`Holders of ${state.name}`} />;
}
