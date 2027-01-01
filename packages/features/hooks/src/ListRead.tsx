import { errorMessage, ErrorState, SkeletonRows } from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

/** A list's read: its rows once read, skeletons until then, and a failed first read with Retry. */
export function ListRead<T>({
  query,
  children,
}: {
  readonly query: UseQueryResult<T>;
  readonly children: (data: T) => ReactNode;
}): ReactNode {
  if (query.isPending) return <SkeletonRows height={40} />;
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  return children(query.data);
}
