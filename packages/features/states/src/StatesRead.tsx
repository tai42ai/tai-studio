/**
 * A states read on the screen: what its answer draws, or what stands in its place while it is read,
 * where the states store is OFF, and where the opening read failed.
 */
import {
  Card,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  isFeatureDisabled,
  Skeleton,
} from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export interface StatesReadProps<Data> {
  readonly query: UseQueryResult<Data>;
  /** The height of the placeholder while the answer is awaited. */
  readonly height: number;
  /** Whether what stands in the answer's place is drawn in a card of its own. */
  readonly carded?: boolean;
  /** What a failed opening read says; the error's own message where absent. */
  readonly failure?: string;
  /** What stands for a refusal the caller has its own words for, while the read holds one. */
  readonly refused?: ReactNode;
  readonly children: (data: Data) => ReactNode;
}

export function StatesRead<Data>({
  query,
  height,
  carded = false,
  failure,
  refused,
  children,
}: StatesReadProps<Data>): ReactNode {
  const inPlace = (standIn: ReactNode): ReactNode => (carded ? <Card>{standIn}</Card> : standIn);
  if (query.isError && isFeatureDisabled(query.error)) {
    return inPlace(
      <FeatureDisabled feature="States" message={featureDisabledMessage(query.error)} />,
    );
  }
  if (refused !== undefined) return inPlace(refused);
  if (query.isPending) return inPlace(<Skeleton height={height} />);
  if (query.isLoadingError) {
    return inPlace(
      <ErrorState
        message={failure ?? errorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />,
    );
  }
  return children(query.data);
}
