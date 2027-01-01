import type { ReactNode } from 'react';

import { Stack, type StackProps } from './page-header';
import { Skeleton } from './primitives';

export interface SkeletonRowsProps {
  /** How many rows are drawn; three unless the list it stands for is known to be longer. */
  readonly count?: number;
  /** One row's height, in px. */
  readonly height: number;
  /** The gap between two rows, in `Stack`'s steps; 2 is the default. */
  readonly gap?: StackProps['gap'];
  readonly 'data-testid'?: string;
}

/** The rows of a list still being read. */
export function SkeletonRows({
  count = 3,
  height,
  gap = 2,
  'data-testid': testId,
}: SkeletonRowsProps): ReactNode {
  return (
    <Stack gap={gap} data-testid={testId}>
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} height={height} />
      ))}
    </Stack>
  );
}
